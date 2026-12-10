/**
 * Shared prayer selection + label logic.
 *
 * Both PremiumSessionMap (client-side compute against canonical timings)
 * and PrayerContextPanel (server-computed via getVenuePrayerContext) route
 * their display through the formatters here, so the "which prayer" and
 * "how it reads" match across surfaces. Selection helpers are DST-safe
 * (mirror of the server `zonedToUtcMs` in `src/lib/rsvp.functions.ts`).
 */

import { PRAYER_WINDOW_AFTER_MS, PRAYER_WINDOW_BEFORE_MS } from "@/lib/prayer-window";

export const PRAYER_ORDER = ["Fajr", "Dhuhr", "Asr", "Maghrib", "Isha"] as const;
export type PrayerName = (typeof PRAYER_ORDER)[number];

export const PRAYER_ENCOURAGEMENT: Record<string, string> = {
  Fajr: "Victory begins with intention.",
  Dhuhr: "Pause. Reset. Pray.",
  Asr: "Protect your salah between matches.",
  Maghrib: "Barakah in discipline.",
  Isha: "End the day with light.",
};

/** Format "HH:mm" (or "HH:mm:ss") as 12-hour "h:mm AM/PM". */
export function to12h(hhmm: string | null | undefined): string {
  if (!hhmm) return "—";
  const m = hhmm.match(/^(\d{1,2}):(\d{2})/);
  if (!m) return hhmm;
  let h = Number(m[1]);
  const suf = h >= 12 ? "PM" : "AM";
  h = h % 12;
  if (h === 0) h = 12;
  return `${h}:${m[2]} ${suf}`;
}

/** Short timezone label (e.g. "GMT+8", "PDT") for a given IANA tz. */
export function tzShortName(tz: string | null | undefined, at: Date = new Date()): string {
  if (!tz) return "";
  try {
    const parts = new Intl.DateTimeFormat("en", {
      timeZone: tz,
      timeZoneName: "short",
    }).formatToParts(at);
    return parts.find((p) => p.type === "timeZoneName")?.value ?? "";
  } catch {
    return "";
  }
}

/**
 * Interpret wall-clock HH:mm on the venue-local day of `refMs` in the
 * supplied IANA `tz`, returning absolute UTC ms. DST-safe. Falls back to
 * browser-local time when no tz is supplied.
 */
export function zonedWallToUtcMs(refMs: number, hh: number, mm: number, tz: string | null): number {
  if (!tz) {
    const d = new Date(refMs);
    d.setHours(hh, mm, 0, 0);
    return d.getTime();
  }
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hour12: false,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date(refMs));
    const g = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
    const y = g("year"),
      mo = g("month"),
      d = g("day");
    const utcGuess = Date.UTC(y, mo - 1, d, hh, mm, 0);
    const p2 = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hour12: false,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }).formatToParts(new Date(utcGuess));
    const g2 = (t: string) => Number(p2.find((p) => p.type === t)?.value ?? 0);
    const asIfLocal = Date.UTC(
      g2("year"),
      g2("month") - 1,
      g2("day"),
      g2("hour") === 24 ? 0 : g2("hour"),
      g2("minute"),
      g2("second"),
    );
    return utcGuess - (asIfLocal - utcGuess);
  } catch {
    const d = new Date(refMs);
    d.setHours(hh, mm, 0, 0);
    return d.getTime();
  }
}

export type NextPrayerHit = {
  name: string;
  at: string; // "HH:mm"
  mins: number | null; // minutes until (positive) — null when nothing strictly after ref
};

/**
 * Next prayer strictly after `reference`. Wall-clock times are interpreted
 * in the venue `tz` (falls back to browser-local when null).
 */
export function selectNextPrayer(
  timings: Record<string, string> | null,
  reference: Date = new Date(),
  tz: string | null = null,
): NextPrayerHit | null {
  if (!timings) return null;
  for (const name of PRAYER_ORDER) {
    const t = timings[name];
    if (!t) continue;
    const m = t.match(/^(\d{1,2}):(\d{2})/);
    if (!m) continue;
    const h = Number(m[1]),
      mm = Number(m[2]);
    const dtMs = zonedWallToUtcMs(reference.getTime(), h, mm, tz);
    if (dtMs > reference.getTime()) {
      return { name, at: t, mins: Math.round((dtMs - reference.getTime()) / 60000) };
    }
  }
  return { name: "Fajr", at: timings["Fajr"] ?? "", mins: null };
}

/**
 * Prayer BEFORE kickoff, within a 6h window, preferring Maghrib/Isha then
 * closest fard. Considers previous venue-local day too so early-morning
 * kickoffs pick up the true prior-evening Isha. Mirrors the server
 * getVenuePrayerContext selection.
 */
export function selectPrayerBeforeKickoff(
  todayTimings: Record<string, string> | null,
  prevTimings: Record<string, string> | null,
  kickoff: Date,
  tz: string | null,
  windowHours = 6,
): { name: string; at: string; minsBefore: number } | null {
  const kickoffMs = kickoff.getTime();
  const winMs = windowHours * 60 * 60_000;
  const cands: Array<{ name: string; at: string; dt: number }> = [];
  const push = (t: Record<string, string> | null, refMs: number) => {
    if (!t) return;
    for (const name of PRAYER_ORDER) {
      const v = t[name];
      if (!v) continue;
      const m = v.match(/^(\d{1,2}):(\d{2})/);
      if (!m) continue;
      const dt = zonedWallToUtcMs(refMs, Number(m[1]), Number(m[2]), tz);
      cands.push({ name, at: v, dt });
    }
  };
  push(prevTimings, kickoffMs - 24 * 60 * 60_000);
  push(todayTimings, kickoffMs);
  const inWindow = cands.filter((c) => c.dt <= kickoffMs && kickoffMs - c.dt <= winMs);
  const preferred =
    inWindow
      .filter((c) => c.name === "Maghrib" || c.name === "Isha")
      .sort((a, b) => b.dt - a.dt)[0] ??
    inWindow.sort((a, b) => b.dt - a.dt)[0] ??
    null;
  if (!preferred) return null;
  return {
    name: preferred.name,
    at: preferred.at,
    minsBefore: Math.round((kickoffMs - preferred.dt) / 60000),
  };
}

/** Format a positive minutes gap as "Xm" / "Xh Ym" / "Xh". */
export function formatMinutesGap(mins: number): string {
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

export function formatMinutesUntil(mins: number): string {
  return `in ${formatMinutesGap(mins)}`;
}

export function formatMinutesBeforeKickoff(mins: number): string {
  return `${formatMinutesGap(mins)} before kickoff`;
}

/** Reminder window label for a given minutes-until-kickoff. Matches the server engine. */
export type ReminderWindow = "T-90m" | "T-60m" | "T-45m" | null;
export function matchedReminderWindow(minsUntilKickoff: number): ReminderWindow {
  if (minsUntilKickoff <= 50 && minsUntilKickoff >= 30) return "T-45m";
  if (minsUntilKickoff <= 75 && minsUntilKickoff > 50) return "T-60m";
  if (minsUntilKickoff <= 105 && minsUntilKickoff > 75) return "T-90m";
  return null;
}

/**
 * Display choice for a session timeline; independent from the server's
 * pre-kickoff RSVP reminder choice. Prioritize a prayer DURING the session,
 * then one shortly BEFORE kickoff, then one shortly AFTER the session.
 * `dt` is an absolute timestamp already resolved in the venue timezone.
 * No prayer is invented when the verified schedule lacks a nearby match.
 */
export type SessionPrayerRelation = "before" | "during" | "after";
export function selectSessionWindowPrayer<T extends { dt: number }>(
  candidates: readonly T[],
  kickoffMs: number,
  endMs: number,
): { candidate: T; relation: SessionPrayerRelation; minutesGap: number } | null {
  if (!Number.isFinite(kickoffMs)) return null;
  const end = Number.isFinite(endMs) && endMs > kickoffMs ? endMs : kickoffMs;
  const valid = candidates.filter((c) => Number.isFinite(c.dt));
  const during = valid
    .filter((c) => c.dt >= kickoffMs && c.dt <= end)
    .sort((a, b) => a.dt - b.dt)[0];
  if (during) {
    return {
      candidate: during,
      relation: "during",
      minutesGap: Math.round((during.dt - kickoffMs) / 60_000),
    };
  }
  const before = valid
    .filter((c) => c.dt < kickoffMs && kickoffMs - c.dt <= PRAYER_WINDOW_BEFORE_MS)
    .sort((a, b) => b.dt - a.dt)[0];
  if (before) {
    return {
      candidate: before,
      relation: "before",
      minutesGap: Math.round((kickoffMs - before.dt) / 60_000),
    };
  }
  const after = valid
    .filter((c) => c.dt > end && c.dt - end <= PRAYER_WINDOW_AFTER_MS)
    .sort((a, b) => a.dt - b.dt)[0];
  if (after) {
    return {
      candidate: after,
      relation: "after",
      minutesGap: Math.round((after.dt - end) / 60_000),
    };
  }
  return null;
}

