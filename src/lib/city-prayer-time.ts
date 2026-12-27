/**
 * Pure, client-safe helpers for the Deen hub's worldwide prayer times.
 *
 * Times are wall-clock times in the SELECTED city's IANA timezone. Every
 * conversion here uses the city's zone (DST-aware), never the phone's zone.
 */
import { localDateInTz } from "@/lib/time-zone";

export type CityPrayerKey = "fajr" | "dhuhr" | "asr" | "maghrib" | "isha";
export type CityPrayerSlot = { key: CityPrayerKey; time: string };

export const CITY_PRAYER_KEYS: readonly CityPrayerKey[] = [
  "fajr",
  "dhuhr",
  "asr",
  "maghrib",
  "isha",
];

export function parseHm(hhmm: string | null | undefined): { h: number; m: number } | null {
  if (!hhmm) return null;
  const match = String(hhmm).match(/^(\d{1,2}):(\d{2})/);
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (!Number.isFinite(h) || !Number.isFinite(m) || h < 0 || h > 23 || m < 0 || m > 59) return null;
  return { h, m };
}

/** Normalise any upstream time string to HH:mm, or fall back. */
export function normalizeHm(value: unknown, fallback = ""): string {
  if (typeof value !== "string") return fallback;
  const head = value.trim().split(/\s+/)[0] ?? "";
  const parsed = parseHm(head);
  return parsed ? `${String(parsed.h).padStart(2, "0")}:${String(parsed.m).padStart(2, "0")}` : fallback;
}

export function addDaysYmd(ymd: string, days: number): string {
  const [y, mo, d] = ymd.split("-").map(Number);
  const base = Date.UTC(y, (mo || 1) - 1, d || 1);
  return new Date(base + days * 86_400_000).toISOString().slice(0, 10);
}

function tzOffsetMs(instant: Date, tz: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(instant);
  const num = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const asUtc = Date.UTC(
    num("year"),
    num("month") - 1,
    num("day"),
    num("hour") % 24,
    num("minute"),
    num("second"),
  );
  return asUtc - instant.getTime();
}

/**
 * Convert a wall-clock date+time in an IANA timezone to UTC epoch ms.
 * DST-safe (re-checks the offset after the first guess). Returns null when
 * the zone is invalid or the time is malformed.
 */
export function zonedDateTimeToUtcMs(dateYmd: string, hhmm: string, tz: string): number | null {
  const [y, mo, d] = dateYmd.split("-").map(Number);
  const hm = parseHm(hhmm);
  if (!y || !mo || !d || !hm) return null;
  const guess = Date.UTC(y, mo - 1, d, hm.h, hm.m, 0);
  try {
    const off1 = tzOffsetMs(new Date(guess), tz);
    let utc = guess - off1;
    const off2 = tzOffsetMs(new Date(utc), tz);
    if (off2 !== off1) utc = guess - off2;
    return utc;
  } catch {
    return null;
  }
}

export type NextPrayerHit = {
  key: CityPrayerKey;
  time: string;
  atMs: number;
  isTomorrow: boolean;
};

/**
 * First of the five daily prayers strictly after nowMs for the given city's
 * wall clock. Falls back to tomorrow's Fajr when every prayer today passed.
 */
export function nextPrayerSlot(input: {
  nowMs: number;
  tz: string;
  todayDate?: string | null;
  today: readonly CityPrayerSlot[];
  tomorrowFajr?: { date: string; time: string } | null;
}): NextPrayerHit | null {
  const { nowMs, tz } = input;
  let todayDate = input.todayDate ?? null;
  if (!todayDate) {
    try {
      todayDate = localDateInTz(new Date(nowMs), tz);
    } catch {
      return null;
    }
  }
  let best: NextPrayerHit | null = null;
  for (const slot of input.today) {
    const atMs = zonedDateTimeToUtcMs(todayDate, slot.time, tz);
    if (atMs == null) continue;
    if (atMs > nowMs && (!best || atMs < best.atMs)) {
      best = { key: slot.key, time: slot.time, atMs, isTomorrow: false };
    }
  }
  if (best) return best;
  if (input.tomorrowFajr) {
    const atMs = zonedDateTimeToUtcMs(input.tomorrowFajr.date, input.tomorrowFajr.time, tz);
    if (atMs != null && atMs > nowMs) {
      return { key: "fajr", time: input.tomorrowFajr.time, atMs, isTomorrow: true };
    }
  }
  return null;
}

export function formatCountdownParts(ms: number): {
  totalSeconds: number;
  h: number;
  m: number;
  s: number;
} {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  return { totalSeconds, h, m, s };
}

const LOCALE_TAGS: Record<string, string> = {
  en: "en-GB",
  ms: "ms-MY",
  ar: "ar-EG",
  id: "id-ID",
  tr: "tr-TR",
  ur: "ur-PK",
  fr: "fr-FR",
  zh: "zh-CN",
};

export function localeTagFor(locale: string): string {
  return LOCALE_TAGS[locale] ?? "en-GB";
}

export function formatCityDate(dateYmd: string, tz: string, locale: string): string {
  try {
    const iso = /^\d{4}-\d{2}-\d{2}$/.test(dateYmd) ? `${dateYmd}T12:00:00Z` : dateYmd;
    return new Intl.DateTimeFormat(localeTagFor(locale), {
      timeZone: tz,
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(new Date(iso));
  } catch {
    return dateYmd;
  }
}

export function formatClockInTz(nowMs: number, tz: string, locale: string): string {
  try {
    return new Intl.DateTimeFormat(localeTagFor(locale), {
      timeZone: tz,
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(new Date(nowMs));
  } catch {
    return "";
  }
}

/** Format a wall-clock prayer time (HH:mm) in the reader's locale. */
export function formatWallClockTime(hhmm: string, locale: string): string {
  const parsed = parseHm(hhmm);
  if (!parsed) return hhmm || "\u2014";
  try {
    return new Intl.DateTimeFormat(localeTagFor(locale), {
      timeZone: "UTC",
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(Date.UTC(2000, 0, 1, parsed.h, parsed.m)));
  } catch {
    return hhmm;
  }
}

/**
 * Source attribution for a prayer-times result. Official local schedules
 * (JAKIM e-Solat, MUIS Singapore) are named as such; every calculated
 * result is labelled calculated and never called official.
 */
export function describePrayerSource(input: {
  authority: "official" | "calculated";
  methodName: string;
  officialLabel?: string | null;
}): { label: string; url: string } {
  if (input.authority === "official") {
    const label = input.officialLabel || input.methodName;
    const jakim = /jakim|e-solat/i.test(label);
    return {
      label,
      url: jakim ? "https://www.e-solat.gov.my/" : "https://www.muis.gov.sg/",
    };
  }
  return {
    label: `Calculated \u00B7 AlAdhan \u00B7 ${input.methodName}`,
    url: "https://aladhan.com/calculation-methods",
  };
}
