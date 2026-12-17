/**
 * Organizer payouts: earnings reads, listing, admin batch compute + mark paid/failed.
 * v1 = admin manually marks paid after executing the bank transfer. HitPay Payouts API
 * integration is deferred to v1.1.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

async function isAdmin(supabase: any, userId: string) {
  const { data } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
  return data === true;
}

// ─── Earnings (organizer reads own; admin reads any) ────────────────────────
export const getOrganizerEarnings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ userId: z.string().uuid().optional() }).parse(d ?? {}))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as any;
    const target = data.userId ?? userId;
    if (target !== userId && !(await isAdmin(supabase, userId))) {
      throw new Error("Forbidden");
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: agg } = await supabaseAdmin
      .from("organizer_earnings")
      .select("*")
      .eq("organizer_user_id", target)
      .maybeSingle();

    // Last 12 months: tournament_registrations + paid league-entry orders
    const since = new Date();
    since.setUTCMonth(since.getUTCMonth() - 11);
    since.setUTCDate(1);
    since.setUTCHours(0, 0, 0, 0);
    const [{ data: tregRows }, { data: orderRows }] = await Promise.all([
      supabaseAdmin
        .from("tournament_registrations")
        .select("amount_cents,commission_cents,net_to_organizer_cents,updated_at,status")
        .eq("organizer_user_id", target)
        .eq("status", "confirmed")
        .gte("updated_at", since.toISOString()),
      supabaseAdmin
        .from("orders")
        .select("total_cents,commission_cents,net_to_organizer_cents,updated_at,status")
        .eq("organizer_user_id", target)
        .eq("status", "paid")
        .gte("updated_at", since.toISOString()),
    ]);
    const months = new Map<
      string,
      { month: string; gross: number; commission: number; net: number; count: number }
    >();
    const bump = (iso: string, gross: number, commission: number, net: number) => {
      const d = new Date(iso);
      const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
      const cur = months.get(key) ?? { month: key, gross: 0, commission: 0, net: 0, count: 0 };
      cur.gross += gross;
      cur.commission += commission;
      cur.net += net;
      cur.count += 1;
      months.set(key, cur);
    };
    for (const r of (tregRows ?? []) as any[]) {
      bump(
        r.updated_at,
        r.amount_cents ?? 0,
        r.commission_cents ?? 0,
        r.net_to_organizer_cents ?? 0,
      );
    }
    for (const r of (orderRows ?? []) as any[]) {
      bump(
        r.updated_at,
        r.total_cents ?? 0,
        r.commission_cents ?? 0,
        r.net_to_organizer_cents ?? 0,
      );
    }
    const monthly = Array.from(months.values()).sort((a, b) => a.month.localeCompare(b.month));

    return {
      organizer_user_id: target,
      lifetime_gross: Number(agg?.lifetime_gross ?? 0),
      lifetime_commission: Number(agg?.lifetime_commission ?? 0),
      lifetime_net: Number(agg?.lifetime_net ?? 0),
      lifetime_orders: Number(agg?.lifetime_orders ?? 0),
      paid_out_cents: Number(agg?.paid_out_cents ?? 0),
      pending_payout_cents: Number(agg?.pending_payout_cents ?? 0),
      in_flight_cents: Number(agg?.in_flight_cents ?? 0),
      unbatched_net_cents: Number(agg?.unbatched_net_cents ?? 0),
      monthly,
    };
  });

// ─── List payouts (organizer own; admin any) ────────────────────────────────
export const listOrganizerPayouts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        userId: z.string().uuid().optional(),
        status: z.enum(["pending", "in_progress", "paid", "failed", "all"]).optional(),
      })
      .parse(d ?? {}),
  )
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as any;
    const admin = await isAdmin(supabase, userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    let q = supabaseAdmin
      .from("organizer_payouts")
      .select("*")
      .order("period_end", { ascending: false })
      .limit(200);

    if (admin) {
      if (data.userId) q = q.eq("organizer_user_id", data.userId);
    } else {
      q = q.eq("organizer_user_id", userId);
    }
    if (data.status && data.status !== "all") q = q.eq("status", data.status);

    const { data: rows, error } = await q;
    if (error) throw new Error(error.message);

    // Join organizer profiles for admin view
    const ids = Array.from(new Set((rows ?? []).map((r: any) => r.organizer_user_id)));
    const profiles = new Map<string, any>();
    if (admin && ids.length > 0) {
      const { data: profs } = await supabaseAdmin
        .from("profiles")
        .select(
          "id,username,display_name,avatar_url,is_verified,display_tier,payout_bank_name,payout_holder_name,payout_bank_account_last4",
        )
        .in("id", ids);
      for (const p of (profs ?? []) as any[]) profiles.set(p.id, p);
    }
    return {
      items: (rows ?? []).map((r: any) => ({
        ...r,
        organizer: profiles.get(r.organizer_user_id) ?? null,
      })),
    };
  });

// ─── Compute payouts (admin manual run or cron) ─────────────────────────────
async function fetchMinPayoutCents(supabaseAdmin: any) {
  const { data } = await supabaseAdmin
    .from("app_secrets")
    .select("value")
    .eq("key", "min_payout_cents")
    .maybeSingle();
  const v = Number((data as any)?.value ?? 5000);
  return Number.isFinite(v) && v > 0 ? v : 5000;
}

export const computeOrganizerPayouts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        periodStart: z.string(),
        periodEnd: z.string(),
        organizerUserId: z.string().uuid().optional(),
        dryRun: z.boolean().default(true),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as any;
    if (!(await isAdmin(supabase, userId))) throw new Error("Forbidden: admin only.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const minCents = await fetchMinPayoutCents(supabaseAdmin);

    let q = supabaseAdmin
      .from("tournament_registrations")
      .select(
        "organizer_user_id,amount_cents,commission_cents,net_to_organizer_cents,updated_at,status",
      )
      .eq("status", "confirmed")
      .not("organizer_user_id", "is", null)
      .gte("updated_at", `${data.periodStart}T00:00:00Z`)
      .lte("updated_at", `${data.periodEnd}T23:59:59Z`);
    if (data.organizerUserId) q = q.eq("organizer_user_id", data.organizerUserId);

    const { data: rows, error } = await q;
    if (error) throw new Error(error.message);

    // Aggregate per organizer
    const agg = new Map<
      string,
      { gross: number; commission: number; net: number; count: number }
    >();
    for (const r of (rows ?? []) as any[]) {
      const k = r.organizer_user_id as string;
      const cur = agg.get(k) ?? { gross: 0, commission: 0, net: 0, count: 0 };
      cur.gross += r.amount_cents ?? 0;
      cur.commission += r.commission_cents ?? 0;
      cur.net += r.net_to_organizer_cents ?? 0;
      cur.count += 1;
      agg.set(k, cur);
    }

    const drafts: any[] = [];
    const skipped: any[] = [];
    for (const [orgId, v] of agg.entries()) {
      if (v.net < minCents) {
        skipped.push({ organizer_user_id: orgId, reason: "below_min", ...v });
        continue;
      }
      drafts.push({
        organizer_user_id: orgId,
        period_start: data.periodStart,
        period_end: data.periodEnd,
        gross_cents: v.gross,
        commission_cents: v.commission,
        net_cents: v.net,
        order_count: v.count,
        status: "pending",
      });
    }

    if (data.dryRun) return { dryRun: true, drafts, skipped, minPayoutCents: minCents };

    // Idempotent upsert by (organizer_user_id, period_start, period_end)
    const inserted: any[] = [];
    for (const d of drafts) {
      const { data: row, error: e } = await supabaseAdmin
        .from("organizer_payouts")
        .upsert(d, {
          onConflict: "organizer_user_id,period_start,period_end",
          ignoreDuplicates: true,
        })
        .select()
        .maybeSingle();
      if (!e && row) inserted.push(row);
    }

    try {
      const { writeAdminAudit } = await import("@/lib/admin-audit.server");
      await writeAdminAudit({
        actorUserId: userId,
        action: "payout.batch_computed",
        targetTable: "organizer_payouts",
        targetId: null,
        metadata: {
          period_start: data.periodStart,
          period_end: data.periodEnd,
          count: inserted.length,
        },
      });
    } catch {}

    return { dryRun: false, inserted: inserted.length, skipped, minPayoutCents: minCents };
  });

// ─── Mark paid ───────────────────────────────────────────────────────────────
export const markOrganizerPayoutPaid = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        payoutId: z.string().uuid(),
        hitpayPayoutId: z.string().trim().min(1).max(120),
        note: z.string().trim().max(500).optional(),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as any;
    if (!(await isAdmin(supabase, userId))) throw new Error("Forbidden: admin only.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: before } = await supabaseAdmin
      .from("organizer_payouts")
      .select("*")
      .eq("id", data.payoutId)
      .maybeSingle();
    if (!before) throw new Error("Payout not found.");
    if ((before as any).organizer_user_id === userId) {
      throw new Error("Forbidden: another admin must mark your own payout as paid.");
    }

    const { data: after, error } = await supabaseAdmin
      .from("organizer_payouts")
      .update({
        status: "paid",
        hitpay_payout_id: data.hitpayPayoutId,
        paid_at: new Date().toISOString(),
        paid_by: userId,
        note: data.note ?? (before as any).note ?? null,
        failed_reason: null,
      })
      .eq("id", data.payoutId)
      .select()
      .single();
    if (error) throw new Error(error.message);

    try {
      const { writeAdminAudit } = await import("@/lib/admin-audit.server");
      await writeAdminAudit({
        actorUserId: userId,
        action: "payout.marked_paid",
        targetTable: "organizer_payouts",
        targetId: data.payoutId,
        before,
        after,
        metadata: { hitpay_payout_id: data.hitpayPayoutId },
      });
    } catch {}
    try {
      const { notifyUsers } = await import("@/lib/notify.server");
      await notifyUsers({
        userIds: [(before as any).organizer_user_id],
        category: "general",
        title: "Payout sent 💸",
        body: `RM ${((before as any).net_cents / 100).toFixed(2)} has been transferred to your bank. Ref ${data.hitpayPayoutId}.`,
        url: "/me/organizing/payouts",
        source: "payout.paid",
        dedupeKey: `payout_paid:${data.payoutId}`,
      });
    } catch {}
    return { ok: true };
  });

// ─── Mark failed ─────────────────────────────────────────────────────────────
export const markOrganizerPayoutFailed = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ payoutId: z.string().uuid(), reason: z.string().trim().min(3).max(500) }).parse(d),
  )
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as any;
    if (!(await isAdmin(supabase, userId))) throw new Error("Forbidden: admin only.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: before } = await supabaseAdmin
      .from("organizer_payouts")
      .select("*")
      .eq("id", data.payoutId)
      .maybeSingle();
    if (!before) throw new Error("Payout not found.");

    const { error } = await supabaseAdmin
      .from("organizer_payouts")
      .update({ status: "failed", failed_reason: data.reason })
      .eq("id", data.payoutId);
    if (error) throw new Error(error.message);

    try {
      const { writeAdminAudit } = await import("@/lib/admin-audit.server");
      await writeAdminAudit({
        actorUserId: userId,
        action: "payout.marked_failed",
        targetTable: "organizer_payouts",
        targetId: data.payoutId,
        before,
        metadata: { reason: data.reason },
      });
    } catch {}
    try {
      const { notifyUsers } = await import("@/lib/notify.server");
      await notifyUsers({
        userIds: [(before as any).organizer_user_id],
        category: "general",
        title: "Payout failed",
        body: `Your payout was not processed: ${data.reason}. We'll retry next cycle.`,
        url: "/me/organizing/payouts",
        source: "payout.failed",
        dedupeKey: `payout_failed:${data.payoutId}`,
      });
    } catch {}
    return { ok: true };
  });

// ─── Retry failed → pending ──────────────────────────────────────────────────
export const retryOrganizerPayout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ payoutId: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as any;
    if (!(await isAdmin(supabase, userId))) throw new Error("Forbidden: admin only.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("organizer_payouts")
      .update({ status: "pending", failed_reason: null })
      .eq("id", data.payoutId)
      .eq("status", "failed");
    if (error) throw new Error(error.message);
    try {
      const { writeAdminAudit } = await import("@/lib/admin-audit.server");
      await writeAdminAudit({
        actorUserId: userId,
        action: "payout.retry",
        targetTable: "organizer_payouts",
        targetId: data.payoutId,
      });
    } catch {}
    return { ok: true };
  });

// ─── Payout-readiness check (UI gating) ──────────────────────────────────────
export const getMyPayoutReadiness = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { userId } = context as any;
    // Payout columns are no longer readable via the authenticated Data API
    // (locked down by column grants — see migration). Use the admin client,
    // scoped to the caller's own row.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select(
        "payout_bank_name,payout_holder_name,payout_bank_account_last4,payout_bank_verified_at",
      )
      .eq("id", userId)
      .maybeSingle();
    const p = (profile ?? {}) as any;
    return {
      bankName: p.payout_bank_name ?? null,
      holderName: p.payout_holder_name ?? null,
      last4: p.payout_bank_account_last4 ?? null,
      verifiedAt: p.payout_bank_verified_at ?? null,
      hasDetails: !!(p.payout_bank_name && p.payout_holder_name && p.payout_bank_account_last4),
      ready: !!(
        p.payout_bank_name &&
        p.payout_holder_name &&
        p.payout_bank_account_last4 &&
        p.payout_bank_verified_at
      ),
    };
  });

// ─── Save bank details (RPC wrapper) ─────────────────────────────────────────
export const saveMyPayoutBank = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        bankName: z.string().trim().min(2).max(120),
        holderName: z.string().trim().min(2).max(120),
        account: z.string().trim().min(4).max(40),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as any;
    const { error } = await supabase.rpc("set_payout_bank_account", {
      _user_id: userId,
      _bank_name: data.bankName,
      _holder_name: data.holderName,
      _account: data.account,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

// ─── Admin verify bank (Staff Lens action) ───────────────────────────────────
export const adminVerifyPayoutBank = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ userId: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as any;
    if (!(await isAdmin(supabase, userId))) throw new Error("Forbidden: admin only.");
    const { error } = await supabase.rpc("verify_payout_bank", { _user_id: data.userId });
    if (error) throw new Error(error.message);
    try {
      const { writeAdminAudit } = await import("@/lib/admin-audit.server");
      await writeAdminAudit({
        actorUserId: userId,
        action: "payout.bank_verified",
        targetTable: "profiles",
        targetId: data.userId,
      });
    } catch {}
    return { ok: true };
  });

// ─── Admin reveal full bank account (for executing the transfer) ─────────────
export const adminRevealBankAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ userId: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as any;
    if (!(await isAdmin(supabase, userId))) throw new Error("Forbidden: admin only.");
    const { data: account, error } = await supabase.rpc("get_payout_bank_account", {
      _user_id: data.userId,
    });
    if (error) throw new Error(error.message);
    try {
      const { writeAdminAudit } = await import("@/lib/admin-audit.server");
      await writeAdminAudit({
        actorUserId: userId,
        action: "payout.bank_revealed",
        targetTable: "profiles",
        targetId: data.userId,
      });
    } catch {}
    return { account: (account as string | null) ?? null };
  });
