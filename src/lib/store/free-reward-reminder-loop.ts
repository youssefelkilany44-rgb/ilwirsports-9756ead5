/**
 * R154 — Free-Product 10% Reward 14-Day Looping Marketing Reminder.
 *
 * Owner specification (2026-11-30):
 *   - 10% discount on eligible paid products after claiming a free product
 *   - Keeps the EXACT SAME account-bound code per user (never mints duplicate codes)
 *   - Every 14 days while unused, sends a respectful marketing nudge
 *     ("You still have a chance — your 10% code {CODE} is ready") and loops cleanly
 *     until redeemed or the user opts out.
 */

export const FREE_REWARD_DEFAULT_PERCENT = 10;
export const FREE_REWARD_MARKETING_CYCLE_DAYS = 14;
const MS_PER_DAY = 86_400_000;

export interface FreeRewardLoopGrant {
  grantId: string;
  userId: string;
  code: string;
  discountPercent: number;
  status: "available" | "reserved" | "redeemed" | "expired" | "revoked";
  issuedAt: string;
  lastReminderSentAt?: string | null;
  reminderCycleCount?: number;
  marketingOptOut?: boolean;
}

export interface FreeRewardLoopDecision {
  shouldSend: boolean;
  sameCodePreserved: true;
  code: string;
  discountPercent: number;
  nextCycleNumber: number;
  nextReminderAt: string | null;
  subject: string | null;
  message: string | null;
  skipReason?: "already_redeemed" | "not_available" | "opted_out" | "within_14d_cycle";
}

export function evaluateFreeReward14dLoop(
  grant: FreeRewardLoopGrant,
  now: Date = new Date(),
  cycleDays: number = FREE_REWARD_MARKETING_CYCLE_DAYS,
): FreeRewardLoopDecision {
  const currentCycles = Math.max(0, Math.trunc(grant.reminderCycleCount ?? 0));
  const pct = grant.discountPercent || FREE_REWARD_DEFAULT_PERCENT;

  if (grant.status === "redeemed") {
    return {
      shouldSend: false,
      sameCodePreserved: true,
      code: grant.code,
      discountPercent: pct,
      nextCycleNumber: currentCycles,
      nextReminderAt: null,
      subject: null,
      message: null,
      skipReason: "already_redeemed",
    };
  }

  if (grant.status !== "available") {
    return {
      shouldSend: false,
      sameCodePreserved: true,
      code: grant.code,
      discountPercent: pct,
      nextCycleNumber: currentCycles,
      nextReminderAt: null,
      subject: null,
      message: null,
      skipReason: "not_available",
    };
  }

  if (grant.marketingOptOut) {
    return {
      shouldSend: false,
      sameCodePreserved: true,
      code: grant.code,
      discountPercent: pct,
      nextCycleNumber: currentCycles,
      nextReminderAt: null,
      subject: null,
      message: null,
      skipReason: "opted_out",
    };
  }

  const anchorMs = Date.parse(grant.lastReminderSentAt || grant.issuedAt);
  const dueAtMs = anchorMs + cycleDays * MS_PER_DAY;
  if (!Number.isFinite(anchorMs) || now.getTime() < dueAtMs) {
    return {
      shouldSend: false,
      sameCodePreserved: true,
      code: grant.code,
      discountPercent: pct,
      nextCycleNumber: currentCycles,
      nextReminderAt: Number.isFinite(dueAtMs) ? new Date(dueAtMs).toISOString() : null,
      subject: null,
      message: null,
      skipReason: "within_14d_cycle",
    };
  }

  const nextCycleNumber = currentCycles + 1;
  const nextReminderAt = new Date(now.getTime() + cycleDays * MS_PER_DAY).toISOString();
  return {
    shouldSend: true,
    sameCodePreserved: true,
    code: grant.code,
    discountPercent: pct,
    nextCycleNumber,
    nextReminderAt,
    subject: `You still have a chance — ${pct}% off with your personal ILWIR code ${grant.code}`,
    message: `Your personal ${pct}% ILWIR Store reward code ${grant.code} is still waiting for you. Use it on any eligible kit or boost whenever you are ready — we have extended your reminder window for another ${cycleDays} days.`,
  };
}
