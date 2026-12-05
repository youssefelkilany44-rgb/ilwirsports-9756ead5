import { hasPerk, type MembershipTier } from "@/lib/membership-perks";

export type StreakMsg = { key: string; vars?: Record<string, string | number> };

export type StreakStatus = "active_today" | "at_risk" | "broken" | "inactive";

export type StreakMechanicInput = {
  current_days: number;
  longest_days: number;
  freezes_available?: number;
  last_active_date?: string | null;
  tier?: MembershipTier;
  timezone?: string;
  now?: Date;
};

export type StreakMechanicResult = {
  current_days: number;
  longest_days: number;
  freezes_available: number;
  freeze_cap: number;
  last_active_date: string | null;
  hours_remaining: number;
  minutes_remaining: number;
  expires_at: string | null;
  streak_status: StreakStatus;
  what_breaks_it: string;
  what_protects_it: string;
  /** i18n keys for the two sentences above (English strings stay as the fallback). */
  what_breaks_msg?: StreakMsg;
  what_protects_msg?: StreakMsg;
  has_freeze_protection: boolean;
  tier: MembershipTier;
  is_active_today: boolean;
};

export const DEFAULT_APP_TIMEZONE = "Asia/Kuala_Lumpur";

export function todayInTz(tz: string = DEFAULT_APP_TIMEZONE, now: Date = new Date()): string {
  try {
    const fmt = new Intl.DateTimeFormat("en-CA", {
      timeZone: tz || DEFAULT_APP_TIMEZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    return fmt.format(now);
  } catch {
    return new Date(now.toISOString().slice(0, 10)).toISOString().slice(0, 10);
  }
}

export function addDays(yyyyMmDd: string, delta: number): string {
  const [y, m, d] = yyyyMmDd.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  t.setUTCDate(t.getUTCDate() + delta);
  return t.toISOString().slice(0, 10);
}

export function daysBetween(a: string, b: string): number {
  const [ay, am, ad] = a.split("-").map(Number);
  const [by, bm, bd] = b.split("-").map(Number);
  const ta = Date.UTC(ay, am - 1, ad);
  const tb = Date.UTC(by, bm - 1, bd);
  return Math.round((ta - tb) / 86_400_000);
}

export function endOfDayInTz(tz: string = DEFAULT_APP_TIMEZONE, yyyyMmDd: string): Date {
  const [y, m, d] = yyyyMmDd.split("-").map(Number);
  const guess = new Date(Date.UTC(y, m - 1, d, 23, 59, 59, 999));
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz || DEFAULT_APP_TIMEZONE,
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
    hour12: false,
  }).formatToParts(guess);
  const map: Record<string, number> = {};
  for (const p of parts) {
    if (p.type !== "literal") map[p.type] = Number(p.value);
  }
  const targetLocalMs = Date.UTC(y, m - 1, d, 23, 59, 59, 999);
  const actualLocalMs = Date.UTC(
    map.year,
    map.month - 1,
    map.day,
    (map.hour ?? 0) % 24,
    map.minute ?? 0,
    map.second ?? 0,
    999,
  );
  const diffMs = targetLocalMs - actualLocalMs;
  return new Date(guess.getTime() + diffMs);
}

export function calculateStreakMechanic(input: StreakMechanicInput): StreakMechanicResult {
  const now = input.now ?? new Date();
  const tz = input.timezone || DEFAULT_APP_TIMEZONE;
  const tier = input.tier ?? "free";
  const cap = hasPerk(tier, "streak.freezes2") ? 2 : 1;
  const freezesAvailable = Math.min(input.freezes_available ?? cap, cap);

  const currentDays = Math.max(0, input.current_days ?? 0);
  const longestDays = Math.max(currentDays, input.longest_days ?? 0);
  const lastActiveDate = input.last_active_date ?? null;

  const today = todayInTz(tz, now);
  const yesterday = addDays(today, -1);

  // Inactive / unignited — compute real remaining time in today's local day
  // so users never see a broken-looking "0h 0m left" badge.
  if (currentDays === 0 || !lastActiveDate) {
    const todayDeadline = endOfDayInTz(tz, today);
    const diffMs = Math.max(0, todayDeadline.getTime() - now.getTime());
    const hoursRemaining = Math.floor(diffMs / (1000 * 60 * 60));
    const minutesRemaining = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
    return {
      current_days: 0,
      longest_days: longestDays,
      freezes_available: freezesAvailable,
      freeze_cap: cap,
      last_active_date: lastActiveDate,
      hours_remaining: hoursRemaining,
      minutes_remaining: minutesRemaining,
      expires_at: todayDeadline.toISOString(),
      streak_status: "inactive",
      what_breaks_msg: { key: "sk.b.inactive" },
      what_protects_msg:
        freezesAvailable > 0
          ? { key: "sk.p.inactiveHas", vars: { a: freezesAvailable, c: cap } }
          : { key: "sk.p.inactiveNone" },
      what_breaks_it: "Attend or host a session today before midnight to ignite Day 1 of your streak.",
      what_protects_it:
        freezesAvailable > 0
          ? `${freezesAvailable} of ${cap} streak freeze${freezesAvailable > 1 ? "s" : ""} ready. Plus & Pro passes include 2 freezes per month.`
          : "Upgrade to Plus or Pro for 2 automatic streak freezes to protect your run.",
      has_freeze_protection: freezesAvailable > 0,
      tier,
      is_active_today: false,
    };
  }

  // Active today: streak is safe for today!
  if (lastActiveDate === today) {
    const deadline = endOfDayInTz(tz, addDays(today, 1));
    const diffMs = Math.max(0, deadline.getTime() - now.getTime());
    const hoursRemaining = Math.floor(diffMs / (1000 * 60 * 60));
    const minutesRemaining = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));

    return {
      current_days: currentDays,
      longest_days: longestDays,
      freezes_available: freezesAvailable,
      freeze_cap: cap,
      last_active_date: lastActiveDate,
      hours_remaining: hoursRemaining,
      minutes_remaining: minutesRemaining,
      expires_at: deadline.toISOString(),
      streak_status: "active_today",
      what_breaks_msg: { key: "sk.b.active" },
      what_protects_msg:
        freezesAvailable > 0
          ? { key: "sk.p.activeHas", vars: { a: freezesAvailable, c: cap } }
          : { key: "sk.p.activeNone" },
      what_breaks_it:
        "Streak is secured for today! You must attend or host another session before tomorrow midnight to continue your run.",
      what_protects_it:
        freezesAvailable > 0
          ? `Protected: ${freezesAvailable} of ${cap} streak freeze${freezesAvailable > 1 ? "s" : ""} available (${tier === "pro" || tier === "plus" ? "Pro perk" : "Free baseline"}). Auto-consumed if you miss a day.`
          : "No streak freezes remaining. Pro members carry up to 2 streak freezes to protect against missed days.",
      has_freeze_protection: freezesAvailable > 0,
      tier,
      is_active_today: true,
    };
  }

  // Active yesterday: streak is AT RISK today!
  if (lastActiveDate === yesterday) {
    const deadline = endOfDayInTz(tz, today);
    const diffMs = Math.max(0, deadline.getTime() - now.getTime());
    const hoursRemaining = Math.floor(diffMs / (1000 * 60 * 60));
    const minutesRemaining = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));

    const hasProtection = freezesAvailable > 0;
    return {
      current_days: currentDays,
      longest_days: longestDays,
      freezes_available: freezesAvailable,
      freeze_cap: cap,
      last_active_date: lastActiveDate,
      hours_remaining: hoursRemaining,
      minutes_remaining: minutesRemaining,
      expires_at: deadline.toISOString(),
      streak_status: "at_risk",
      what_breaks_msg: hasProtection
        ? { key: "sk.b.riskFreeze", vars: { n: freezesAvailable } }
        : { key: "sk.b.riskCritical", vars: { d: currentDays, h: hoursRemaining, m: minutesRemaining } },
      what_protects_msg: hasProtection
        ? { key: "sk.p.riskHas", vars: { d: currentDays } }
        : { key: "sk.p.riskNone" },
      what_breaks_it: hasProtection
        ? `Streak at risk today! Log a session before midnight, or 1 of your ${freezesAvailable} freeze${freezesAvailable > 1 ? "s" : ""} will automatically apply.`
        : `CRITICAL: Your ${currentDays}-day streak breaks in ${hoursRemaining}h ${minutesRemaining}m at midnight unless you attend or host a session today!`,
      what_protects_it: hasProtection
        ? `Shield active: 1 freeze will deploy automatically at midnight to preserve your ${currentDays}-day run.`
        : "No freeze protection remaining. Missing today resets your streak to 0. Pro carries 2 streak freezes.",
      has_freeze_protection: hasProtection,
      tier,
      is_active_today: false,
    };
  }

  // Last active > 1 day ago: check if within freeze/grace window
  const gap = daysBetween(today, lastActiveDate);
  if (gap === 2 && freezesAvailable > 0) {
    const deadline = endOfDayInTz(tz, today);
    const diffMs = Math.max(0, deadline.getTime() - now.getTime());
    const hoursRemaining = Math.floor(diffMs / (1000 * 60 * 60));
    const minutesRemaining = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));

    return {
      current_days: currentDays,
      longest_days: longestDays,
      freezes_available: freezesAvailable,
      freeze_cap: cap,
      last_active_date: lastActiveDate,
      hours_remaining: hoursRemaining,
      minutes_remaining: minutesRemaining,
      expires_at: deadline.toISOString(),
      streak_status: "at_risk",
      what_breaks_msg: { key: "sk.b.grace" },
      what_protects_msg: { key: "sk.p.grace", vars: { a: freezesAvailable } },
      what_breaks_it: `48h freeze grace expiring! Attend or host a session today before midnight to resume.`,
      what_protects_it: `Protected by streak freeze buffer (${freezesAvailable} remaining).`,
      has_freeze_protection: true,
      tier,
      is_active_today: false,
    };
  }

  // Broken — compute real remaining time in today's local day so users see
  // how long they have today to ignite a fresh Day 1 (never 0h 0m).
  const brokenDeadline = endOfDayInTz(tz, today);
  const brokenDiffMs = Math.max(0, brokenDeadline.getTime() - now.getTime());
  const brokenHours = Math.floor(brokenDiffMs / (1000 * 60 * 60));
  const brokenMinutes = Math.floor((brokenDiffMs % (1000 * 60 * 60)) / (1000 * 60));
  return {
    current_days: 0,
    longest_days: longestDays,
    freezes_available: freezesAvailable,
    freeze_cap: cap,
    last_active_date: lastActiveDate,
    hours_remaining: brokenHours,
    minutes_remaining: brokenMinutes,
    expires_at: brokenDeadline.toISOString(),
    streak_status: "broken",
    what_breaks_msg: { key: "sk.b.broken" },
    what_protects_msg:
      freezesAvailable > 0
        ? { key: "sk.p.brokenHas", vars: { a: freezesAvailable } }
        : { key: "sk.p.brokenNone" },
    what_breaks_it: "Streak broke due to inactivity. Attend or host a session today to ignite a new streak!",
    what_protects_it:
      freezesAvailable > 0
        ? `${freezesAvailable} streak freeze${freezesAvailable > 1 ? "s" : ""} ready for your next run.`
        : "Pro membership carries 2 streak freezes each month to safeguard streaks.",
    has_freeze_protection: freezesAvailable > 0,
    tier,
    is_active_today: false,
  };
}

type StreakT = (key: string, vars?: Record<string, string | number>) => string;

/** Localized sentence for a streak message; falls back to the English string. */
export function streakSentence(msg: StreakMsg | undefined, fallback: string, t: StreakT): string {
  if (!msg) return fallback;
  const out = t(msg.key, msg.vars);
  return !out || out === msg.key || out.startsWith("\u27E6") ? fallback : out;
}
