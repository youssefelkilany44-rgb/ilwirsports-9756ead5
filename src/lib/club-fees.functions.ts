/**
 * Club fee-plans + paid-membership server functions.
 *
 * Money flow goes to the CLUB ORGANIZER, never to ILWIR. Two existing rails
 * are reused for collecting payment: a HitPay payment id OR a DuitNow
 * transfer-receipt id (text reference + optional uploaded proof). No new
 * payment code is added — clubs simply record a `payment_ref` that the
 * organizer verifies before approving the membership.
 *
 * Approval flips status to `active`, computes `expires_at` from the plan
 * period, and adds (or refreshes) a row in `club_members` so the existing
 * roster + chat + RLS just work.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const Period = z.enum(["one_time", "monthly", "yearly"]);

function nextExpiry(period: z.infer<typeof Period>, from: Date): Date | null {
  const d = new Date(from);
  if (period === "monthly") {
    d.setMonth(d.getMonth() + 1);
    return d;
  }
  if (period === "yearly") {
    d.setFullYear(d.getFullYear() + 1);
    return d;
  }
  return null; // one_time → no expiry
}

// ============================================================
// PLANS
// ============================================================

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CLUB_SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/i;

const ListClubPlansInput = z.object({
  clubId: z.preprocess(
    (value) => (typeof value === "string" ? value.trim() : value),
    z.string().min(1).max(64),
  ),
  includeInactive: z.boolean().optional(),
});

export function normalizeListClubPlansInput(input: unknown) {
  const parsed = ListClubPlansInput.safeParse(input);
  if (!parsed.success) return { clubId: "", includeInactive: false };
  return parsed.data;
}

export const listClubPlans = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(normalizeListClubPlansInput)
  .handler(async ({ data, context }) => {
    try {
      if (!data.clubId) return { plans: [], error: "invalid_club_id" as const };
      let clubUuid = data.clubId;
      if (!UUID_RE.test(clubUuid)) {
        if (!CLUB_SLUG_RE.test(clubUuid)) return { plans: [], error: "invalid_club_id" as const };
        const { data: row } = await context.supabase
          .from("clubs")
          .select("id")
          .eq("slug", clubUuid)
          .maybeSingle();
        if (!row) return { plans: [], error: "club_not_found" as const };
        clubUuid = (row as { id: string }).id;
      }
      let q = context.supabase
        .from("club_membership_plans")
        .select("*")
        .eq("club_id", clubUuid)
        .order("fee_cents", { ascending: true });
      if (!data.includeInactive) q = q.eq("active", true);
      const { data: rows, error } = await q;
      if (error) {
        console.error("[listClubPlans] db error:", error.message);
        return { plans: [], error: "db_error" as const };
      }
      return { plans: rows ?? [] };
    } catch (e) {
      console.error("[listClubPlans] unexpected error:", e);
      return { plans: [], error: "unexpected" as const };
    }
  });

export const upsertClubPlan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        id: z.string().uuid().optional(),
        clubId: z.string().uuid(),
        name: z.string().min(1).max(80),
        description: z.string().max(400).optional().nullable(),
        feeCents: z.number().int().min(0).max(10_000_00),
        // Spec 008 FR-012 / SC-006: every price on a club surface is MYR.
        // The manage UI sends its currency explicitly; this default covers
        // any caller that omits it so no plan is ever born in SGD.
        currency: z.string().length(3).default("MYR"),
        period: Period,
        active: z.boolean().default(true),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const payload = {
      club_id: data.clubId,
      name: data.name,
      description: data.description ?? null,
      fee_cents: data.feeCents,
      currency: data.currency,
      period: data.period,
      active: data.active,
      created_by: context.userId,
    };
    if (data.id) {
      const { error } = await context.supabase
        .from("club_membership_plans")
        .update(payload)
        .eq("id", data.id);
      if (error) throw new Error(error.message);
      return { ok: true, id: data.id };
    }
    const { data: ins, error } = await context.supabase
      .from("club_membership_plans")
      .insert(payload)
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return { ok: true, id: ins!.id };
  });

export const deleteClubPlan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    // RLS ("plans_delete_admin") restricts this to club admins, so a non-admin
    // deletes 0 rows and gets no error. Fail closed on that silent no-op rather
    // than reporting a false success (mirrors deleteAnnouncement).
    const { error, count } = await context.supabase
      .from("club_membership_plans")
      .delete({ count: "exact" })
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    if (!count) {
      throw new Error("You can only delete membership plans in clubs you administer.");
    }
    return { ok: true };
  });

// ============================================================
// MEMBERSHIPS (paid join requests + approvals)
// ============================================================

export const submitClubMembershipPayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        clubId: z.string().uuid(),
        planId: z.string().uuid(),
        paymentMethod: z.enum(["hitpay", "duitnow_receipt"]),
        paymentRef: z.string().min(2).max(200),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    // Confirm the plan belongs to the club and is active.
    const { data: plan, error: planErr } = await context.supabase
      .from("club_membership_plans")
      .select("id, club_id, active, name")
      .eq("id", data.planId)
      .eq("club_id", data.clubId)
      .maybeSingle();
    if (planErr) throw new Error(planErr.message);
    if (!plan || !plan.active) throw new Error("Plan not available");

    const { data: ins, error } = await context.supabase
      .from("club_memberships")
      .insert({
        club_id: data.clubId,
        user_id: context.userId,
        plan_id: data.planId,
        status: "pending_payment",
        payment_method: data.paymentMethod,
        payment_ref: data.paymentRef,
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);

    // Notify club owner/admins so they can review the receipt.
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: club } = await supabaseAdmin
        .from("clubs")
        .select("name, owner_id")
        .eq("id", data.clubId)
        .maybeSingle();
      const { data: admins } = await supabaseAdmin
        .from("club_members")
        .select("user_id, role")
        .eq("club_id", data.clubId)
        .in("role", ["owner", "admin"]);
      const recipients = new Set<string>();
      if (club?.owner_id) recipients.add(club.owner_id as string);
      for (const a of admins ?? []) if (a.user_id) recipients.add(a.user_id as string);
      recipients.delete(context.userId);
      if (recipients.size > 0) {
        const { notifyUsers } = await import("@/lib/notify.server");
        await notifyUsers({
          userIds: Array.from(recipients),
          category: "clubs",
          title: `New paid join — ${club?.name ?? "your club"}`,
          body: `Review the ${data.paymentMethod === "duitnow_receipt" ? "DuitNow receipt" : "HitPay payment"} and approve.`,
          url: `/clubs/${data.clubId}/manage`,
          source: "club-fees.submit",
          event: "club_membership_pending",
          dedupeKey: `club_membership_pending:${ins!.id}`,
        });
      }
    } catch (e) {
      console.warn("[submitClubMembershipPayment] notify failed", (e as Error).message);
    }
    return { ok: true, id: ins!.id };
  });

export const listClubMemberships = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        clubId: z.string().uuid(),
        status: z.enum(["pending_payment", "active", "expired", "cancelled", "all"]).default("all"),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    let q = context.supabase
      .from("club_memberships")
      .select(
        "id, user_id, plan_id, status, payment_method, payment_ref, started_at, expires_at, created_at",
      )
      .eq("club_id", data.clubId)
      .order("created_at", { ascending: false });
    if (data.status !== "all") q = q.eq("status", data.status);
    const { data: rows, error } = await q;
    if (error) throw new Error(error.message);

    const userIds = Array.from(new Set((rows ?? []).map((r) => r.user_id)));
    const planIds = Array.from(new Set((rows ?? []).map((r) => r.plan_id)));
    const [profilesRes, plansRes] = await Promise.all([
      userIds.length
        ? context.supabase.from("profiles").select("id, display_name, avatar_url").in("id", userIds)
        : Promise.resolve({ data: [] as any[] }),
      planIds.length
        ? context.supabase
            .from("club_membership_plans")
            .select("id, name, fee_cents, currency, period")
            .in("id", planIds)
        : Promise.resolve({ data: [] as any[] }),
    ]);
    const profileBy = new Map((profilesRes.data ?? []).map((p: any) => [p.id, p]));
    const planBy = new Map((plansRes.data ?? []).map((p: any) => [p.id, p]));
    return {
      memberships: (rows ?? []).map((r) => ({
        ...r,
        profile: profileBy.get(r.user_id) ?? null,
        plan: planBy.get(r.plan_id) ?? null,
      })),
    };
  });

export const approveClubMembership = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ membershipId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: row, error: rErr } = await context.supabase
      .from("club_memberships")
      .select("id, club_id, user_id, plan_id, status, club_membership_plans(period)")
      .eq("id", data.membershipId)
      .maybeSingle();
    if (rErr) throw new Error(rErr.message);
    if (!row) throw new Error("Membership not found");
    if (row.status === "active") return { ok: true, already: true };

    const period = ((row as any).club_membership_plans?.period ?? "one_time") as z.infer<
      typeof Period
    >;
    const startedAt = new Date();
    const expiresAt = nextExpiry(period, startedAt);

    const { data: updated, error: upErr } = await context.supabase
      .from("club_memberships")
      .update({
        status: "active",
        started_at: startedAt.toISOString(),
        expires_at: expiresAt ? expiresAt.toISOString() : null,
        approved_by: context.userId,
        approved_at: startedAt.toISOString(),
      })
      .eq("id", row.id)
      .select("id")
      .maybeSingle();
    if (upErr) throw new Error(upErr.message);
    // RLS restricts this UPDATE to club admins/owners. A zero-row result means
    // the caller is not authorised — never continue to privileged side effects.
    if (!updated) throw new Error("Not authorised to approve this membership");


    // Add to club_members roster if missing (RLS-safe: admin can insert via has_role on club).
    // Use admin client because club_members policies likely require the joining user themselves.
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      await supabaseAdmin
        .from("club_members")
        .upsert(
          { club_id: row.club_id, user_id: row.user_id, role: "member" },
          { onConflict: "club_id,user_id" },
        );

      const { data: club } = await supabaseAdmin
        .from("clubs")
        .select("name")
        .eq("id", row.club_id)
        .maybeSingle();
      const { notifyUsers } = await import("@/lib/notify.server");
      await notifyUsers({
        userIds: [row.user_id as string],
        category: "clubs",
        title: `Welcome to ${club?.name ?? "your new club"}`,
        body: "Your membership is active. Tap to open the club.",
        url: `/clubs/${row.club_id}`,
        source: "club-fees.approve",
        event: "club_membership_approved",
        dedupeKey: `club_membership_approved:${row.id}`,
      });
    } catch (e) {
      console.warn(
        "[approveClubMembership] post-approve side effects failed",
        (e as Error).message,
      );
    }
    return { ok: true };
  });

export const rejectClubMembership = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ membershipId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: updated, error } = await context.supabase
      .from("club_memberships")
      .update({
        status: "cancelled",
        approved_by: context.userId,
        approved_at: new Date().toISOString(),
      })
      .eq("id", data.membershipId)
      .select("id")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!updated) throw new Error("Not authorised to reject this membership");
    return { ok: true };
  });

