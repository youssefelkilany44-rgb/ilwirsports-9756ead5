/**
 * PlayerPrayerCard — player-facing prayer + nearest-mosque guidance for
 * session detail. Honest data only:
 *  - Prayer near kickoff comes from `getVenuePrayerContext` (real
 *    JAKIM/MUIS/Diyanet/AlAdhan chain via prayer-times.functions.ts).
 *  - Nearest mosque comes from OpenStreetMap Overpass (`getNearestMosque`).
 *  - We never fabricate a venue prayer space; if the venue payload doesn't
 *    include a proven prayer-area tag, we simply omit that line.
 *
 * UX notes:
 *  - Loading uses a skeleton so the card never feels empty on first paint.
 *  - Overpass / prayer failures show a retry button with honest copy.
 *  - Headings + aria-labels expose the prayer time and mosque distance to
 *    assistive tech in plain language.
 *  - The prayer time is formatted in the venue's IANA timezone when the
 *    provider returned one, so users see the wall-clock at the venue.
 */
import { useCallback, useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { MapPin, Moon, RefreshCw } from "lucide-react";
import { getVenuePrayerContext, type VenuePrayerContext } from "@/lib/rsvp.functions";
import {
  getNearestMosque,
  type NearestMosqueResult,
  type OverpassMirrorFailure,
} from "@/lib/nearest-mosque.functions";
import { to12h, tzShortName } from "@/lib/prayer-next";
import { track } from "@/lib/analytics";
import { isValidCoord } from "@/lib/qibla";
import { buildVenueDirectionsUrl } from "@/lib/venue-directions";
import { describePrayerProvenance } from "@/lib/prayer-provenance";
import { useI18n } from "@/lib/i18n";

const PRAYER_STORAGE_PREFIX = "ilwir:prayer_last_good:";
const MOSQUE_STORAGE_PREFIX = "ilwir:mosque_last_good:";
const STORAGE_TTL_MS = 24 * 60 * 60 * 1000;

function readLastGood<T>(key: string): T | null {
  try {
    if (typeof window === "undefined") return null;
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const obj = JSON.parse(raw);
    if (obj && typeof obj.at === "number" && Date.now() - obj.at < STORAGE_TTL_MS) {
      return obj.val as T;
    }
  } catch {
    /* swallow storage errors */
  }
  return null;
}

function writeLastGood<T>(key: string, val: T): void {
  try {
    if (typeof window === "undefined") return;
    localStorage.setItem(key, JSON.stringify({ at: Date.now(), val }));
  } catch {
    /* storage quota / blocked */
  }
}

/**
 * Consistent distance display. Rules:
 *  - < 1 m  → "less than 1 m away" (never "0 m away")
 *  - < 100 m → whole metres, singular/plural: "1 metre" / "42 metres"
 *  - < 1 km → nearest 10 m, plural metres
 *  - < 10 km → 1 decimal km ("1.2 km")
 *  - ≥ 10 km → whole km ("12 km")
 *  km is a symbol → never pluralised.
 */
function formatDistance(
  mRaw: number,
  t: (key: string, vars?: Record<string, string | number>) => string,
): string {
  const m = Math.max(0, Math.round(mRaw));
  if (m < 1) return t("pp.d.lt1");
  if (m < 100) return t("pp.d.m", { n: m });
  if (m < 1000) return t("pp.d.m", { n: Math.round(m / 10) * 10 });
  const km = m / 1000;
  if (km < 10) return t("pp.d.km", { n: km.toFixed(1) });
  return t("pp.d.km", { n: Math.round(km) });
}

function distanceAriaLabel(mRaw: number): string {
  const m = Math.max(0, Math.round(mRaw));
  if (m < 1) return "Nearest mosque is less than 1 metre away";
  if (m === 1) return "Nearest mosque is 1 metre away";
  if (m < 1000) {
    const rounded = m < 100 ? m : Math.round(m / 10) * 10;
    return `Nearest mosque is ${rounded} metres away`;
  }
  const km = m / 1000;
  if (km < 10) return `Nearest mosque is ${km.toFixed(1)} kilometres away`;
  const whole = Math.round(km);
  return `Nearest mosque is ${whole} ${whole === 1 ? "kilometre" : "kilometres"} away`;
}

const attemptTimeFmt = new Intl.DateTimeFormat(undefined, {
  hour: "numeric",
  minute: "2-digit",
});
function formatAttempt(ts: number | null): string | null {
  return ts == null ? null : attemptTimeFmt.format(new Date(ts));
}

function Skeleton({ className = "" }: { className?: string }) {
  return (
    <div
      className={`animate-pulse motion-reduce:animate-none rounded bg-indigo-200/10 ${className}`}
    />
  );
}

/**
 * A dead mirror is a fact worth printing: "timed out" and "returned an error
 * page" send a player to a different mirror, one generic sentence sends them
 * nowhere.
 */
function mirrorReasonKey(
  reason: OverpassMirrorFailure["reason"],
): "pp.mirrorTimeout" | "pp.mirrorHttp" | "pp.mirrorBadBody" | "pp.mirrorNetwork" {
  switch (reason) {
    case "timeout":
      return "pp.mirrorTimeout";
    case "http_error":
      return "pp.mirrorHttp";
    case "bad_body":
      return "pp.mirrorBadBody";
    default:
      return "pp.mirrorNetwork";
  }
}

export function PlayerPrayerCard({
  sessionId,
  lat,
  lng,
  viewerId,
  startAt,
  venueHasPrayerSpace,
  embedded = false,
}: {
  sessionId: string;
  lat: number | null | undefined;
  lng: number | null | undefined;
  viewerId?: string | null;
  startAt?: string | null;
  /** Only pass `true` when the venue payload proves it (e.g. a real
   *  `prayer_area` / `has_musallah` field). Otherwise leave undefined. */
  venueHasPrayerSpace?: boolean;
  /** 030 T020: inside VenuePrayerSurface the parent owns the single Retry. */
  embedded?: boolean;
}) {
  const { t } = useI18n();
  const fetchPrayer = useServerFn(getVenuePrayerContext);
  const fetchMosque = useServerFn(getNearestMosque);

  const hasCoords = isValidCoord(lat, lng);
  const currentScope = `${sessionId}:${viewerId ?? "guest"}:${lat ?? "none"}:${lng ?? "none"}:${startAt ?? "none"}`;
  const cacheScope = viewerId ? currentScope : null;
  const prayerCacheKey = cacheScope ? PRAYER_STORAGE_PREFIX + cacheScope : null;
  const mosqueCacheKey = cacheScope ? MOSQUE_STORAGE_PREFIX + cacheScope : null;
  const [verifiedScope, setVerifiedScope] = useState<string | null>(null);
  const canLoadMosque = !viewerId || verifiedScope === currentScope;

  const [prayer, setPrayer] = useState<VenuePrayerContext | null>(null);
  const [prayerLoading, setPrayerLoading] = useState(true);
  const [prayerError, setPrayerError] = useState(false);
  const [prayerSaved, setPrayerSaved] = useState(false);
  const [prayerNonce, setPrayerNonce] = useState(0);
  const [prayerAttemptAt, setPrayerAttemptAt] = useState<number | null>(null);

  const [mosque, setMosque] = useState<NearestMosqueResult | null>(null);
  const [mosqueLoading, setMosqueLoading] = useState<boolean>(hasCoords);
  const [mosqueError, setMosqueError] = useState(false);
  const [mosqueNonce, setMosqueNonce] = useState(0);
  const [mosqueAttemptAt, setMosqueAttemptAt] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    setPrayerLoading(true);
    setPrayerError(false);
    setPrayerSaved(false);
    // Discard legacy session-only entries that could survive an actor change.
    try {
      localStorage.removeItem(PRAYER_STORAGE_PREFIX + sessionId);
      localStorage.removeItem(MOSQUE_STORAGE_PREFIX + sessionId);
    } catch {
      /* storage may be unavailable */
    }
    const t0 = Date.now();
    fetchPrayer({ data: { session_id: sessionId } })
      .then((c) => {
        if (cancelled) return;
        setVerifiedScope(c?.access_verified === true ? currentScope : null);
        const err = c?.reason === "unavailable";
        if (err) {
          const lastGood =
            c?.access_verified === true && prayerCacheKey
              ? readLastGood<VenuePrayerContext>(prayerCacheKey)
              : null;
          if (lastGood) {
            setPrayer(lastGood);
            setPrayerError(false);
            setPrayerSaved(true);
          } else {
            setPrayer(c);
            setPrayerError(true);
          }
        } else {
          setPrayer(c);
          setPrayerError(false);
          if (
            c?.access_verified === true &&
            prayerCacheKey &&
            c.before_kickoff &&
            c.label &&
            c.time
          ) {
            writeLastGood(prayerCacheKey, c);
          }
        }
        track("prayer_context_load", {
          session_id: sessionId,
          outcome: err ? "error" : c?.before_kickoff ? "success" : "empty",
          reason: c?.reason ?? null,
          render_latency_ms: Date.now() - t0,
        });
      })
      .catch(() => {
        if (cancelled) return;
        // An exception did not prove current access; never restore private data.
        setVerifiedScope(null);
        setPrayer(null);
        setPrayerError(true);
        track("prayer_context_load", {
          session_id: sessionId,
          outcome: "error",
          reason: "exception",
          render_latency_ms: Date.now() - t0,
        });
      })
      .finally(() => {
        if (cancelled) return;
        setPrayerLoading(false);
        setPrayerAttemptAt(Date.now());
      });
    return () => {
      cancelled = true;
    };
  }, [fetchPrayer, sessionId, prayerNonce, prayerCacheKey, currentScope]);

  useEffect(() => {
    if (!hasCoords || !canLoadMosque) {
      setMosque(null);
      setMosqueLoading(false);
      return;
    }
    let cancelled = false;
    setMosqueLoading(true);
    setMosqueError(false);
    const t0 = Date.now();
    fetchMosque({
      // A retry must reach Overpass: skip the 60s miss cache.
      data: { lat: lat as number, lng: lng as number, refresh: mosqueNonce > 0 },
    })
      .then((r) => {
        if (cancelled) return;
        const err = !r.found && r.reason === "unavailable";
        if (err) {
          const lastGood = mosqueCacheKey
            ? readLastGood<NearestMosqueResult>(mosqueCacheKey)
            : null;
          if (lastGood && lastGood.found) {
            setMosque(lastGood);
            setMosqueError(false);
          } else {
            setMosque(r);
            setMosqueError(true);
          }
        } else {
          setMosque(r);
          setMosqueError(false);
          if (r.found && mosqueCacheKey) {
            writeLastGood(mosqueCacheKey, r);
          }
        }
        track("nearest_mosque_load", {
          session_id: sessionId,
          outcome: err ? "error" : r.found ? "hit" : "miss",
          // D8-F1: distance_m removed — distance-to-nearest-mosque is a religious-practice signal.
          overpass_latency_ms: r.overpass_latency_ms ?? null,
          cache_source: r.cache_source ?? null,
          render_latency_ms: Date.now() - t0,
        });
      })
      .catch(() => {
        if (cancelled) return;
        const lastGood = mosqueCacheKey ? readLastGood<NearestMosqueResult>(mosqueCacheKey) : null;
        if (lastGood && lastGood.found) {
          setMosque(lastGood);
          setMosqueError(false);
        } else {
          setMosque({ found: false, reason: "unavailable" });
          setMosqueError(true);
        }
        track("nearest_mosque_load", {
          session_id: sessionId,
          outcome: "error",
          // D8-F1: distance_m removed (see above).
          overpass_latency_ms: null,
          cache_source: null,
          render_latency_ms: Date.now() - t0,
        });
      })
      .finally(() => {
        if (cancelled) return;
        setMosqueLoading(false);
        setMosqueAttemptAt(Date.now());
      });
    return () => {
      cancelled = true;
    };
  }, [fetchMosque, lat, lng, hasCoords, mosqueNonce, sessionId, mosqueCacheKey, canLoadMosque]);

  const retryPrayer = useCallback(() => {
    if (prayerLoading) return;
    setPrayerNonce((n) => {
      const next = n + 1;
      track("prayer_context_retry", { session_id: sessionId, attempt: next });
      return next;
    });
  }, [sessionId, prayerLoading]);
  const retryMosque = useCallback(() => {
    if (mosqueLoading) return;
    setMosqueNonce((n) => {
      const next = n + 1;
      track("nearest_mosque_retry", { session_id: sessionId, attempt: next });
      return next;
    });
  }, [sessionId, mosqueLoading]);

  const hasPrayerLine = !!prayer?.before_kickoff && !!prayer?.label && !!prayer?.time;
  const tzLabel = tzShortName(prayer?.tz ?? null);
  const timeLabel = prayer?.time ? to12h(prayer.time) : null;

  // FR-079i/j — the location and timezone the values were computed for, plus
  // a timestamp, so a reader can judge freshness. FR-079h/l — every calculated
  // value is labelled approximate and never presented as authoritative.
  const coordsLabel =
    hasCoords && typeof lat === "number" && typeof lng === "number"
      ? `${lat.toFixed(3)}, ${lng.toFixed(3)}`
      : null;
  const fetchedLabel =
    typeof prayer?.fetched_at === "number" && Number.isFinite(prayer.fetched_at)
      ? formatAttempt(prayer.fetched_at)
      : null;

  return (
    <section
      aria-label={t("pp.aria")}
      className="rounded-3xl border border-indigo-500/30 bg-indigo-50/85 p-4 dark:border-indigo-400/25 dark:bg-indigo-500/5"
    >
      <header className="flex items-center gap-2">
        <Moon className="h-4 w-4 text-indigo-700 dark:text-indigo-200" aria-hidden />
        <h2 className="font-display text-sm font-bold text-indigo-950 dark:text-pearl">{t("pp.title")}</h2>
      </header>

      <p
        data-testid="prayer-source-attribution"
        className="mt-1 text-[10px] leading-relaxed text-indigo-800/90 dark:text-indigo-200/80"
      >
        {prayer ? describePrayerProvenance(prayer, t) : t("pp.approx")}
        {coordsLabel ? ` · ${t("pp.venueCoords", { coords: coordsLabel })}` : ""}
        {tzLabel ? ` · ${tzLabel}` : ""}. {t("pp.verify")}
      </p>
      <p
        data-testid="prayer-data-freshness"
        data-fetched-at={prayer?.fetched_at}
        data-cache-state={prayerSaved ? "saved" : "fresh"}
        className="text-[10px] text-indigo-800/90 dark:text-indigo-200/80"
      >
        {fetchedLabel
          ? t("pp.fetched", { when: fetchedLabel })
          : prayerAttemptAt
            ? t("pp.lastChecked", { when: formatAttempt(prayerAttemptAt) ?? "" })
            : ""}
        {prayerSaved ? ` ${t("pp.saved")}` : ""}
      </p>

      {/* Prayer near kickoff */}
      <section aria-labelledby="prayer-near-kickoff-heading" className="mt-3">
        <h3
          id="prayer-near-kickoff-heading"
          className="text-[10px] uppercase tracking-wider text-indigo-700 dark:text-indigo-200/70"
        >
          {t("pp.nearKickoff")}
        </h3>
        <div className="mt-1 text-xs text-indigo-950 dark:text-indigo-100/90">
          {prayerLoading ? (
            <div className="space-y-2" aria-live="polite" aria-busy="true">
              <Skeleton className="h-3 w-2/3" />
              <Skeleton className="h-3 w-1/2" />
            </div>
          ) : prayerError ? (
            <div className="mt-1 flex flex-wrap items-center gap-2 text-indigo-900/80 dark:text-mist">
              <span>{t("pp.unavailable")}</span>
              {!embedded && (<button
                type="button"
                onClick={retryPrayer}
                disabled={prayerLoading}
                aria-busy={prayerLoading}
                aria-label={
                  prayerAttemptAt
                    ? t("pp.retryTimesAriaAt", { when: formatAttempt(prayerAttemptAt) ?? "" })
                    : t("pp.retryTimesAria")
                }
                className="inline-flex min-h-11 items-center gap-1 rounded-full border border-indigo-500/35 px-2 py-0.5 text-[11px] font-medium text-indigo-900 hover:bg-indigo-500/10 disabled:cursor-not-allowed disabled:opacity-60 dark:border-indigo-300/30 dark:text-indigo-100 dark:hover:bg-indigo-400/10"
              >
                <RefreshCw
                  className={`h-3 w-3 ${prayerLoading ? "animate-spin motion-reduce:animate-none" : ""}`}
                  aria-hidden
                />
                {prayerLoading ? t("pp.retrying") : t("pp.retry")}
              </button>)}
              {prayerAttemptAt ? (
                <span className="text-[10px] text-indigo-700/80 dark:text-indigo-200/70">
                  {t("pp.lastTried", { when: formatAttempt(prayerAttemptAt) ?? "" })}
                </span>
              ) : null}
            </div>
          ) : hasPrayerLine ? (
            <p
              className="text-indigo-950 dark:text-indigo-50"
              aria-label={`${prayer!.label} at ${timeLabel}${tzLabel ? ` ${tzLabel}` : ""}${
                typeof prayer!.minutes_before_kickoff === "number" &&
                prayer!.minutes_before_kickoff > 0
                  ? `, about ${prayer!.minutes_before_kickoff} minutes before kickoff`
                  : ", before kickoff"
              }`}
            >
              <span className="font-semibold">{prayer!.label}</span> {t("pp.atWord")}{" "}
              <span className="tabular-nums">{timeLabel}</span>
              {prayer!.authority?.kind === "calculated" ? (
                <span
                  data-testid="prayer-estimated-chip"
                  className="ml-1 rounded-full border border-amber-500/40 bg-amber-500/10 px-1.5 py-0.5 align-middle text-[10px] font-semibold uppercase tracking-wide text-amber-800 dark:text-amber-200"
                >
                  {t("pp.estimatedChip")}
                </span>
              ) : null}
              {tzLabel ? (
                <span className="ml-1 text-[10px] text-indigo-700 dark:text-indigo-100/70">{tzLabel}</span>
              ) : null}
              {typeof prayer!.minutes_before_kickoff === "number" &&
              prayer!.minutes_before_kickoff > 0
                ? ` — ${t("pp.beforeMin", { n: prayer!.minutes_before_kickoff })}`
                : ` — ${t("pp.beforeKick")}`}
              . {t("pp.pray")}
            </p>
          ) : prayer?.reason === "no_coords" ? (
            <p className="text-indigo-900/80 dark:text-mist">
              {t("pp.noCoords")}
            </p>
          ) : prayer?.reason === "no_venue" ? (
            <p className="text-indigo-900/80 dark:text-mist">{t("pp.noVenue")}</p>
          ) : prayer?.reason === "no_window" ? (
            <p className="text-indigo-900/80 dark:text-mist">{t("pp.noPrayer")}</p>
          ) : (
            /* Every other state — an unavailable source, a missing timezone, a
               response with no reason at all — is a state where the app could
               not check. It must never be narrated as a finding. */
            <p className="text-indigo-900/80 dark:text-mist">{t("pp.prayerCannotCheck")}</p>
          )}
        </div>
      </section>

      {venueHasPrayerSpace && (
        <p className="mt-2 text-[11px] font-medium text-indigo-900 dark:text-indigo-100/90">{t("pp.space")}</p>
      )}

      {/* Nearest mosque */}
      {canLoadMosque && (hasCoords || mosque !== null) && (
        <section
          aria-labelledby="nearest-mosque-heading"
          className="mt-3 flex items-start gap-2 text-xs text-indigo-950 dark:text-indigo-100/90"
        >
          <MapPin className="mt-[2px] h-3.5 w-3.5 shrink-0 text-indigo-700 dark:text-indigo-200" aria-hidden />
          <div className="min-w-0 flex-1">
            <h3
              id="nearest-mosque-heading"
              className="text-[10px] uppercase tracking-wider text-indigo-700 dark:text-indigo-200/70"
            >
              {t("pp.mosque")}
            </h3>
            {mosqueLoading ? (
              <div className="mt-1 space-y-2" aria-live="polite" aria-busy="true">
                <Skeleton className="h-3 w-3/4" />
                <Skeleton className="h-3 w-1/3" />
              </div>
            ) : mosqueError ? (
              <div className="mt-1 flex flex-wrap items-center gap-2 text-indigo-900/80 dark:text-mist">
                <span>{t("pp.mosqueDown")}</span>
                {mosque && mosque.found === false && (mosque.mirror_failures?.length ?? 0) > 0 ? (
                  <span
                    className="text-[10px] text-indigo-700/80 dark:text-indigo-200/70"
                    data-testid="nearest-mosque-reasons"
                  >
                    {mosque.mirror_failures!
                      .map((failure) => `${failure.host} ${t(mirrorReasonKey(failure.reason))}`)
                      .join(" · ")}
                  </span>
                ) : null}
                {!embedded && (<button
                  type="button"
                  onClick={retryMosque}
                  disabled={mosqueLoading}
                  aria-busy={mosqueLoading}
                  aria-label={
                    mosqueAttemptAt
                      ? t("pp.mosqueRetryAriaAt", { when: formatAttempt(mosqueAttemptAt) ?? "" })
                      : t("pp.mosqueRetryAria")
                  }
                  className="inline-flex min-h-11 items-center gap-1 rounded-full border border-indigo-500/35 px-2 py-0.5 text-[11px] font-medium text-indigo-900 hover:bg-indigo-500/10 disabled:cursor-not-allowed disabled:opacity-60 dark:border-indigo-300/30 dark:text-indigo-100 dark:hover:bg-indigo-400/10"
                >
                  <RefreshCw
                    className={`h-3 w-3 ${mosqueLoading ? "animate-spin motion-reduce:animate-none" : ""}`}
                    aria-hidden
                  />
                  {mosqueLoading ? t("pp.retrying") : t("pp.retry")}
                </button>)}
                {mosqueAttemptAt ? (
                  <span className="text-[10px] text-indigo-700/80 dark:text-indigo-200/70">
                    {t("pp.lastTried", { when: formatAttempt(mosqueAttemptAt) ?? "" })}
                  </span>
                ) : null}
              </div>
            ) : mosque && mosque.found ? (
              <>
              <a
                href={mosque.osm_url}
                target="_blank"
                rel="noreferrer noopener"
                className="mt-1 block text-indigo-950 hover:underline dark:text-indigo-50"
                aria-label={`${mosque.name}. ${distanceAriaLabel(mosque.distance_m)}. Opens on OpenStreetMap.`}
              >
                <span className="font-semibold break-words">{mosque.name}</span>
                <span className="ml-1 text-indigo-800 dark:text-indigo-100/80">
                  · {formatDistance(mosque.distance_m, t)}
                </span>
                {mosque.address ? (
                  <div className="text-[11px] text-indigo-800/80 break-words dark:text-indigo-100/70">{mosque.address}</div>
                ) : null}
              </a>
              {mosque.mirror ? (
                <div
                  className="text-[10px] text-indigo-800/70 dark:text-indigo-200/60"
                  data-testid="nearest-mosque-mirror"
                >
                  {t("pp.mosqueVia", { host: mosque.mirror })}
                </div>
              ) : null}
              {buildVenueDirectionsUrl({
                latitude: mosque.lat,
                longitude: mosque.lng,
                travelMode: "walking",
              }) && (
                <a
                  href={buildVenueDirectionsUrl({
                    latitude: mosque.lat,
                    longitude: mosque.lng,
                    travelMode: "walking",
                  }) as string}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="nearest-mosque-google-directions"
                  className="mt-1.5 inline-flex min-h-11 items-center rounded-lg border border-indigo-500/35 bg-indigo-500/10 px-3 text-[11px] font-semibold text-indigo-900 hover:bg-indigo-500/15 dark:border-indigo-200/30 dark:bg-transparent dark:text-indigo-100 dark:hover:bg-indigo-200/10"
                >
                  {t("pp.walking")}
                </a>
              )}
              {mosque.stale_since && (
                <p className="mt-1 text-[10px] text-amber-800 dark:text-amber-200" data-testid="nearest-mosque-saved-result">
                  {t("pp.savedOsm", { date: new Date(mosque.stale_since).toLocaleDateString() })}
                </p>
              )}
              </>
            ) : (
              <p className="mt-1 text-mist">{t("pp.mosqueNone")}</p>
            )}
          </div>
        </section>
      )}
    </section>
  );
}
