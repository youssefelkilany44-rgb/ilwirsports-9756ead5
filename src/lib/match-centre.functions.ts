/**
 * Public Match Centre read for /match-centre.
 *
 * Talks to TheSportsDB v1 (eventsnextleague + eventspastleague for each
 * configured competition) and caches the answer per worker isolate for a few
 * minutes, with a last-good fallback when a refresh fails. Live scores are NOT
 * requested: the live feed is a paid TheSportsDB tier and the site has no
 * confirmed live data feed yet.
 *
 * A complete snapshot is also written to the Cloudflare edge cache
 * (caches.default) and to the shared match_centre_snapshot table, so a cold
 * isolate or a different Cloudflare colo can answer the SSR loader from the
 * shared snapshot instead of racing the upstream on every new isolate.
 *
 * TheSportsDB publishes "123" as its public free/test key; commercial use on
 * the site needs plan confirmation from the owner. The key can be overridden
 * with the THESPORTSDB_KEY secret without a code change.
 */
import { createServerFn } from "@tanstack/react-start";
import {
  MATCH_CENTRE_COMPETITIONS,
  MATCH_CENTRE_SOURCE_NAME,
  buildMatchCentreLists,
  extractMatchCentreEvents,
  type MatchCentreMatch,
  type MatchCentrePayload,
} from "@/lib/match-centre";

const CACHE_TTL_MS = 10 * 60 * 1000;
const FETCH_TIMEOUT_MS = 8_000;
// How long one hosted request may wait on a stale-snapshot refresh before it
// falls back to the stored snapshot. Post-response work is cancelled when the
// Workers response returns, so the refresh has to finish inside the request:
// 1.2s was shorter than the 8 upstream feeds take, so the snapshot never
// rewrote. 6s lets a normal refresh land; a slower/failed one still falls back.
const REFRESH_AWAIT_MS = 6_000;
// Minimum gap between two in-request refresh waits in the same isolate.
const REFRESH_MIN_INTERVAL_MS = 10 * 60 * 1000;
const API_ROOT = "https://www.thesportsdb.com/api/v1/json";
// Shared edge-cache key: never requested by visitors, only read/written here.
const EDGE_CACHE_KEY = "https://ilwirsports.app/__match-centre-snapshot-v1";
const EDGE_CACHE_TTL_SECONDS = Math.floor(CACHE_TTL_MS / 1000);
const DB_SNAPSHOT_ID = "default";

type CacheState = { at: number; payload: MatchCentrePayload };
type DbSnapshot = { savedAt: number; payload: MatchCentrePayload };

type EdgeCache = {
  match: (key: string) => Promise<Response | undefined>;
  put: (key: string, response: Response) => Promise<void>;
};

let lastGood: CacheState | null = null;
let inFlight: Promise<MatchCentrePayload> | null = null;
let lastRefreshAttemptAt = 0;

function edgeCache(): EdgeCache | null {
  try {
    const store = (globalThis as { caches?: { default?: EdgeCache } }).caches;
    const cache = store?.default;
    if (cache && typeof cache.match === "function" && typeof cache.put === "function") {
      return cache;
    }
  } catch {
    // Cache API unavailable (dev and tests)
  }
  return null;
}

function isCompletePayload(value: unknown): value is MatchCentrePayload {
  if (!value || typeof value !== "object") return false;
  const p = value as Partial<MatchCentrePayload>;
  return (
    p.ok === true &&
    typeof p.updatedAt === "string" &&
    Array.isArray(p.upcoming) &&
    Array.isArray(p.results)
  );
}

async function readEdgeCache(): Promise<CacheState | null> {
  const cache = edgeCache();
  if (!cache) return null;
  try {
    const hit = await cache.match(EDGE_CACHE_KEY);
    if (!hit) return null;
    const payload = (await hit.json()) as unknown;
    if (!isCompletePayload(payload)) return null;
    return { at: Date.now(), payload: { ...payload, stale: false } };
  } catch {
    return null;
  }
}

async function writeEdgeCache(payload: MatchCentrePayload): Promise<void> {
  const cache = edgeCache();
  if (!cache) return;
  try {
    await cache.put(
      EDGE_CACHE_KEY,
      new Response(JSON.stringify(payload), {
        headers: {
          "content-type": "application/json",
          "cache-control": `public, max-age=${EDGE_CACHE_TTL_SECONDS}`,
        },
      }),
    );
  } catch {
    // Best effort: the in-memory cache still serves this isolate
  }
}

async function dbClient(): Promise<{ from: (table: string) => any } | null> {
  try {
    const mod = await import("@/integrations/supabase/client.server");
    return ((mod as { supabaseAdmin?: unknown }).supabaseAdmin as { from: (table: string) => any }) ?? null;
  } catch {
    return null;
  }
}

async function readDbSnapshot(): Promise<DbSnapshot | null> {
  const admin = await dbClient();
  if (!admin) return null;
  try {
    const { data, error } = await admin
      .from("match_centre_snapshot")
      .select("payload, saved_at")
      .eq("id", DB_SNAPSHOT_ID)
      .maybeSingle();
    if (error || !data) return null;
    if (!isCompletePayload(data.payload)) return null;
    const savedAt = Date.parse(String(data.saved_at ?? ""));
    return {
      savedAt: Number.isFinite(savedAt) ? savedAt : Date.now(),
      payload: data.payload,
    };
  } catch {
    return null;
  }
}

async function writeDbSnapshot(payload: MatchCentrePayload): Promise<void> {
  const admin = await dbClient();
  if (!admin) return;
  try {
    await admin.from("match_centre_snapshot").upsert(
      {
        id: DB_SNAPSHOT_ID,
        payload,
        saved_at: new Date().toISOString(),
      },
      { onConflict: "id" },
    );
  } catch {
    // Best effort: the in-memory/edge cache still serves this isolate
  }
}

function apiKey(): string {
  const fromEnv =
    typeof process !== "undefined" && process.env ? process.env.THESPORTSDB_KEY : undefined;
  const trimmed = typeof fromEnv === "string" ? fromEnv.trim() : "";
  return trimmed || "123";
}

async function fetchJson(url: string): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as unknown;
  } finally {
    clearTimeout(timer);
  }
}

function emptyPayload(ok: boolean): MatchCentrePayload {
  return {
    ok,
    source: MATCH_CENTRE_SOURCE_NAME,
    updatedAt: null,
    stale: false,
    partial: false,
    upcoming: [],
    results: [],
  };
}

async function loadFromSource(): Promise<MatchCentrePayload> {
  const key = encodeURIComponent(apiKey());
  const urls: string[] = [];
  for (const competition of MATCH_CENTRE_COMPETITIONS) {
    // Next fixture + last result only: what the free source exposes per
    // competition. The livescore endpoint is intentionally never called.
    urls.push(`${API_ROOT}/${key}/eventsnextleague.php?id=${competition.id}`);
    urls.push(`${API_ROOT}/${key}/eventspastleague.php?id=${competition.id}`);
  }
  const settled = await Promise.allSettled(urls.map((url) => fetchJson(url)));
  const events: MatchCentreMatch[] = [];
  let answered = 0;
  let failed = 0;
  for (const result of settled) {
    if (result.status !== "fulfilled") {
      failed += 1;
      continue;
    }
    answered += 1;
    events.push(...extractMatchCentreEvents(result.value));
  }
  if (answered === 0) {
    if (lastGood) return { ...lastGood.payload, stale: true };
    return emptyPayload(false);
  }
  // A partial refresh must never replace a complete snapshot: one league
  // timing out would otherwise silently drop its fixtures while showing a
  // fresh timestamp.
  if (failed > 0 && lastGood) return { ...lastGood.payload, stale: true };
  const { upcoming, results } = buildMatchCentreLists(events);
  const payload: MatchCentrePayload = {
    ok: true,
    source: MATCH_CENTRE_SOURCE_NAME,
    updatedAt: new Date().toISOString(),
    stale: false,
    partial: failed > 0,
    upcoming,
    results,
  };
  // Only a complete batch becomes the cached last-good snapshot.
  if (failed === 0) {
    lastGood = { at: Date.now(), payload };
    await Promise.all([writeEdgeCache(payload), writeDbSnapshot(payload)]);
  }
  return payload;
}

function beginRefresh(): Promise<MatchCentrePayload> {
  if (inFlight) return inFlight;
  inFlight = loadFromSource()
    .catch((error: unknown) => {
      console.warn(
        "[match-centre] refresh failed:",
        error instanceof Error ? error.message : String(error),
      );
      if (lastGood) return { ...lastGood.payload, stale: true };
      return emptyPayload(false);
    })
    .finally(() => {
      inFlight = null;
    });
  return inFlight;
}

async function registerAfterResponse(promise: Promise<unknown>): Promise<void> {
  try {
    const mod = await import("@/lib/worker-request-context.server");
    mod.continueAfterResponse(promise);
  } catch {
    // No request context available: best-effort only
  }
}

export const getMatchCentreData = createServerFn({ method: "GET" }).handler(
  async (): Promise<MatchCentrePayload> => {
    if (lastGood && Date.now() - lastGood.at < CACHE_TTL_MS) return lastGood.payload;
    const shared = await readEdgeCache();
    if (shared) {
      lastGood = shared;
      return shared.payload;
    }
    const stored = await readDbSnapshot();
    if (stored) {
      lastGood = { at: stored.savedAt, payload: stored.payload };
      if (Date.now() - stored.savedAt < CACHE_TTL_MS) return stored.payload;
      // Served from the shared snapshot so SSR stays fast; the refresh is
      // handed to the request's waitUntil so the runtime keeps it alive.
      const refresh = beginRefresh().catch(() => undefined);
      await registerAfterResponse(refresh);
      // Post-response work is not guaranteed to finish in every runtime, so
      // also wait for the refresh here, at most once per interval per isolate,
      // and only return it when it is complete.
      const now = Date.now();
      if (now - lastRefreshAttemptAt < REFRESH_MIN_INTERVAL_MS) return stored.payload;
      lastRefreshAttemptAt = now;
      const outcome = await Promise.race([
        refresh,
        new Promise<null>((resolve) => setTimeout(() => resolve(null), REFRESH_AWAIT_MS)),
      ]);
      if (outcome && outcome.ok && !outcome.stale && !outcome.partial) return outcome;
      return stored.payload;
    }
    return beginRefresh();
  },
);
