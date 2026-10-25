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
import {
  derivePermissions,
  EXTRA_STAFF_ROLES,
  type StaffPermissions,
} from "@/lib/staff-lens.functions";

async function getRoles(supabase: any, userId: string) {
  // The same four questions getMyStaffStatus asks. Asking only two here is
  // what made a store_manager or tournament_manager a member of the public on
  // every Staff Lens chip.
  const [a, m, ...extra] = await Promise.all([
    supabase.rpc("has_role", { _user_id: userId, _role: "admin" }),
    supabase.rpc("has_role", { _user_id: userId, _role: "moderator" }),
    ...EXTRA_STAFF_ROLES.map((role) => supabase.rpc("has_role", { _user_id: userId, _role: role })),
  ]);
  const extraRoles = EXTRA_STAFF_ROLES.filter(
    (_role, i) => !extra[i]?.error && extra[i]?.data === true,
  );
  return {
    isAdmin: (!a.error && a.data === true) || extraRoles.includes("super_admin"),
    isModerator: !m.error && m.data === true,
    extraRoles,
  };
}

async function isStaff(supabase: any, userId: string): Promise<boolean> {
  const { isAdmin, isModerator, extraRoles } = await getRoles(supabase, userId);
  return isAdmin || isModerator || extraRoles.length > 0;
}

/**
 * Server-side permission gate. Throws a 403-shaped error with a friendly
 * message when the caller lacks the required permission. Friendly text is
 * surfaced to the client toast.
 */
async function assertPermission(supabase: any, userId: string, required: keyof StaffPermissions) {
  const { isAdmin, isModerator, extraRoles } = await getRoles(supabase, userId);
  const perms = derivePermissions(isAdmin, isModerator, extraRoles);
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
    const { supabase, userId } = context;
    if (!(await isStaff(supabase, userId))) return null;

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const [authRes, suspRes, memRes, profRes] = await Promise.all([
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
        .select("tier, status, period_end")
        .eq("user_id", data.userId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabaseAdmin
        .from("profiles")
        .select("is_verified, can_organize, organizer_approved_at, verified_at")
        .eq("id", data.userId)
        .maybeSingle(),
    ]);

    const u = (authRes as any)?.data?.user ?? null;
    return {
      email: u?.email ?? null,
      signedUpAt: u?.created_at ?? null,
      lastSignInAt: u?.last_sign_in_at ?? null,
      suspended: !!(suspRes.data && !(suspRes.data as any).lifted_at),
      suspendReason: (suspRes.data as any)?.reason ?? null,
      tier: memRes.error ? null : ((memRes.data as any)?.tier ?? "free"),
      tierStatus: (memRes.data as any)?.status ?? null,
      tierExpiresAt: (memRes.data as any)?.period_end ?? null,
      isVerified: !!(profRes.data as any)?.is_verified,
      canOrganize: !!(profRes.data as any)?.can_organize,
      organizerApprovedAt: (profRes.data as any)?.organizer_approved_at ?? null,
      verifiedAt: (profRes.data as any)?.verified_at ?? null,
    };
  });

// ---------------- B. League page ----------------

export const getStaffLeagueDetail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { leagueId: string }) => z.object({ leagueId: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    if (!(await isStaff(supabase, userId))) return null;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const [leagueResult, seasonsResult] = await Promise.all([
      supabaseAdmin.from("leagues").select("id, status, is_hidden").eq("id", data.leagueId).maybeSingle(),
      supabaseAdmin
        .from("league_seasons")
        .select("id, entry_fee_cents, status, name, is_hidden, registration_open")
        .eq("league_id", data.leagueId)
        .order("created_at", { ascending: false }),
    ]);
    if (leagueResult.error || seasonsResult.error || !leagueResult.data) return null;
    const league = leagueResult.data;
    const seasons = seasonsResult.data;

    const seasonIds = (seasons ?? []).map((s: any) => s.id);
    let entries = 0;
    let revenueCents = 0;
    if (seasonIds.length) {
      const { data: regs } = await supabaseAdmin
        .from("league_teams")
        .select("id, season_id, status, payment_ref")
        .in("season_id", seasonIds);
      entries = (regs ?? []).length;
      const isPaid = (r: any) =>
        r.status === "approved" || r.status === "active" || !!r.payment_ref;
      const paidIds = new Set((regs ?? []).filter(isPaid).map((r: any) => r.season_id));
      revenueCents = (seasons ?? []).reduce((sum: number, s: any) => {
        const paidInSeason = (regs ?? []).filter(
          (r: any) => r.season_id === s.id && isPaid(r),
        ).length;
        return sum + paidInSeason * (s.entry_fee_cents ?? 0);
      }, 0);
      void paidIds;
    }

    return {
      league,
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
    const { supabase, userId } = context;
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

    // Spec 017 FR-017-05 (D-050): reverse the match's effect on the table.
    // The old code deleted rating history and then called a
    // `recompute_flex_standings` RPC that does not exist, passing a
    // `league_id` column flex_matches does not have — inside a catch that
    // swallowed the error. Standings and ratings stayed polluted.
    // `flex_void_match_effects` (migration 20261006120000) reverses ratings
    // from flex_rating_history (rating_before / rd_before), rebuilds the
    // season's flex_standings from the remaining confirmed results, and voids
    // the match's Honours XP — in one transaction, and it RAISES on failure.
    const { error: reverseErr } = await (supabaseAdmin.rpc as any)("flex_void_match_effects", {
      _match_id: data.matchId,
    });
    if (reverseErr) {
      throw new Error(`MATCH_VOID_REVERSE_FAILED: ${reverseErr.message}`);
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
    const { supabase, userId } = context;
    await assertPermission(supabase, userId, "canForceConfirm");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: before } = await supabaseAdmin
      .from("flex_matches")
      .select("*")
      .eq("id", data.matchId)
      .maybeSingle();
    if (!before) throw new Error("Match not found");

    // D-236: the old code flipped flex_matches to 'confirmed' and stopped, so
    // flex_match_results stayed pending_confirm — no standings, no ratings, no
    // Honours, no notification. Route through the SAME authority the working
    // dispute-resolution path uses (finalizeFlexMatchResult), so the result
    // status, the standings/Glicko-2 trigger, Honours XP and the participant
    // notifications all happen. Idempotent: confirming an already-confirmed
    // match is a no-op success.
    const { finalizeFlexMatchResult } = await import("@/lib/flex-leagues.functions");
    await finalizeFlexMatchResult(supabaseAdmin, {
      matchId: data.matchId,
      actorUserId: userId,
      notification: {
        title: "Match result confirmed",
        body: "Staff confirmed the reported score. Standings and ratings are updated.",
        event: "flex_match_confirmed",
        dedupeKey: `flex_force_confirm:${data.matchId}`,
      },
    });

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
  .inputValidator((d: { orderId: string }) => z.object({ orderId: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    if (!(await isStaff(supabase, userId))) return null;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: order } = await supabaseAdmin
      .from("orders")
      .select("id, status, total_cents, currency, user_id, created_at")
      .eq("id", data.orderId)
      .maybeSingle();

    // orders no longer stores provider_ref directly. Fall back to the
    // associated payments row (created for this order) to look up the
    // provider reference used by HitPay webhook events.
    let providerRef: string | null = null;
    const { data: pay } = await supabaseAdmin
      .from("payments")
      .select("provider_ref")
      .eq("order_id", data.orderId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    providerRef = ((pay as any)?.provider_ref as string | null) ?? null;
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

export const previewStaffOrderRefund = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { orderId: string }) => z.object({ orderId: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    await assertPermission(supabase, userId, "canRefund");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: order } = await supabaseAdmin
      .from("orders")
      .select("id, total_cents, status, user_id")
      .eq("id", data.orderId)
      .maybeSingle();
    if (!order) throw new Error("Order not found");

    const { count: itemsCount } = await supabaseAdmin
      .from("order_items")
      .select("id", { count: "exact", head: true })
      .eq("order_id", data.orderId);

    return {
      orderId: data.orderId,
      totalCents: (order as any).total_cents ?? 0,
      affectedItems: itemsCount ?? 0,
      notificationCount: (order as any).user_id ? 1 : 0,
      status: (order as any).status,
    };
  });

export const initiateOrderRefund = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { orderId: string; reason: string }) =>
    z.object({ orderId: z.string().uuid(), reason: z.string().min(3).max(500) }).parse(d),
  )
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    await assertPermission(supabase, userId, "canRefund");
    // Same stable key and verified provider/ledger path as the admin detail.
    const { executeRefundOrder } = await import("@/lib/refund/refund-order");
    return executeRefundOrder(
      { orderId: data.orderId, reason: data.reason, idempotencyKey: `refund:${data.orderId}:full` },
      context,
    );
  });

export const getStaffOrderRefundStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { orderId: string }) => z.object({ orderId: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    if (!(await isStaff(supabase, userId))) {
      throw new Error("Forbidden: staff only");
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: order } = await supabaseAdmin
      .from("orders")
      .select("id, status")
      .eq("id", data.orderId)
      .maybeSingle();
    if (!order) throw new Error("Order not found");

    // Canonical refund truth is the refund_requests ledger (there is no
    // orders.provider_refund_status column). Read the latest request for this
    // order; a missing row is itself the "no refund requested" signal. A
    // failed ledger read fails closed as unknown rather than as "no refund".
    const { data: refundRow, error: refundReadError } = await supabaseAdmin
      .from("refund_requests")
      .select("status")
      .eq("order_id", data.orderId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    const { getRefundLifecycleState } = await import("@/lib/refund-state-machine");
    if (refundReadError) {
      // Fail closed as unknown — never as "no refund requested".
      return {
        state: "requested",
        isConfirmed: false,
        canRetry: false,
        message: "Refund ledger unreadable; status unknown — reconcile before acting.",
      } as const;
    }
    return getRefundLifecycleState({
      status: (order as any).status,
      refundRequestStatus: (refundRow as any)?.status ?? null,
    });
  });

// ---------------- E. Session detail (host) ----------------

export const getStaffSessionDetail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { sessionId: string }) => z.object({ sessionId: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    if (!(await isStaff(supabase, userId))) return null;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: s } = await supabaseAdmin
      .from("sessions")
      .select("id, host_id, title, status, capacity, fee_cents, currency, start_at")
      .eq("id", data.sessionId)
      .maybeSingle();
    if (!s) return null;

    const [hostRes, partsRes, memRes] = await Promise.all([
      supabaseAdmin
        .from("profiles")
        .select("id, display_name, username, avatar_url, is_verified")
        .eq("id", (s as any).host_id)
        .maybeSingle(),
      supabaseAdmin
        .from("session_participants")
        .select("id, user_id, status, joined_at")
        .eq("session_id", data.sessionId),
      supabaseAdmin
        .from("memberships")
        .select("tier, status")
        .eq("user_id", (s as any).host_id)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);

    const parts = (partsRes.data ?? []) as any[];
    const joiners = parts.filter((p) => p.status === "joined" || p.status === "attended");

    // Fetch profile info for the first 12 joiners.
    const joinerIds = joiners.slice(0, 12).map((p) => p.user_id);
    let joinerProfiles: any[] = [];
    if (joinerIds.length) {
      const { data: profs } = await supabaseAdmin
        .from("profiles")
        .select("id, display_name, username, avatar_url, is_verified")
        .in("id", joinerIds);
      joinerProfiles = profs ?? [];
    }

    // Revenue: count of paid participant_payments × fee
    let revenueCents = 0;
    if ((s as any).fee_cents) {
      const { count } = await supabaseAdmin
        .from("participant_payments")
        .select("id", { count: "exact", head: true })
        .eq("session_id", data.sessionId)
        .eq("status", "paid" as any);
      revenueCents = (count ?? 0) * ((s as any).fee_cents ?? 0);
    }

    return {
      session: s,
      host: hostRes.data,
      hostTier: memRes.error ? null : ((memRes.data as any)?.tier ?? "free"),
      joinerCount: joiners.length,
      capacity: (s as any).capacity,
      revenueCents,
      currency: (s as any).currency ?? "MYR",
      roster: joiners.slice(0, 12).map((p) => {
        const prof = joinerProfiles.find((pr) => pr.id === p.user_id);
        return {
          participantId: p.id,
          userId: p.user_id,
          status: p.status,
          displayName: prof?.display_name ?? prof?.username ?? "Player",
          username: prof?.username ?? null,
          avatarUrl: prof?.avatar_url ?? null,
          isVerified: !!prof?.is_verified,
        };
      }),
    };
  });

export const previewCancelStaffSession = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { sessionId: string }) => z.object({ sessionId: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    await assertPermission(supabase, userId, "canCancelSession");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: session } = await supabaseAdmin
      .from("sessions")
      .select("id, title, status, start_at")
      .eq("id", data.sessionId)
      .maybeSingle();
    if (!session) throw new Error("Session not found");

    const { data: parts } = await supabaseAdmin
      .from("session_participants")
      .select("id, user_id, status")
      .eq("session_id", data.sessionId);

    const joined = (parts ?? []).filter((p: any) => p.status === "joined");
    return {
      sessionId: data.sessionId,
      title: (session as any).title ?? "Session",
      affectedCount: joined.length,
      notificationCount: joined.length,
      status: (session as any).status,
    };
  });

export const cancelStaffSession = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { sessionId: string; reason: string }) =>
    z.object({ sessionId: z.string().uuid(), reason: z.string().min(3).max(500) }).parse(d),
  )
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    await assertPermission(supabase, userId, "canCancelSession");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // Explicit projection: sessions.qr_token is column-revoked and a star
    // projection fails the whole read with permission denied. The audit trail
    // needs identity + lifecycle, never the check-in credential.
    const SESSION_AUDIT_COLUMNS =
      "id, host_id, title, status, capacity, start_at, end_at";
    const { data: before } = await supabaseAdmin
      .from("sessions")
      .select(SESSION_AUDIT_COLUMNS)
      .eq("id", data.sessionId)
      .maybeSingle();
    if (!before) throw new Error("Session not found");

    const { error } = await supabaseAdmin
      .from("sessions")
      .update({ status: "cancelled" as any })
      .eq("id", data.sessionId);
    if (error) throw error;

    // Best-effort: notify joined participants.
    try {
      const { data: parts } = await supabaseAdmin
        .from("session_participants")
        .select("user_id, status")
        .eq("session_id", data.sessionId);
      const targets = (parts ?? []).filter((p: any) => p.status === "joined");
      if (targets.length) {
        await supabaseAdmin.from("notifications").insert(
          targets.map((p: any) => ({
            user_id: p.user_id,
            type: "session_cancelled",
            title: `Session cancelled: ${(before as any).title ?? "session"}`,
            body: data.reason,
          })),
        );
      }
    } catch (e) {
      console.warn("[cancelStaffSession] notify failed", e);
    }

    const { data: after } = await supabaseAdmin
      .from("sessions")
      .select(SESSION_AUDIT_COLUMNS)
      .eq("id", data.sessionId)
      .maybeSingle();

    try {
      const { writeAdminAudit } = await import("@/lib/admin-audit.server");
      await writeAdminAudit({
        actorUserId: userId,
        action: "session.cancel",
        targetTable: "sessions",
        targetId: data.sessionId,
        before,
        after,
        metadata: { reason: data.reason },
      });
    } catch (e) {
      console.warn("[cancelStaffSession] audit failed", e);
    }

    return { ok: true };
  });

export const kickStaffSessionParticipant = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { sessionId: string; participantId: string; reason: string }) =>
    z
      .object({
        sessionId: z.string().uuid(),
        participantId: z.string().uuid(),
        reason: z.string().min(3).max(500),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    await assertPermission(supabase, userId, "canDeleteContent");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: before } = await supabaseAdmin
      .from("session_participants")
      .select("*")
      .eq("id", data.participantId)
      .maybeSingle();
    if (!before) throw new Error("Participant not found");

    const { error } = await supabaseAdmin
      .from("session_participants")
      .delete()
      .eq("id", data.participantId);
    if (error) throw error;

    try {
      const { writeAdminAudit } = await import("@/lib/admin-audit.server");
      await writeAdminAudit({
        actorUserId: userId,
        action: "session.kick",
        targetTable: "session_participants",
        targetId: data.participantId,
        before,
        after: null,
        metadata: { reason: data.reason, session_id: data.sessionId },
      });
    } catch (e) {
      console.warn("[kickStaffSessionParticipant] audit failed", e);
    }

    return { ok: true };
  });

// ---------------- F. Club detail ----------------

export const getStaffClubDetail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { clubId: string }) => z.object({ clubId: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    if (!(await isStaff(supabase, userId))) return null;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: club } = await supabaseAdmin
      .from("clubs")
      .select(
        "id, name, slug, owner_id, member_count, featured, is_public, created_at, suspended, suspended_at, suspended_reason",
      )
      .eq("id", data.clubId)
      .maybeSingle();
    if (!club) return null;

    const [ownerRes, planRes, memCountRes] = await Promise.all([
      supabaseAdmin
        .from("profiles")
        .select("id, display_name, username, avatar_url")
        .eq("id", (club as any).owner_id)
        .maybeSingle(),
      supabaseAdmin
        .from("club_membership_plans")
        .select("id, fee_cents, active")
        .eq("club_id", data.clubId),
      supabaseAdmin
        .from("club_members")
        .select("id", { count: "exact", head: true })
        .eq("club_id", data.clubId),
    ]);

    // Revenue: sum of paid club_memberships × plan price (best-effort)
    let revenueCents = 0;
    try {
      const planIds = (planRes.data ?? []).map((p: any) => p.id);
      if (planIds.length) {
        const { data: mems } = await supabaseAdmin
          .from("club_memberships")
          .select("plan_id, status")
          .in("plan_id", planIds)
          .eq("status", "active" as any);
        for (const m of mems ?? []) {
          const plan = (planRes.data ?? []).find((p: any) => p.id === (m as any).plan_id);
          revenueCents += (plan as any)?.fee_cents ?? 0;
        }
      }
    } catch {
      /* noop */
    }

    return {
      club,
      owner: ownerRes.data,
      memberCount: memCountRes.count ?? (club as any).member_count ?? 0,
      planCount: (planRes.data ?? []).length,
      revenueCents,
    };
  });

export const featureStaffClub = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { clubId: string; featured: boolean }) =>
    z.object({ clubId: z.string().uuid(), featured: z.boolean() }).parse(d),
  )
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    await assertPermission(supabase, userId, "canFeatureContent");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: before } = await supabaseAdmin
      .from("clubs")
      .select("*")
      .eq("id", data.clubId)
      .maybeSingle();
    if (!before) throw new Error("Club not found");

    const { error } = await supabaseAdmin
      .from("clubs")
      .update({ featured: data.featured })
      .eq("id", data.clubId);
    if (error) throw error;

    const { data: after } = await supabaseAdmin
      .from("clubs")
      .select("*")
      .eq("id", data.clubId)
      .maybeSingle();

    try {
      const { writeAdminAudit } = await import("@/lib/admin-audit.server");
      await writeAdminAudit({
        actorUserId: userId,
        action: "club.feature",
        targetTable: "clubs",
        targetId: data.clubId,
        before,
        after,
        metadata: { featured: data.featured },
      });
    } catch (e) {
      console.warn("[featureStaffClub] audit failed", e);
    }

    return { ok: true, featured: data.featured };
  });

export const suspendStaffClub = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { clubId: string; suspended: boolean; reason: string }) =>
    z
      .object({
        clubId: z.string().uuid(),
        suspended: z.boolean(),
        reason: z.string().min(3).max(500),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    await assertPermission(supabase, userId, "canSuspend");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: before } = await supabaseAdmin
      .from("clubs")
      .select("*")
      .eq("id", data.clubId)
      .maybeSingle();
    if (!before) throw new Error("Club not found");

    const patch: any = data.suspended
      ? {
          suspended: true,
          suspended_at: new Date().toISOString(),
          suspended_reason: data.reason,
          suspended_by: userId,
        }
      : {
          suspended: false,
          suspended_at: null,
          suspended_reason: null,
          suspended_by: null,
        };

    const { error } = await supabaseAdmin.from("clubs").update(patch).eq("id", data.clubId);
    if (error) throw error;

    const { data: after } = await supabaseAdmin
      .from("clubs")
      .select("*")
      .eq("id", data.clubId)
      .maybeSingle();

    try {
      const { writeAdminAudit } = await import("@/lib/admin-audit.server");
      await writeAdminAudit({
        actorUserId: userId,
        action: "club.suspend",
        targetTable: "clubs",
        targetId: data.clubId,
        before,
        after,
        metadata: { reason: data.reason, suspended: data.suspended },
      });
    } catch (e) {
      console.warn("[suspendStaffClub] audit failed", e);
    }

    return { ok: true };
  });

export const transferStaffClubOwnership = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { clubId: string; newOwnerId: string; reason: string }) =>
    z
      .object({
        clubId: z.string().uuid(),
        newOwnerId: z.string().uuid(),
        reason: z.string().min(3).max(500),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    await assertPermission(supabase, userId, "canTransferOwnership");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: before } = await supabaseAdmin
      .from("clubs")
      .select("*")
      .eq("id", data.clubId)
      .maybeSingle();
    if (!before) throw new Error("Club not found");

    // Verify the new owner exists.
    const { data: target } = await supabaseAdmin
      .from("profiles")
      .select("id")
      .eq("id", data.newOwnerId)
      .maybeSingle();
    if (!target) throw new Error("New owner not found");

    const { error } = await supabaseAdmin
      .from("clubs")
      .update({ owner_id: data.newOwnerId })
      .eq("id", data.clubId);
    if (error) throw error;

    const { data: after } = await supabaseAdmin
      .from("clubs")
      .select("*")
      .eq("id", data.clubId)
      .maybeSingle();

    try {
      const { writeAdminAudit } = await import("@/lib/admin-audit.server");
      await writeAdminAudit({
        actorUserId: userId,
        action: "club.transfer_ownership",
        targetTable: "clubs",
        targetId: data.clubId,
        before,
        after,
        metadata: {
          reason: data.reason,
          from_user: (before as any).owner_id,
          to_user: data.newOwnerId,
        },
      });
    } catch (e) {
      console.warn("[transferStaffClubOwnership] audit failed", e);
    }

    return { ok: true };
  });

// ---------------- G. Entity Audit Read-back ----------------

export const getStaffEntityAudit = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { targetId: string }) => z.object({ targetId: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    if (!(await isStaff(supabase, userId))) {
      throw new Error("Forbidden: staff only");
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: rows, error } = await supabaseAdmin
      .from("admin_audit_log")
      .select(
        "id, actor_id, actor_email, action, target_table, target_id, before, after, metadata, created_at",
      )
      .or(`target_id.eq.${data.targetId},resource_id.eq.${data.targetId}`)
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) throw new Error(error.message);

    return {
      rows: (rows ?? []).map((r: any) => ({
        id: r.id,
        actorId: r.actor_id,
        actorEmail: r.actor_email,
        action: r.action,
        targetTable: r.target_table,
        targetId: r.target_id,
        before: r.before,
        after: r.after,
        reason: r.metadata?.reason ?? null,
        createdAt: r.created_at,
      })),
    };
  });

// ---------------- H. Webhook Retry ----------------

export const retryHitpayWebhookEvent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { eventId: string; reason: string }) =>
    z.object({ eventId: z.string().uuid(), reason: z.string().min(3).max(500) }).parse(d),
  )
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    if (!(await isStaff(supabase, userId))) {
      throw new Error("Forbidden: staff only");
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: ev } = await supabaseAdmin
      .from("webhook_events")
      .select("*")
      .eq("id", data.eventId)
      .maybeSingle();
    if (!ev) throw new Error("Webhook event not found");

    const orderId = (ev as any).order_id;
    if (!orderId) throw new Error("Cannot retry webhook without associated orderId");

    const { replayHitpayCompletedWebhook } = await import("@/lib/hitpay-replay.functions");
    const res = await replayHitpayCompletedWebhook({
      data: { orderId, status: "completed" },
    });

    const { writeAdminAudit } = await import("@/lib/admin-audit.server");
    await writeAdminAudit({
      actorUserId: userId,
      action: "webhook.retry",
      targetTable: "webhook_events",
      targetId: data.eventId,
      metadata: { reason: data.reason, orderId },
    });

    return { ok: true, result: res };
  });
