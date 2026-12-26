/**
 * Public Match Centre read for /match-centre.
 *
 * Talks to TheSportsDB v1 (eventsnextleague + eventspastleague for each
 * configured competition) and caches the answer per worker isolate for a few
 * minutes, with a last-good fallback when a refresh fails. Live scores are NOT
 * requested: the live feed is a paid TheSportsDB tier and the site has no
 * confirmed live data feed yet.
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
const API_ROOT = "https://www.thesportsdb.com/api/v1/json";

type CacheState = { at: number; payload: MatchCentrePayload };

let lastGood: CacheState | null = null;
let inFlight: Promise<MatchCentrePayload> | null = null;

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
  if (failed === 0) lastGood = { at: Date.now(), payload };
  return payload;
}

export const getMatchCentreData = createServerFn({ method: "GET" }).handler(
  async (): Promise<MatchCentrePayload> => {
    if (lastGood && Date.now() - lastGood.at < CACHE_TTL_MS) return lastGood.payload;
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
  },
);
