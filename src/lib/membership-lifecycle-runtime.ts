/**
 * WORKER B (Wave 2 · W3 competition) — Membership lifecycle RUNTIME composer.
 *
 * Pure, no I/O. `membership-transitions.ts` shipped with ZERO runtime
 * consumers; this module is the first one. It maps REAL database rows onto the
 * pure transition set and shapes lifecycle-history writes onto REAL columns.
 *
 * Schema verified against current migrations (never invented):
 * - `memberships`: id, user_id, tier, status(active|past_due|cancelled|expired),
 *   period_start, period_end NULLABLE, provider, provider_ref NULLABLE,
 *   recurring_billing_id NULLABLE, cancel_at_period_end bool,
 *   UNIQUE(user_id, tier).
 *   Sources: 20260614203132 (base), 20260616175804 (+expired),
 *   20260614211042 (+cancel_at_period_end), 20260614223648 (+recurring_billing_id).
 * - `membership_billing_events`: provider, event_id, event_type, provider_ref
 *   NULLABLE, user_id NULLABLE, payload jsonb, processed_at;
 *   UNIQUE(provider, event_id). Source: 20260614205225.
 * - `cancel_membership_autorenew(tier)` flips active→cancelled + sets the flag
 *   (latest form, 20260616175913) — exactly what pure `cancelAtPeriodEnd` /
 *   `scheduleDowngrade(to free)` model, so previews below map 1:1.
 * - `get_active_membership_tier` counts active+cancelled with future period_end
 *   — exactly what pure `effectiveTier` models.
 * - `process_membership_grace()` flips past_due/cancelled past period_end to
 *   expired — the DB half of pure `applyExpiry`.
 *
 * Persistence discipline (UNIQUE(user_id, tier)): preview rows are NEVER
 * inserted directly. Paid starts/upgrades/renewals persist through the existing
 * `apply_membership_event` upsert (ON CONFLICT(user_id, tier)); cancels persist
 * through `cancel_membership_autorenew`; history persists through the DRAFT
 * `record_membership_lifecycle_event` RPC (supabase/drafts/… — owner applies,
 * callers treat a missing function as history-not-persisted, never as failure
 * of the money action itself).
 */
import {
  applyExpiry,
  cancelAtPeriodEnd,
  effectiveTier,
  failRenewal,
  renew,
  scheduleDowngrade,
  startPaid,
  upgrade,
  type BillingEvent,
  type BillingEventKind,
  type MembershipRow,
  type MembershipStatus,
  type TransitionResult,
} from "@/lib/membership-transitions";
import type { MembershipTier } from "@/lib/membership-perks";

/** The columns the runtime reads. All exist in current schema (see above). */
export interface DbMembershipRow {
  id: string;
  user_id: string;
  tier: MembershipTier;
  status: MembershipStatus;
  period_start: string;
  period_end: string | null;
  provider: "hitpay" | "manual";
  provider_ref: string | null;
  recurring_billing_id: string | null;
  cancel_at_period_end: boolean;
}

/** Drop DB-only columns to feed the pure module. */
export function toTransitionRows(rows: DbMembershipRow[]): MembershipRow[] {
  return rows.map((r) => ({
    id: r.id,
    user_id: r.user_id,
    tier: r.tier,
    status: r.status,
    period_start: r.period_start,
    period_end: r.period_end,
  }));
}

export type PreviewAction =
  | "start"
  | "upgrade"
  | "downgrade_schedule"
  | "cancel_schedule"
  | "none";

export interface ChangePreview {
  action: PreviewAction;
  /** Would-be result. Placeholder ids (`preview:…`); NEVER persisted as-is. */
  preview: TransitionResult | null;
  reason: string;
}

const RANK: Record<MembershipTier, number> = { free: 0, plus: 1, pro: 2, elite: 3 };

/**
 * What WOULD happen if this user moved to `want` now. Read-only preview that
 * consumes startPaid / upgrade / scheduleDowngrade — the persistence caller
 * (checkout, admin grant, cancel RPC) runs afterwards and is a separate step.
 */
export function previewMembershipChange(
  rows: DbMembershipRow[],
  want: MembershipTier,
  period: { start: string; end: string },
  now: Date = new Date(),
): ChangePreview {
  const current = effectiveTier(toTransitionRows(rows), now);
  if (want === current) {
    return { action: "none", preview: null, reason: `Already ${current}; no change to preview.` };
  }
  if (current === "free") {
    if (want === "free") {
      return { action: "none", preview: null, reason: "Already free." };
    }
    // Narrowed: current is free and want differs, so want is a paid tier.
    const paidWant = want as Exclude<MembershipTier, "free">;
    const preview = startPaid(
      {
        userId: rows[0]?.user_id ?? "preview-user",
        tier: paidWant,
        periodStart: period.start,
        periodEnd: period.end,
        rowId: `preview:start:${want}`,
      },
      toTransitionRows(rows),
      now,
    );
    return { action: "start", preview, reason: `Free → ${want} starts immediately.` };
  }
  if (RANK[want] > RANK[current]) {
    // Narrowed: strictly above the paid current tier, so want is paid.
    const paidWant = want as Exclude<MembershipTier, "free">;
    const preview = upgrade(
      toTransitionRows(rows),
      {
        to: paidWant,
        periodStart: period.start,
        periodEnd: period.end,
        rowId: `preview:upgrade:${want}`,
        userId: rows[0]?.user_id ?? "preview-user",
      },
      now,
    );
    return { action: "upgrade", preview, reason: `${current} → ${want} takes effect immediately.` };
  }
  // Downgrades and cancels never take effect mid-period (pure module rule,
  // DB rule via cancel_at_period_end + latest cancel RPC).
  const preview = scheduleDowngrade(toTransitionRows(rows), want, now);
  return {
    action: want === "free" ? "cancel_schedule" : "downgrade_schedule",
    preview,
    reason: `${current} → ${want} applies at period end; access until then is unchanged.`,
  };
}

export type RowPreviewAction = "renew" | "fail_once" | "fail_final" | "cancel_now";

export interface RowActionPreview {
  preview: TransitionResult;
}

/**
 * Per-row previews consuming renew / failRenewal / cancelAtPeriodEnd.
 * `consecutiveFailures` is the count the caller observed (webhook / provider
 * state) — >= 2 expires the row, exactly like the pure module.
 */
export function previewRowAction(
  rows: DbMembershipRow[],
  rowId: string,
  action: RowPreviewAction,
  args: { newPeriodEnd?: string; consecutiveFailures?: number } = {},
  now: Date = new Date(),
): RowActionPreview {
  const base = toTransitionRows(rows);
  switch (action) {
    case "renew": {
      if (!args.newPeriodEnd) throw new Error("renew preview needs newPeriodEnd");
      return { preview: renew(base, { rowId, newPeriodEnd: args.newPeriodEnd }, now) };
    }
    case "fail_once":
      return {
        preview: failRenewal(base, { rowId, consecutiveFailures: 1 }, now),
      };
    case "fail_final":
      return {
        preview: failRenewal(
          base,
          { rowId, consecutiveFailures: args.consecutiveFailures ?? 2 },
          now,
        ),
      };
    case "cancel_now":
      return { preview: cancelAtPeriodEnd(base, { rowId }, now) };
  }
}

export interface LifecycleView {
  effective: MembershipTier;
  /** past_due rows still inside their period (grace, no access). */
  inGrace: string[];
  /** Rows that keep access only until period_end. */
  cancelScheduled: string[];
  /** What applyExpiry WOULD do now (pure view — no writes). */
  wouldExpire: TransitionResult;
}

/** Read-only lifecycle snapshot. Consumes effectiveTier + applyExpiry. */
export function describeLifecycle(
  rows: DbMembershipRow[],
  now: Date = new Date(),
): LifecycleView {
  const base = toTransitionRows(rows);
  const nowMs = now.getTime();
  return {
    effective: effectiveTier(base, now),
    inGrace: rows.filter((r) => r.status === "past_due").map((r) => r.id),
    cancelScheduled: rows
      .filter(
        (r) =>
          (r.status === "cancelled" || r.cancel_at_period_end) &&
          r.period_end &&
          new Date(r.period_end).getTime() > nowMs,
      )
      .map((r) => r.id),
    wouldExpire: applyExpiry(base.map((r) => ({ ...r })), now),
  };
}

// ─── Lifecycle history write shape ───────────────────────────────────────────
// Must match BOTH the real table (20260614205225) and the draft RPC
// (supabase/drafts/20260909_membership_lifecycle_history.DRAFT.sql):
//   provider='manual', event_id namespaced 'lifecycle:%',
//   event_type='lifecycle:<kind>', user_id set, payload carries
//   from_tier/to_tier/note/membership_id (the table has NO membership_id or
//   tier columns — anything else invents persistence).

export const LIFECYCLE_EVENT_TYPE_PREFIX = "lifecycle:";

export function lifecycleEventType(kind: BillingEventKind): string {
  return `${LIFECYCLE_EVENT_TYPE_PREFIX}${kind}`;
}

export interface LifecycleHistoryWrite {
  provider: "manual";
  event_id: string;
  event_type: string;
  user_id: string;
  payload: {
    from_tier: MembershipTier;
    to_tier: MembershipTier;
    note: string;
    membership_id: string;
  };
}

/**
 * Shape one pure BillingEvent into the exact insert the draft RPC performs.
 * `atMs` is explicit — no clock reads in this pure module (callers pass the
 * current epoch milliseconds); pass a literal in tests for determinism.
 * NOTE: the draft RPC builds event_id server-side at ms granularity WITHOUT
 * the kind, so two same-ms writes for one membership collide and the second
 * is absorbed as duplicate. The kind segment here keeps client-side previews
 * distinct; the server-side dedupe granularity is documented in INTEGRATION
 * NOTES and surfaced via historyPersisted, not hidden.
 */
export function lifecycleHistoryWrite(
  userId: string,
  membershipId: string,
  event: BillingEvent,
  atMs: number,
): LifecycleHistoryWrite {
  return {
    provider: "manual",
    event_id: `lifecycle:${userId}:${membershipId}:${event.kind}:${atMs}`,
    event_type: lifecycleEventType(event.kind),
    user_id: userId,
    payload: {
      from_tier: event.from_tier,
      to_tier: event.to_tier,
      note: event.note,
      membership_id: membershipId,
    },
  };
}

/** Member-billing-history row shape — mirrors my_billing_history columns. */
export interface MemberBillingRow {
  id: string;
  source: "intent";
  tier: string;
  cycle: string | null;
  amount_cents: number;
  currency: string;
  status: string;
  provider: string;
  reference: string | null;
  occurred_at: string;
}
