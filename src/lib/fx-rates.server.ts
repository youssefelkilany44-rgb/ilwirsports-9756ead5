/**
 * Authoritative server-side FX resolver for ILWIR Store (MYR base -> 134 HitPay currencies).
 *
 * - 6h in-memory TTL cache per Worker isolate
 * - 1.8s fetch timeout via `globalThis.fetch` (Cloudflare Workers safe)
 * - Automatic deterministic fallback to `STATIC_MYR_FX_RATES` (`degraded: true`)
 * - Optional configurable spread (`fxSpreadBps`, default 0)
 */
import {
  STATIC_MYR_FX_RATES,
  convertMyrCentsToCurrency,
  isSupportedHitpayCurrency,
} from "@/lib/store-currencies";

export interface FxRateSnapshot {
  base: "MYR";
  rates: Record<string, number>;
  fetchedAt: string;
  degraded: boolean;
  spreadBps: number;
}

const FX_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const FX_FETCH_TIMEOUT_MS = 1800;
const FX_ENDPOINT = "https://open.er-api.com/v6/latest/MYR";

let cachedSnapshot: { data: FxRateSnapshot; expiresAt: number } | null = null;

function applySpread(rate: number, spreadBps: number): number {
  if (!Number.isFinite(spreadBps) || spreadBps <= 0) return rate;
  return rate * (1 + spreadBps / 10_000);
}

function buildFallbackSnapshot(spreadBps: number): FxRateSnapshot {
  const rates: Record<string, number> = {};
  for (const [code, baseRate] of Object.entries(STATIC_MYR_FX_RATES)) {
    rates[code] = code === "MYR" ? 1 : Number(applySpread(baseRate, spreadBps).toFixed(6));
  }
  return {
    base: "MYR",
    rates,
    fetchedAt: new Date().toISOString(),
    degraded: true,
    spreadBps,
  };
}

export async function getServerFxSnapshot(options?: {
  spreadBps?: number;
  bypassCache?: boolean;
}): Promise<FxRateSnapshot> {
  const spreadBps = Math.max(0, Math.min(500, Math.round(options?.spreadBps ?? 0)));
  const now = Date.now();
  if (
    !options?.bypassCache &&
    cachedSnapshot &&
    cachedSnapshot.expiresAt > now &&
    cachedSnapshot.data.spreadBps === spreadBps
  ) {
    return cachedSnapshot.data;
  }

  try {
    const res = await globalThis.fetch(FX_ENDPOINT, {
      method: "GET",
      signal: AbortSignal.timeout(FX_FETCH_TIMEOUT_MS),
      headers: { Accept: "application/json" },
    });
    if (!res.ok) throw new Error(`FX_HTTP_${res.status}`);
    const json = (await res.json()) as {
      result?: string;
      rates?: Record<string, unknown>;
    };
    if (!json || typeof json.rates !== "object" || !json.rates) {
      throw new Error("FX_PAYLOAD_INVALID");
    }
    const merged: Record<string, number> = { ...STATIC_MYR_FX_RATES };
    for (const [code, rawVal] of Object.entries(json.rates)) {
      const upper = code.trim().toUpperCase();
      if (!isSupportedHitpayCurrency(upper)) continue;
      if (upper === "MYR") {
        merged.MYR = 1;
        continue;
      }
      if (typeof rawVal === "number" && Number.isFinite(rawVal) && rawVal > 0) {
        merged[upper] = Number(applySpread(rawVal, spreadBps).toFixed(6));
      }
    }
    const snapshot: FxRateSnapshot = {
      base: "MYR",
      rates: merged,
      fetchedAt: new Date().toISOString(),
      degraded: false,
      spreadBps,
    };
    cachedSnapshot = { data: snapshot, expiresAt: now + FX_CACHE_TTL_MS };
    return snapshot;
  } catch {
    const fallback = buildFallbackSnapshot(spreadBps);
    cachedSnapshot = { data: fallback, expiresAt: now + 15 * 60 * 1000 };
    return fallback;
  }
}

export async function resolveMyrFxRate(
  targetCurrency: string,
  options?: { spreadBps?: number },
): Promise<{ currency: string; rate: number; degraded: boolean; fetchedAt: string }> {
  const cur = (targetCurrency || "MYR").trim().toUpperCase();
  if (cur === "MYR") {
    return { currency: "MYR", rate: 1, degraded: false, fetchedAt: new Date().toISOString() };
  }
  if (!isSupportedHitpayCurrency(cur)) {
    throw new Error(`FX_UNSUPPORTED_CURRENCY:${cur}`);
  }
  const snapshot = await getServerFxSnapshot(options);
  const rate = snapshot.rates[cur] ?? STATIC_MYR_FX_RATES[cur];
  if (!Number.isFinite(rate) || rate <= 0) {
    throw new Error(`FX_RATE_MISSING:${cur}`);
  }
  return {
    currency: cur,
    rate,
    degraded: snapshot.degraded,
    fetchedAt: snapshot.fetchedAt,
  };
}

export { convertMyrCentsToCurrency };
