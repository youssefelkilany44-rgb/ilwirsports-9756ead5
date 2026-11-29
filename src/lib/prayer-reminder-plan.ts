import type { CanonicalPrayerResult } from "@/lib/prayer-canonical";
import { localDateInTz } from "@/lib/time-zone";

export const PRAYER_REMINDER_KEYS = ["fajr", "dhuhr", "asr", "maghrib", "isha"] as const;
export type PrayerReminderKey = (typeof PRAYER_REMINDER_KEYS)[number];
export type PrayerReminderTransport =
  | "native_local"
  | "hosted_push"
  | "foreground_only"
  | "unavailable";

const timingKeys = {
  fajr: "Fajr",
  dhuhr: "Dhuhr",
  asr: "Asr",
  maghrib: "Maghrib",
  isha: "Isha",
} as const;

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
// Conservative bounded scheduling policy; refresh canonical inputs before extending.
export const PRAYER_REMINDER_MAX_OFFSET_MINUTES = 120;
export const PRAYER_REMINDER_MAX_AGE_MS = DAY;
export const PRAYER_REMINDER_HORIZON_DAYS = 7;

export type PrayerReminderPreferences = {
  enabled: boolean;
  prayers: Record<PrayerReminderKey, { enabled: boolean; offsetMinutes: number }>;
};

export type PrayerReminderPlanInput = {
  nowMs: number;
  actorId: string | null;
  installationId: string;
  timezone: string | null;
  preferences: PrayerReminderPreferences;
  transport: PrayerReminderTransport;
  // Only results fetched for the CURRENT selected location/authority belong here.
  // Callers must discard an old location query when the location changes.
  days: readonly CanonicalPrayerResult[];
  // Private durable delivery ledger, scoped to this installation/account.
  deliveredKeys: readonly string[];
};

// Private scheduling receipt, NOT a notification body or analytics event.
// Adapters must use an opaque transport ID, never expose these keys or coordinates.
export type PrayerReminderItem = {
  key: string;
  actorId: string;
  installationId: string;
  prayer: PrayerReminderKey;
  prayerDate: string;
  timezone: string;
  fireAtMs: number;
  prayerAtMs: number;
  estimated: boolean;
  transport: Exclude<PrayerReminderTransport, "unavailable">;
};

export type PrayerReminderPlan = {
  status: "ready" | "partial" | "invalid" | "disabled" | "unavailable";
  items: PrayerReminderItem[];
  rejectedDates: string[];
};

export function resolveReminderTransport(input: {
  platform: "native" | "web";
  permission: "granted" | "denied" | "prompt" | "unsupported";
  nativeScheduling: boolean;
  hostedConfirmed: boolean;
  foregroundSupported: boolean;
}): PrayerReminderTransport {
  if (input.permission !== "granted") return "unavailable";
  if (input.platform === "native") {
    return input.nativeScheduling ? "native_local" : "unavailable";
  }
  if (input.hostedConfirmed) return "hosted_push";
  return input.foregroundSupported ? "foreground_only" : "unavailable";
}

function validScope(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(value);
}

function canonicalZone(value: unknown): string | null {
  if (typeof value !== "string" || !value || value.length > 128) return null;
  try {
    return new Intl.DateTimeFormat("en", { timeZone: value }).resolvedOptions().timeZone;
  } catch {
    return null;
  }
}

function dateMs(value: unknown): number | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const ms = Date.parse(value + "T00:00:00Z");
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === value ? ms : null;
}

function localWallAsUtc(formatter: Intl.DateTimeFormat, ms: number): number {
  const parts = formatter.formatToParts(ms);
  const part = (key: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((p) => p.type === key)?.value);
  return Date.UTC(
    part("year"),
    part("month") - 1,
    part("day"),
    part("hour"),
    part("minute"),
    part("second"),
  );
}

// Never use a UTC/device-zone fallback for an ambiguous or nonexistent venue wall time.
// Probe both sides of DST transitions and require exactly one round-tripping candidate.
function wallTime(
  date: number,
  value: string,
  formatter: Intl.DateTimeFormat,
  offsets: ReadonlySet<number>,
): number | null {
  if (!/^(?:[01]?\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(value)) return null;
  const [hour, minute, second = 0] = value.split(":").map(Number);
  const target = date + (hour * 60 + minute) * MINUTE + second * 1000;
  const candidates = new Set<number>();
  for (const offset of offsets) {
    const candidate = target - offset;
    if (localWallAsUtc(formatter, candidate) === target) candidates.add(candidate);
  }
  return candidates.size === 1 ? ([...candidates][0] ?? null) : null;
}

function validPreferences(prefs: PrayerReminderPreferences): boolean {
  return (
    typeof prefs?.enabled === "boolean" &&
    PRAYER_REMINDER_KEYS.every((key) => {
      const value = prefs.prayers?.[key];
      return (
        typeof value?.enabled === "boolean" &&
        Number.isInteger(value.offsetMinutes) &&
        Math.abs(value.offsetMinutes) <= PRAYER_REMINDER_MAX_OFFSET_MINUTES
      );
    })
  );
}

export function planPrayerReminders(input: PrayerReminderPlanInput): PrayerReminderPlan {
  const empty = (status: PrayerReminderPlan["status"]): PrayerReminderPlan => ({
    status,
    items: [],
    rejectedDates: [],
  });
  const { actorId, installationId, nowMs, preferences, transport } = input;
  if (actorId === null || preferences?.enabled === false) return empty("disabled");
  if (
    !validScope(actorId) ||
    !validScope(installationId) ||
    !Number.isFinite(nowMs) ||
    !Number.isFinite(new Date(nowMs).getTime()) ||
    !validPreferences(preferences)
  )
    return empty("invalid");
  if (transport === "unavailable") return empty("unavailable");
  const zone = canonicalZone(input.timezone);
  if (!zone) return empty("invalid");
  if (!Array.isArray(input.days) || input.days.length > PRAYER_REMINDER_HORIZON_DAYS + 1)
    return empty("invalid");

  const days: readonly CanonicalPrayerResult[] = input.days;
  if (days.some((day) => !day || typeof day.date !== "string")) return empty("invalid");
  if (!Array.isArray(input.deliveredKeys)) return empty("invalid");
  const today = dateMs(localDateInTz(new Date(nowMs), zone));
  if (today === null) return empty("invalid");
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: zone,
    calendar: "gregory",
    numberingSystem: "latn",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const delivered = new Set(input.deliveredKeys);
  const duplicateDates = new Set<string>();
  const seen = new Set<string>();
  for (const day of days) {
    if (seen.has(day.date)) duplicateDates.add(day.date);
    seen.add(day.date);
  }
  const rejectedDates = new Set<string>();
  const items: PrayerReminderItem[] = [];
  let acceptedCurrentDay = false;

  for (const day of days) {
    const date = dateMs(day.date);
    if (
      date === null ||
      date < today - DAY ||
      date >= today + PRAYER_REMINDER_HORIZON_DAYS * DAY ||
      duplicateDates.has(day.date) ||
      canonicalZone(day.timezone) !== zone ||
      !Number.isFinite(day.fetchedAt) ||
      day.fetchedAt < nowMs - PRAYER_REMINDER_MAX_AGE_MS ||
      day.fetchedAt > nowMs + MINUTE ||
      (day.authority?.kind !== "official" && day.authority?.kind !== "calculated") ||
      !Array.isArray(day.prayers) ||
      day.prayers.length !== PRAYER_REMINDER_KEYS.length
    ) {
      rejectedDates.add(day.date);
      continue;
    }
    const offsets = new Set<number>();
    for (let hours = -36; hours <= 36; hours += 6) {
      const probe = date + hours * 60 * MINUTE;
      offsets.add(localWallAsUtc(formatter, probe) - probe);
    }
    const dayItems: PrayerReminderItem[] = [];
    let valid = true;
    let previousPrayerAtMs = -Infinity;
    for (const prayer of PRAYER_REMINDER_KEYS) {
      const rows = day.prayers.filter((row) => row?.key === prayer);
      const canonicalTime = day.timings?.[timingKeys[prayer]];
      if (
        typeof canonicalTime !== "string" ||
        rows.length !== 1 ||
        rows[0].time !== canonicalTime
      ) {
        valid = false;
        break;
      }
      const prayerAtMs = wallTime(date, canonicalTime, formatter, offsets);
      // A post-midnight Isha needs explicit source day-offset evidence. Do not
      // guess a rollover from a non-monotonic list of wall-clock times.
      if (prayerAtMs === null || prayerAtMs <= previousPrayerAtMs) {
        valid = false;
        break;
      }
      previousPrayerAtMs = prayerAtMs;
      const pref = preferences.prayers[prayer];
      const fireAtMs = prayerAtMs + pref.offsetMinutes * MINUTE;
      const key = JSON.stringify(["prayer-reminder-v1", actorId, installationId, day.date, prayer]);
      if (!pref.enabled || fireAtMs <= nowMs || delivered.has(key)) continue;
      dayItems.push({
        key,
        actorId,
        installationId,
        prayer,
        prayerDate: day.date,
        timezone: zone,
        fireAtMs,
        prayerAtMs,
        estimated: day.estimated === true || day.authority.kind === "calculated",
        transport,
      });
    }
    // Do not silently schedule a partial or conflicting day as a complete authority result.
    if (!valid) {
      rejectedDates.add(day.date);
      continue;
    }
    if (date === today) acceptedCurrentDay = true;
    items.push(...dayItems);
  }
  items.sort((a, b) => a.fireAtMs - b.fireAtMs || a.key.localeCompare(b.key));
  return {
    status: rejectedDates.size || !acceptedCurrentDay ? "partial" : "ready",
    items,
    rejectedDates: [...rejectedDates].sort(),
  };
}

function sameSchedule(a: PrayerReminderItem, b: PrayerReminderItem): boolean {
  return (
    a.key === b.key &&
    a.actorId === b.actorId &&
    a.installationId === b.installationId &&
    a.prayer === b.prayer &&
    a.prayerDate === b.prayerDate &&
    a.timezone === b.timezone &&
    a.fireAtMs === b.fireAtMs &&
    a.prayerAtMs === b.prayerAtMs &&
    a.estimated === b.estimated &&
    a.transport === b.transport
  );
}

/**
 * Reconcile only owned prayer-reminder receipts from this installation.
 * The coordinator must await confirmed cancellation before any replacement,
 * and retain uncertain receipts rather than enabling two transports.
 */
export function reconcilePrayerReminders(
  installationId: string,
  pending: readonly PrayerReminderItem[],
  desired: readonly PrayerReminderItem[],
): { cancel: PrayerReminderItem[]; schedule: PrayerReminderItem[] } {
  if (!validScope(installationId)) return { cancel: [], schedule: [] };
  const old = pending.filter((item) => item.installationId === installationId);
  const next = desired.filter((item) => item.installationId === installationId);
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const item of old) {
    if (seen.has(item.key)) duplicates.add(item.key);
    seen.add(item.key);
  }
  return {
    cancel: old.filter(
      (item) =>
        duplicates.has(item.key) || !next.some((candidate) => sameSchedule(item, candidate)),
    ),
    schedule: next.filter(
      (item) => duplicates.has(item.key) || !old.some((candidate) => sameSchedule(item, candidate)),
    ),
  };
}
