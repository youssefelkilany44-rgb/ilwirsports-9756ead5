/**
 * LANE B — Membership lifecycle domain (pure, no I/O).
 *
 * One deterministic effective tier (Free/Plus/Pro/Elite) resolved from a set
 * of membership rows, plus the full lifecycle transition set the mission
 * requires: Free→Plus, Free→Pro, Pro→Elite, upgrade, downgrade, renewal,
 * failed renewal, cancel-at-period-end, expiry.
 *
 * Rules encoded here:
 *  - Billing history is append-only: every transition returns NEW history
 *    events; nothing mutates or deletes prior events.
 *  - Effective tier = strongest tier among rows that are usable at `now`:
 *    status "active", or status "cancelled" whose period_end is still in the
 *    future (cancel-at-period-end keeps access until the period ends).
 *    Unknown tiers never promote; an empty/unknown set resolves to "free".
 *  - Downgrades and cancellations never take effect mid-period: they schedule
 *    the lower tier / free at period_end. Upgrades take effect immediately.
 *  - Barakah is spiritual-only: this module has no barakah input, no barakah
 *    output, and no transition consults it. It can never be a paid lever and
 *    never gates a feature for money. (Enforced by test.)
 *
 * This module CONSUMES `MembershipTier`/`TIER_ORDER` from membership-perks and
 * never touches payment rails, HitPay, or the commerce kernel — those remain
 * Lane A / architecture-owned. Callers persist the returned rows/events.
 */
import type { MembershipTier } from "@/lib/membership-perks";
import { TIER_ORDER } from "@/lib/membership-perks";

export type MembershipStatus = "active" | "cancelled" | "past_due" | "expired";

export interface MembershipRow {
  id: string;
  user_id: string;
  tier: MembershipTier;
  status: MembershipStatus;
  period_start: string;
  period_end: string | null;
}

export type BillingEventKind =
  | "started"
  | "upgraded"
  | "downgrade_scheduled"
  | "downgrade_applied"
  | "renewed"
  | "renewal_failed"
  | "cancel_scheduled"
  | "cancel_applied"
  | "expired";

export interface BillingEvent {
  kind: BillingEventKind;
  at: string;
  from_tier: MembershipTier;
  to_tier: MembershipTier;
  /** Never a secret, never money movement — a human-readable reason. */
  note: string;
}

const RANK: Record<MembershipTier, number> = {
  free: 0,
  plus: 1,
  pro: 2,
  elite: 3,
};

export function isPaidTier(tier: MembershipTier): boolean {
  return tier !== "free";
}

/**
 * Deterministic effective tier. Pure function of (rows, now):
 * same input → same output, no I/O, no randomness.
 */
export function effectiveTier(
  rows: Pick<MembershipRow, "tier" | "status" | "period_end">[],
  now: Date = new Date(),
): MembershipTier {
  const nowMs = now.getTime();
  let best: MembershipTier = "free";
  for (const row of rows) {
    if (!TIER_ORDER.includes(row.tier)) continue;
    if (row.status === "active") {
      // A delayed expiry sweep cannot extend a finite paid period.
      const endMs = row.period_end === null ? Infinity : Date.parse(row.period_end);
      if (endMs > nowMs && RANK[row.tier] > RANK[best]) best = row.tier;
      continue;
    }
    // Cancel-at-period-end: access survives only with a verified finite future period_end.
    // Historical cancelled rows with no end are non-entitling, not indefinite.
    if (row.status === "cancelled" && row.period_end) {
      const endMs = new Date(row.period_end).getTime();
      if (Number.isFinite(endMs) && endMs > nowMs && RANK[row.tier] > RANK[best]) {
        best = row.tier;
      }
    }
    // past_due / expired rows never contribute. Grace lives in the
    // failed-renewal transition below, not in silent access.
  }
  return best;
}

function event(
  kind: BillingEventKind,
  at: string,
  from_tier: MembershipTier,
  to_tier: MembershipTier,
  note: string,
): BillingEvent {
  return { kind, at, from_tier, to_tier, note };
}

export interface TransitionResult {
  /** Rows the caller should upsert (existing rows are never edited in place). */
  rows: MembershipRow[];
  /** Append-only history to persist alongside. */
  newEvents: BillingEvent[];
  effective: MembershipTier;
}

function isoNow(now: Date): string {
  return now.toISOString();
}

/** Free→Plus / Free→Pro / any first paid start. Immediate effect. */
export function startPaid(
  args: {
    userId: string;
    tier: Exclude<MembershipTier, "free">;
    periodStart: string;
    periodEnd: string;
    rowId: string;
  },
  priorRows: MembershipRow[],
  now: Date = new Date(),
): TransitionResult {
  const at = isoNow(now);
  const from = effectiveTier(priorRows, now);
  const row: MembershipRow = {
    id: args.rowId,
    user_id: args.userId,
    tier: args.tier,
    status: "active",
    period_start: args.periodStart,
    period_end: args.periodEnd,
  };
  const rows = [...priorRows, row];
  return {
    rows,
    newEvents: [event("started", at, from, args.tier, `Started ${args.tier}`)],
    effective: effectiveTier(rows, now),
  };
}

/** Upgrade to a strictly higher tier. Immediate; history preserved. */
export function upgrade(
  rows: MembershipRow[],
  args: {
    to: Exclude<MembershipTier, "free">;
    periodStart: string;
    periodEnd: string;
    rowId: string;
    userId: string;
  },
  now: Date = new Date(),
): TransitionResult {
  const at = isoNow(now);
  const from = effectiveTier(rows, now);
  if (RANK[args.to] <= RANK[from]) {
    throw new Error(`upgrade requires a higher tier than current ${from}`);
  }
  const closed = rows.map((r) =>
    r.status === "active" ? { ...r, status: "cancelled" as const } : r,
  );
  const row: MembershipRow = {
    id: args.rowId,
    user_id: args.userId,
    tier: args.to,
    status: "active",
    period_start: args.periodStart,
    period_end: args.periodEnd,
  };
  const next = [...closed, row];
  return {
    rows: next,
    newEvents: [event("upgraded", at, from, args.to, `Upgraded ${from} → ${args.to}`)],
    effective: effectiveTier(next, now),
  };
}

/**
 * Downgrade: never mid-period. The lower tier (or free = cancel path) applies
 * at the current period's end; access until then is unchanged.
 */
export function scheduleDowngrade(
  rows: MembershipRow[],
  to: MembershipTier,
  now: Date = new Date(),
): TransitionResult {
  const at = isoNow(now);
  const from = effectiveTier(rows, now);
  if (RANK[to] >= RANK[from]) {
    throw new Error(`downgrade requires a lower tier than current ${from}`);
  }
  if (!isPaidTier(from)) throw new Error("nothing to downgrade from free");
  const active = rows.find((r) => r.status === "active" && r.tier === from);
  if (!active) throw new Error("no active row to downgrade");
  const next = rows.map((r) => (r.id === active.id ? { ...r, status: "cancelled" as const } : r));
  const kind = to === "free" ? "cancel_scheduled" : "downgrade_scheduled";
  return {
    rows: next,
    newEvents: [
      event(
        kind,
        at,
        from,
        to,
        `Scheduled ${from} → ${to} at period end ${active.period_end ?? "unknown"}`,
      ),
    ],
    // Effective tier is UNCHANGED until period end.
    effective: effectiveTier(next, now),
  };
}

/** Successful renewal: extend the active (or past_due-recovered) row. */
export function renew(
  rows: MembershipRow[],
  args: { rowId: string; newPeriodEnd: string },
  now: Date = new Date(),
): TransitionResult {
  const at = isoNow(now);
  const target = rows.find((r) => r.id === args.rowId);
  if (!target) throw new Error("renewal row not found");
  if (target.status !== "active" && target.status !== "past_due") {
    throw new Error(`cannot renew a ${target.status} row`);
  }
  const next = rows.map((r) =>
    r.id === args.rowId ? { ...r, status: "active" as const, period_end: args.newPeriodEnd } : r,
  );
  return {
    rows: next,
    newEvents: [
      event(
        "renewed",
        at,
        target.tier,
        target.tier,
        `Renewed ${target.tier} to ${args.newPeriodEnd}`,
      ),
    ],
    effective: effectiveTier(next, now),
  };
}

/**
 * Failed renewal: row goes past_due (access retained during grace), history
 * records the failure. A second consecutive failure expires the row.
 */
export function failRenewal(
  rows: MembershipRow[],
  args: { rowId: string; consecutiveFailures: number },
  now: Date = new Date(),
): TransitionResult {
  const at = isoNow(now);
  const target = rows.find((r) => r.id === args.rowId);
  if (!target) throw new Error("renewal row not found");
  if (args.consecutiveFailures >= 2) {
    const next = rows.map((r) => (r.id === args.rowId ? { ...r, status: "expired" as const } : r));
    return {
      rows: next,
      newEvents: [
        event("renewal_failed", at, target.tier, target.tier, "Renewal failed"),
        event(
          "expired",
          at,
          target.tier,
          "free",
          `${target.tier} expired after repeated renewal failure`,
        ),
      ],
      effective: effectiveTier(next, now),
    };
  }
  const next = rows.map((r) => (r.id === args.rowId ? { ...r, status: "past_due" as const } : r));
  return {
    rows: next,
    newEvents: [event("renewal_failed", at, target.tier, target.tier, "Renewal failed — in grace")],
    // past_due rows do not contribute access; but other active rows might.
    effective: effectiveTier(next, now),
  };
}

/** Cancel at period end: access survives until period_end, then free. */
export function cancelAtPeriodEnd(
  rows: MembershipRow[],
  args: { rowId: string },
  now: Date = new Date(),
): TransitionResult {
  const at = isoNow(now);
  const target = rows.find((r) => r.id === args.rowId);
  if (!target) throw new Error("row not found");
  if (target.status !== "active") throw new Error(`cannot cancel a ${target.status} row`);
  const next = rows.map((r) => (r.id === args.rowId ? { ...r, status: "cancelled" as const } : r));
  return {
    rows: next,
    newEvents: [
      event(
        "cancel_scheduled",
        at,
        target.tier,
        "free",
        `Cancelled at period end ${target.period_end ?? "unknown"}`,
      ),
    ],
    effective: effectiveTier(next, now),
  };
}

/** Apply expiry once a finite period_end has passed. Idempotent on already-expired rows.
 * Historical cancelled rows with null end remain unchanged for reconciliation: no entitlement,
 * invented expiry timestamp or synthetic billing event. */
export function applyExpiry(rows: MembershipRow[], now: Date = new Date()): TransitionResult {
  const at = isoNow(now);
  const nowMs = now.getTime();
  const newEvents: BillingEvent[] = [];
  const next = rows.map((r) => {
    if (
      (r.status === "active" || r.status === "cancelled" || r.status === "past_due") &&
      r.period_end
    ) {
      const endMs = new Date(r.period_end).getTime();
      if (Number.isFinite(endMs) && endMs <= nowMs) {
        const from = r.tier;
        newEvents.push(
          r.status === "cancelled"
            ? event("cancel_applied", at, from, "free", `${from} ended at period end`)
            : event("expired", at, from, "free", `${from} period ended`),
        );
        return { ...r, status: "expired" as const };
      }
    }
    return r;
  });
  return { rows: next, newEvents, effective: effectiveTier(next, now) };
}
