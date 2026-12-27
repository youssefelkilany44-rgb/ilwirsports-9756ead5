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
const FETCH_TIMEOUT_MS = 7_000;
// How long a request may wait on a stale-snapshot refresh before falling back
// to the stored snapshot. Post-response work is cancelled when the Workers
// response returns, and the SSR loader gives up at 2.5 s, so the refresh has to
// be awaitable inside a later request (the client-side call) too.
const REFRESH_AWAIT_MS = 7_000;
// Minimum gap between two refresh ATTEMPTS in the same isolate (a refresh that
// is still in flight is always awaited, whatever its age).
const REFRESH_MIN_INTERVAL_MS = 2 * 60 * 1000;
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

/**
 * Fetches every competition feed. A competition whose two feeds both answer
 * replaces that competition's fixtures/results in the snapshot; a competition
 * that failed keeps its previous rows from `previous`, so one flaky feed can no
 * longer freeze the whole snapshot while the other three stay hours old.
 * Only when nothing answered at all does it fall back to the stored snapshot.
 */
async function loadFromSource(previous: MatchCentrePayload | null): Promise<MatchCentrePayload> {
  const key = encodeURIComponent(apiKey());
  const feeds: { competitionId: string; url: string }[] = [];
  for (const competition of MATCH_CENTRE_COMPETITIONS) {
    // Next fixture + last result only: what the free source exposes per
    // competition. The livescore endpoint is intentionally never called.
    feeds.push({
      competitionId: competition.id,
      url: `${API_ROOT}/${key}/eventsnextleague.php?id=${competition.id}`,
    });
    feeds.push({
      competitionId: competition.id,
      url: `${API_ROOT}/${key}/eventspastleague.php?id=${competition.id}`,
    });
  }
  const settled = await Promise.allSettled(feeds.map((feed) => fetchJson(feed.url)));
  const freshEvents: MatchCentreMatch[] = [];
  const perCompetition = new Map<string, { ok: number; failed: number }>();
  settled.forEach((result, index) => {
    const competitionId = feeds[index].competitionId;
    const counters = perCompetition.get(competitionId) ?? { ok: 0, failed: 0 };
    if (result.status !== "fulfilled") {
      counters.failed += 1;
    } else {
      counters.ok += 1;
      freshEvents.push(...extractMatchCentreEvents(result.value));
    }
    perCompetition.set(competitionId, counters);
  });

  const failedCompetitions = new Set<string>();
  let refreshedCompetitions = 0;
  for (const competition of MATCH_CENTRE_COMPETITIONS) {
    const counters = perCompetition.get(competition.id);
    if (counters && counters.ok === 2 && counters.failed === 0) {
      refreshedCompetitions += 1;
    } else {
      failedCompetitions.add(competition.id);
    }
  }

  if (refreshedCompetitions === 0) {
    // Nothing answered: keep serving the stored snapshot as stale.
    if (previous) return { ...previous, stale: true };
    if (lastGood) return { ...lastGood.payload, stale: true };
    return emptyPayload(false);
  }

  const carried: MatchCentreMatch[] = [];
  if (failedCompetitions.size > 0 && previous) {
    for (const match of [...previous.upcoming, ...previous.results]) {
      if (failedCompetitions.has(match.competitionId)) carried.push(match);
    }
  }
  const { upcoming, results } = buildMatchCentreLists([...freshEvents, ...carried]);
  const payload: MatchCentrePayload = {
    ok: true,
    source: MATCH_CENTRE_SOURCE_NAME,
    updatedAt: new Date().toISOString(),
    stale: false,
    partial: failedCompetitions.size > 0,
    upcoming,
    results,
  };
  lastGood = { at: Date.now(), payload };
  await Promise.all([writeEdgeCache(payload), writeDbSnapshot(payload)]);
  return payload;
}

function beginRefresh(previous: MatchCentrePayload | null): Promise<MatchCentrePayload> {
  if (inFlight) return inFlight;
  lastRefreshAttemptAt = Date.now();
  const run = loadFromSource(previous)
    .catch((error: unknown) => {
      console.warn(
        "[match-centre] refresh failed:",
        error instanceof Error ? error.message : String(error),
      );
      if (lastGood) return { ...lastGood.payload, stale: true };
      if (previous) return { ...previous, stale: true };
      return emptyPayload(false);
    })
    .finally(() => {
      if (inFlight === run) inFlight = null;
    });
  inFlight = run;
  return run;
}

async function registerAfterResponse(promise: Promise<unknown>): Promise<void> {
  try {
    const mod = await import("@/lib/worker-request-context.server");
    mod.continueAfterResponse(promise);
  } catch {
    // No request context available: best-effort only
  }
}

function waitFor(promise: Promise<MatchCentrePayload>): Promise<MatchCentrePayload | null> {
  return Promise.race([
    promise.catch(() => null),
    new Promise<null>((resolve) => setTimeout(() => resolve(null), REFRESH_AWAIT_MS)),
  ]);
}

function isUsable(payload: MatchCentrePayload | null): payload is MatchCentrePayload {
  return !!payload && payload.ok === true && payload.stale !== true;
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
      // The stored snapshot is stale: reuse a refresh that is already in flight
      // (started by an earlier request that may have been cut off at its SSR
      // deadline) or start one, then wait for it inside THIS request.
      const now = Date.now();
      const refresh =
        inFlight ??
        (now - lastRefreshAttemptAt < REFRESH_MIN_INTERVAL_MS
          ? null
          : beginRefresh(stored.payload));
      if (!refresh) return stored.payload;
      void registerAfterResponse(refresh.catch(() => undefined));
      const outcome = await waitFor(refresh);
      if (isUsable(outcome)) return outcome;
      return stored.payload;
    }
    // No snapshot anywhere yet: wait for the first fetch.
    const refresh = beginRefresh(null);
    void registerAfterResponse(refresh.catch(() => undefined));
    const outcome = await waitFor(refresh);
    return isUsable(outcome) ? outcome : emptyPayload(false);
  },
);
