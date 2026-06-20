/**
 * Server functions powering the Staff Lens chips on public surfaces.
 *
 * Each fn is admin/staff gated (no client may call these without staff role)
 * and writes audit rows for every mutation via the existing writeAdminAudit
 * helper. Read fns never throw on permission — they return null so the chip
 * silently disappears for non-staff.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { derivePermissions, type StaffPermissions } from "@/lib/staff-lens.functions";

async function getRoles(supabase: any, userId: string) {
  const [a, m] = await Promise.all([
    supabase.rpc("has_role", { _user_id: userId, _role: "admin" }),
    supabase.rpc("has_role", { _user_id: userId, _role: "moderator" }),
  ]);
  return {
    isAdmin: !a.error && a.data === true,
    isModerator: !m.error && m.data === true,
  };
}

async function isStaff(supabase: any, userId: string): Promise<boolean> {
  const { isAdmin, isModerator } = await getRoles(supabase, userId);
  return isAdmin || isModerator;
}

/**
 * Server-side permission gate. Throws a 403-shaped error with a friendly
 * message when the caller lacks the required permission. Friendly text is
 * surfaced to the client toast.
 */
async function assertPermission(
  supabase: any,
  userId: string,
  required: keyof StaffPermissions,
) {
  const { isAdmin, isModerator } = await getRoles(supabase, userId);
  const perms = derivePermissions(isAdmin, isModerator);
  if (!perms[required]) {
    throw new Error("Your staff role can't do this — ask an admin");
  }
}

async function assertStaff(supabase: any, userId: string) {
  if (!(await isStaff(supabase, userId))) {
    throw new Error("Forbidden");
  }
}

// ---------------- A. User profile ----------------

export const getStaffUserDetail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { userId: string }) => z.object({ userId: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as any;
    if (!(await isStaff(supabase, userId))) return null;

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const [authRes, suspRes, memRes] = await Promise.all([
      supabaseAdmin.auth.admin.getUserById(data.userId).catch(() => null),
      supabaseAdmin
        .from("user_suspensions")
        .select("reason, expires_at, suspended_at, lifted_at")
        .eq("user_id", data.userId)
        .is("lifted_at", null)
        .order("suspended_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabaseAdmin
        .from("memberships")
        .select("tier, status, current_period_end, cycle")
        .eq("user_id", data.userId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);

    const u = (authRes as any)?.data?.user ?? null;
    return {
      email: u?.email ?? null,
      signedUpAt: u?.created_at ?? null,
      lastSignInAt: u?.last_sign_in_at ?? null,
      suspended: !!(suspRes.data && !(suspRes.data as any).lifted_at),
      suspendReason: (suspRes.data as any)?.reason ?? null,
      tier: (memRes.data as any)?.tier ?? "free",
      tierStatus: (memRes.data as any)?.status ?? null,
      tierExpiresAt: (memRes.data as any)?.current_period_end ?? null,
    };
  });

// ---------------- B. League page ----------------

export const getStaffLeagueDetail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { leagueId: string }) =>
    z.object({ leagueId: z.string().uuid() }).parse(d),
  )
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as any;
    if (!(await isStaff(supabase, userId))) return null;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: seasons } = await supabaseAdmin
      .from("league_seasons")
      .select("id, entry_fee_cents, status, name")
      .eq("league_id", data.leagueId)
      .order("created_at", { ascending: false });

    const seasonIds = (seasons ?? []).map((s: any) => s.id);
    let entries = 0;
    let revenueCents = 0;
    if (seasonIds.length) {
      const { data: regs } = await supabaseAdmin
        .from("league_teams")
        .select("id, season_id, payment_status")
        .in("season_id", seasonIds);
      entries = (regs ?? []).length;
      const paidIds = new Set(
        (regs ?? [])
          .filter((r: any) => r.payment_status === "paid")
          .map((r: any) => r.season_id),
      );
      revenueCents = (seasons ?? []).reduce((sum: number, s: any) => {
        const paidInSeason = (regs ?? []).filter(
          (r: any) => r.season_id === s.id && r.payment_status === "paid",
        ).length;
        return sum + paidInSeason * (s.entry_fee_cents ?? 0);
      }, 0);
      void paidIds;
    }

    return {
      seasons: seasons ?? [],
      entries,
      revenueCents,
    };
  });

// ---------------- C. Flex match — void & force-confirm ----------------

export const voidFlexMatch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { matchId: string; reason: string }) =>
    z.object({ matchId: z.string().uuid(), reason: z.string().min(3).max(500) }).parse(d),
  )
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as any;
    await assertPermission(supabase, userId, "canVoidMatch");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: before } = await supabaseAdmin
      .from("flex_matches")
      .select("*")
      .eq("id", data.matchId)
      .maybeSingle();
    if (!before) throw new Error("Match not found");

    const { error } = await supabaseAdmin
      .from("flex_matches")
      .update({ status: "void" as any })
      .eq("id", data.matchId);
    if (error) throw error;

    // Best-effort: reverse rating history rows + recompute standings via RPC if available.
    try {
      await supabaseAdmin
        .from("flex_rating_history")
        .delete()
        .eq("match_id", data.matchId);
    } catch (e) {
      console.warn("[voidFlexMatch] rating reverse failed", e);
    }
    try {
      await (supabaseAdmin.rpc as any)("recompute_flex_standings", { _league_id: (before as any).league_id });
    } catch {
      /* recompute RPC optional */
    }

    const { data: after } = await supabaseAdmin
      .from("flex_matches")
      .select("*")
      .eq("id", data.matchId)
      .maybeSingle();

    try {
      const { writeAdminAudit } = await import("@/lib/admin-audit.server");
      await writeAdminAudit({
        actorUserId: userId,
        action: "match.void",
        targetTable: "flex_matches",
        targetId: data.matchId,
        before,
        after,
        metadata: { reason: data.reason },
      });
    } catch (e) {
      console.warn("[voidFlexMatch] audit failed", e);
    }

    return { ok: true };
  });

export const forceConfirmFlexMatch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { matchId: string; reason: string }) =>
    z.object({ matchId: z.string().uuid(), reason: z.string().min(3).max(500) }).parse(d),
  )
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as any;
    await assertPermission(supabase, userId, "canForceConfirm");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: before } = await supabaseAdmin
      .from("flex_matches")
      .select("*")
      .eq("id", data.matchId)
      .maybeSingle();
    if (!before) throw new Error("Match not found");

    const { error } = await supabaseAdmin
      .from("flex_matches")
      .update({ status: "confirmed" as any })
      .eq("id", data.matchId);
    if (error) throw error;

    const { data: after } = await supabaseAdmin
      .from("flex_matches")
      .select("*")
      .eq("id", data.matchId)
      .maybeSingle();

    try {
      const { writeAdminAudit } = await import("@/lib/admin-audit.server");
      await writeAdminAudit({
        actorUserId: userId,
        action: "match.force_confirm",
        targetTable: "flex_matches",
        targetId: data.matchId,
        before,
        after,
        metadata: { reason: `staff override: ${data.reason}` },
      });
    } catch (e) {
      console.warn("[forceConfirmFlexMatch] audit failed", e);
    }

    return { ok: true };
  });

// ---------------- D. Order / payment ----------------

export const getStaffOrderDetail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { orderId: string }) =>
    z.object({ orderId: z.string().uuid() }).parse(d),
  )
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as any;
    if (!(await isStaff(supabase, userId))) return null;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: order } = await supabaseAdmin
      .from("orders")
      .select("id, status, total_cents, currency, user_id, provider_ref, created_at")
      .eq("id", data.orderId)
      .maybeSingle();

    const providerRef = (order as any)?.provider_ref ?? null;
    let events: any[] = [];
    if (providerRef) {
      const { data: ev } = await supabaseAdmin
        .from("hitpay_webhook_events")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(50);
      events = (ev ?? []).filter((row: any) => {
        const p = row?.payload ?? {};
        return p.payment_request_id === providerRef || p.reference_number === providerRef;
      });
    }

    return { order, events };
  });

export const initiateOrderRefund = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { orderId: string; reason: string }) =>
    z.object({ orderId: z.string().uuid(), reason: z.string().min(3).max(500) }).parse(d),
  )
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as any;
    await assertPermission(supabase, userId, "canRefund");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: before } = await supabaseAdmin
      .from("orders").select("*").eq("id", data.orderId).maybeSingle();
    if (!before) throw new Error("Order not found");

    // Mark as pending_refund — the actual HitPay refund call is delegated to
    // the existing payments-admin worker (if present). Status flip alone is
    // safe + auditable.
    const { error } = await supabaseAdmin
      .from("orders")
      .update({ status: "pending_refund" as any })
      .eq("id", data.orderId);
    if (error) throw error;

    const { data: after } = await supabaseAdmin
      .from("orders").select("*").eq("id", data.orderId).maybeSingle();

    try {
      const { writeAdminAudit } = await import("@/lib/admin-audit.server");
      await writeAdminAudit({
        actorUserId: userId,
        action: "order.refund_initiated",
        targetTable: "orders",
        targetId: data.orderId,
        before,
        after,
        metadata: { reason: data.reason },
      });
    } catch (e) {
      console.warn("[initiateOrderRefund] audit failed", e);
    }

    return { ok: true };
  });
