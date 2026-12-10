import { useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { RefreshCw } from "lucide-react";
import { getCanonicalPrayerTimes } from "@/lib/prayer-canonical";
import { getVenuePrayerContext } from "@/lib/rsvp.functions";
import { isValidCoord } from "@/lib/qibla";
import { to12h } from "@/lib/prayer-next";
import { isValidIanaTimezone } from "@/lib/timezone";
import { useI18n } from "@/lib/i18n";
import { sessionPrayerWindow } from "@/lib/prayer-window";

type PrayerPill = { key: string; label: string; time: string; at: number };
type WindowState = {
  scope: string;
  loading: boolean;
  error: boolean;
  restricted: boolean;
  pills: PrayerPill[];
  source: string | null;
  estimated: boolean;
  message?: string | null;
};

function localDateKey(at: number, timezone: string | null): string {
  const date = new Date(at);
  if (!timezone) return date.toISOString().slice(0, 10);
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(date);
    const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
    return `${get("year")}-${get("month")}-${get("day")}`;
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

function addDate(dateKey: string, days: number): string {
  const date = new Date(`${dateKey}T12:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function datesBetween(first: string, last: string): string[] {
  const dates: string[] = [];
  let date = first;
  // Sports sessions are short; reject a malformed/overlong window rather
  // than issuing a large number of upstream requests.
  while (date <= last && dates.length <= 7) {
    dates.push(date);
    date = addDate(date, 1);
  }
  return date <= last ? [] : dates;
}

function canonicalAnchorForLocalDate(dateKey: string, timezone: string | null): Date {
  const atUtcNoon = new Date(`${dateKey}T12:00:00.000Z`);
  if (!timezone) return atUtcNoon;
  const localAtNoon = localDateKey(atUtcNoon.getTime(), timezone);
  if (localAtNoon === dateKey) return atUtcNoon;
  // The canonical helper sends a YYYY-MM-DD anchor to the server. Shift the
  // UTC anchor one day at the rare edge timezones whose UTC noon lands on an
  // adjacent venue-local day.
  return new Date(`${addDate(dateKey, localAtNoon > dateKey ? -1 : 1)}T12:00:00.000Z`);
}

function wallTimeToUtcMs(dateKey: string, hhmm: string, timezone: string | null): number | null {
  const dateMatch = dateKey.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const timeMatch = hhmm.match(/^(\d{1,2}):(\d{2})/);
  if (!dateMatch || !timeMatch) return null;
  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  const hour = Number(timeMatch[1]);
  const minute = Number(timeMatch[2]);
  const utcGuess = Date.UTC(year, month - 1, day, hour, minute, 0);
  if (!timezone) return utcGuess;
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
      hour12: false,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }).formatToParts(new Date(utcGuess));
    const get = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0);
    const asIfLocal = Date.UTC(
      get("year"),
      get("month") - 1,
      get("day"),
      get("hour") === 24 ? 0 : get("hour"),
      get("minute"),
      get("second"),
    );
    return utcGuess - (asIfLocal - utcGuess);
  } catch {
    return utcGuess;
  }
}

export function collectSessionPrayerPills(input: {
  days: Array<{
    date: string;
    timezone: string | null;
    prayers: Array<{ key: string; label: string; time: string }>;
  }>;
  windowStart: number;
  windowEnd: number;
  fallbackTimezone: string | null;
}): PrayerPill[] {
  const all: PrayerPill[] = [];
  for (const result of input.days) {
    // The canonical provider's zone wins only when it is real. Otherwise fall
    // back to the verified venue zone. With neither, the wall-clock times
    // cannot be placed on a timeline — dropping them is truthful, treating
    // them as UTC silently moves every prayer.
    const timezone = isValidIanaTimezone(result.timezone)
      ? result.timezone
      : isValidIanaTimezone(input.fallbackTimezone)
        ? input.fallbackTimezone
        : null;
    if (!timezone) continue;
    for (const prayer of result.prayers) {
      const at = wallTimeToUtcMs(result.date, prayer.time, timezone);
      if (at == null || at < input.windowStart || at > input.windowEnd) continue;
      all.push({ key: prayer.key, label: prayer.label, time: prayer.time, at });
    }
  }
  return all.sort((a, b) => a.at - b.at);
}

/**
 * Canonical prayer chips for the session window, shown alongside kickoff.
 * The session visibility check must succeed before any coordinate-based
 * prayer request is made, and no result is persisted to local storage.
 */
export function SessionPrayerWindowPills({
  sessionId,
  viewerId,
  lat,
  lng,
  startAt,
  endAt,
  embedded = false,
}: {
  sessionId: string;
  viewerId?: string | null;
  lat: number | null | undefined;
  lng: number | null | undefined;
  startAt: string | null | undefined;
  endAt: string | null | undefined;
  /** 030 T020: inside VenuePrayerSurface the parent owns the single Retry. */
  embedded?: boolean;
}) {
  const { t } = useI18n();
  const fetchContext = useServerFn(getVenuePrayerContext);
  const [refresh, setRefresh] = useState(0);
  const [state, setState] = useState<WindowState | null>(null);
  const requestSequence = useRef(0);
  const scope = useMemo(
    () => `${sessionId}:${viewerId ?? "guest"}:${lat ?? "none"}:${lng ?? "none"}:${startAt ?? "none"}:${endAt ?? "none"}`,
    [sessionId, viewerId, lat, lng, startAt, endAt],
  );

  useEffect(() => {
    const onOnline = () => {
      requestSequence.current += 1;
      setState(null);
      setRefresh((value) => value + 1);
    };
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const requestId = ++requestSequence.current;
    setState({ scope, loading: true, error: false, restricted: false, pills: [], source: null, estimated: false });
    const run = async () => {
      const verified = await fetchContext({ data: { session_id: sessionId } });
      if (cancelled || requestId !== requestSequence.current) return;
      if (verified?.access_verified !== true) {
        setState({ scope, loading: false, error: false, restricted: true, pills: [], source: null, estimated: false });
        return;
      }
      const startMs = startAt ? Date.parse(startAt) : Number.NaN;
      const explicitEndMs = endAt ? Date.parse(endAt) : Number.NaN;
      const endMs = Number.isFinite(explicitEndMs) && explicitEndMs >= startMs ? explicitEndMs : startMs;
      if (!isValidCoord(lat, lng) || !Number.isFinite(startMs) || !Number.isFinite(endMs)) {
        setState({ scope, loading: false, error: false, restricted: false, pills: [], source: null, estimated: false, message: "Prayer timings are unavailable because the venue or session time is missing." });
        return;
      }

      const { start: windowStart, end: windowEnd } = sessionPrayerWindow(startMs, endMs);
      if (windowEnd - windowStart > 8 * 24 * 60 * 60_000) {
        throw new Error("Prayer window exceeds supported session duration");
      }
      const timezone = verified.tz ?? null;
      const firstDay = localDateKey(windowStart, timezone);
      const lastDay = localDateKey(windowEnd, timezone);
      const dateKeys = datesBetween(firstDay, lastDay);
      if (!dateKeys.length) throw new Error("Prayer window date range is invalid");

      const days = await Promise.all(
        dateKeys.map(async (date) => {
          const result = await getCanonicalPrayerTimes({
            lat: lat as number,
            lng: lng as number,
            at: canonicalAnchorForLocalDate(date, timezone),
          });
          return {
            date: result.date,
            timezone: result.timezone,
            prayers: result.prayers.map((prayer) => ({
              key: prayer.key,
              label: prayer.label,
              time: prayer.time,
            })),
            result,
          };
        }),
      );
      if (cancelled || requestId !== requestSequence.current) return;
      // No usable zone means no honest timeline. Say so instead of showing
      // wall-clock times that are really UTC.
      const hasVerifiedZone =
        isValidIanaTimezone(verified.tz) || days.some((day) => isValidIanaTimezone(day.timezone));
      if (!hasVerifiedZone) {
        setState({
          scope,
          loading: false,
          error: false,
          restricted: false,
          pills: [],
          source: null,
          estimated: false,
          message: "Prayer times are unavailable because the venue timezone could not be verified.",
        });
        return;
      }
      const pills = collectSessionPrayerPills({ days, windowStart, windowEnd, fallbackTimezone: timezone });
      const source = days[0]?.result.authority.kind === "official"
        ? days[0].result.authority.label
        : days[0]?.result.authority.method.name ?? null;
      setState({
        scope,
        loading: false,
        error: false,
        restricted: false,
        pills,
        source,
        estimated: days.some((day) => day.result.estimated === true),
      });
    };
    void run().catch(() => {
      if (!cancelled && requestId === requestSequence.current) {
        setState({ scope, loading: false, error: true, restricted: false, pills: [], source: null, estimated: false });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [fetchContext, sessionId, scope, lat, lng, startAt, endAt, refresh]);

  const visible = state?.scope === scope ? state : null;
  if (!visible || visible.restricted) return null;
  if (visible.loading) {
    return <span role="status" aria-label="Loading prayer times" className="text-[10px] text-mist">Loading prayer times…</span>;
  }
  if (visible.error) {
    return (
      <span role="alert" className="inline-flex flex-wrap items-center gap-2 text-[10px] text-mist">
        {t("sd.prayer.unavailable")}
        {!embedded && (
          <button type="button" onClick={() => setRefresh((value) => value + 1)} className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-border px-3 text-xs text-pearl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow">
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Retry
          </button>
        )}
      </span>
    );
  }

  return (
    <div className="inline-flex flex-wrap items-center gap-1.5" aria-label="Prayer times within the session window" data-testid="session-prayer-window-pills">
      {visible.pills.length ? visible.pills.map((prayer) => (
        <span key={`${prayer.key}:${prayer.at}`} className="inline-flex min-h-8 items-center gap-1 rounded-full border border-indigo-300/25 bg-indigo-500/10 px-2.5 py-1 text-[10px] text-indigo-100" aria-label={`${prayer.label} at ${to12h(prayer.time)} during the session window`}>
          <span className="font-semibold">{prayer.label}</span>
          <time dateTime={new Date(prayer.at).toISOString()}>{to12h(prayer.time)}</time>
        </span>
      )) : (
        <span className="text-[10px] text-mist">{visible.message ?? "No prayer times fall near this session."}</span>
      )}
      <span className="sr-only">
        Canonical prayer timings from {visible.source ?? "the prayer-time service"}{visible.estimated ? ", estimated" : ""}.
      </span>
    </div>
  );
}

