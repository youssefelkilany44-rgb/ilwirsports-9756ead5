/**
 * WORKER B (Wave 2 · W3 competition) — Membership lifecycle RUNTIME server fns.
 *
 * Safe runtime consumers for `membership-transitions.ts` (previously zero).
 * No migrations, no invented persistence — every write goes through an RPC or
 * table that exists in current schema (verified, see the pure composer):
 *
 * - READ: `memberships` (own-read policy) + `membership_billing_intents`
 *   (own-read policy). Effective tier / grace / scheduled-cancel / expiry are
 *   derived with the pure module, never re-implemented.
 * - CANCEL at period end: existing `cancel_membership_autorenew(tier)` RPC on
 *   the USER client (it keys on auth.uid()). When the row carries a HitPay
 *   recurring id, the provider is cancelled FIRST via `hitpayCancelRecurring`
 *   and any failure refuses BEFORE the DB flip — fail closed on money (the old
 *   bug told the customer auto-renew was off while charges continued).
 * - HISTORY: best-effort `record_membership_lifecycle_event` (DRAFT — the owner
 *   applies it; a missing function is reported as historyPersisted:false and
 *   never fails the money action).
 * - EXPIRY sweep: existing service-role-only `process_membership_grace()`,
 *   admin-gated in this fn. Does NOT touch webhook core.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { MembershipTier } from "@/lib/membership-perks";
import {
  describeLifecycle,
  previewMembershipChange,
  type DbMembershipRow,
  type MemberBillingRow,
} from "@/lib/membership-lifecycle-runtime";

const PAID_TIER = z.enum(["plus", "pro", "elite"]);

const ROW_SELECT =
  "id,user_id,tier,status,period_start,period_end,provider,provider_ref,recurring_billing_id,cancel_at_period_end";

function toDbRows(rows: any[]): DbMembershipRow[] {
  return (rows ?? []).map((r) => ({
    id: r.id as string,
    user_id: r.user_id as string,
    tier: r.tier as MembershipTier,
    status: r.status,
    period_start: r.period_start as string,
    period_end: (r.period_end ?? null) as string | null,
    provider: r.provider,
    provider_ref: (r.provider_ref ?? null) as string | null,
    recurring_billing_id: (r.recurring_billing_id ?? null) as string | null,
    cancel_at_period_end: (r.cancel_at_period_end ?? false) as boolean,
  }));
}

// ─── GET my lifecycle ─────────────────────────────────────────────────────────
export const getMyMembershipLifecycle = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    const [{ data: rows }, { data: intents }] = await Promise.all([
      supabase.from("memberships").select(ROW_SELECT).eq("user_id", userId),
      supabase
        .from("membership_billing_intents")
        .select("id,tier,cycle,amount_cents,currency,status,provider,provider_ref,created_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(50),
    ]);
    const dbRows = toDbRows(rows ?? []);
    const view = describeLifecycle(dbRows);
    // Member-readable billing history is intents-only in current schema
    // (my_billing_history reads membership_billing_intents only; lifecycle
    // events land in the admin-read-only events table until the owner applies
    // the member-history draft). Same column set as that RPC.
    const billingHistory: MemberBillingRow[] = ((intents ?? []) as any[]).map((i) => ({
      id: i.id as string,
      source: "intent" as const,
      tier: i.tier as string,
      cycle: (i.cycle ?? null) as string | null,
      amount_cents: Number(i.amount_cents ?? 0),
      currency: (i.currency ?? "MYR") as string,
      status: i.status as string,
      provider: i.provider as string,
      reference: (i.provider_ref ?? null) as string | null,
      occurred_at: i.created_at as string,
    }));
    return {
      effective: view.effective,
      inGrace: view.inGrace,
      cancelScheduled: view.cancelScheduled,
      wouldExpireEvents: view.wouldExpire.newEvents,
      billingHistory,
      lifecycleHistoryVisible: false as const,
      lifecycleHistoryNote:
        "Upgrade/renewal/grace/expiry transitions are recorded in the billing event log (admin-visible). Member-visible lifecycle history lands with the owner-applied draft supabase/drafts/20260909_membership_lifecycle_member_history.DRAFT.sql.",
    };
  });

// ─── POST preview a tier change (read-only, never persists) ──────────────────
export const previewMyMembershipChange = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        want: z.enum(["free", "plus", "pro", "elite"]),
        periodStart: z.string().datetime(),
        periodEnd: z.string().datetime(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const { data: rows } = await supabase
      .from("memberships")
      .select(ROW_SELECT)
      .eq("user_id", userId);
    return previewMembershipChange(toDbRows(rows ?? []), data.want, {
      start: data.periodStart,
      end: data.periodEnd,
    });
  });

// ─── POST cancel at period end (fail closed on money) ─────────────────────────
export const cancelMyMembershipAtPeriodEnd = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ tier: PAID_TIER }).parse(d))
  .handler(async ({ data, context }) => {
    const { cancelMembershipAtPeriodEnd } = await import("./membership-cancel.server");
    return cancelMembershipAtPeriodEnd((context as any).userId, data.tier);
  });

// ─── POST run the grace→expiry sweep (admin only) ─────────────────────────────
export const runMembershipGraceSweep = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    const { data: isAdmin } = await supabase.rpc("has_role", {
      _user_id: userId,
      _role: "admin",
    });
    if (!isAdmin) throw new Error("Forbidden");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // Existing service-role-only RPC: flips past_due/cancelled past period_end
    // to expired. No invented persistence, no webhook involvement.
    const { data, error } = await supabaseAdmin.rpc("process_membership_grace");
    if (error) throw new Error(error.message);
    return { swept: (data ?? 0) as number };
  });
