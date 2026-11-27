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
    // Confirm the plan belongs to the club and is active — and resolve the
    // AUTHORITATIVE fee from the DB row. The client never supplies amounts.
    const { data: plan, error: planErr } = await context.supabase
      .from("club_membership_plans")
      .select("id, club_id, active, name, fee_cents, currency")
      .eq("id", data.planId)
      .eq("club_id", data.clubId)
      .maybeSingle();
    if (planErr) throw new Error(planErr.message);
    if (!plan || !plan.active) throw new Error("Plan not available");

    // ── HitPay rail: canonical provider transaction, never a client ref ──
    // A client-supplied paymentRef proves nothing (no money has moved yet),
    // so for HitPay it is explicitly IGNORED. The server creates the HitPay
    // payment request for the DB-resolved fee, persists the provider's id +
    // URL + amount snapshot, and returns the payment URL. Activation happens
    // ONLY via verifyClubMembershipPayment (provider GET + amount match) —
    // the webhook and the manual admin approve remain as fallback/override.
    if (data.paymentMethod === "hitpay") {
      const feeCents = Number((plan as any).fee_cents ?? 0);
      if (!Number.isSafeInteger(feeCents) || feeCents <= 0) {
        throw new Error("This plan has no payable fee for online payment");
      }
      const currency = String((plan as any).currency ?? "MYR").toUpperCase();
      const { hitpayPaymentRequestsUrl, hitpayExpiryDateFromNow } = await import("@/lib/hitpay-mode");
      const { resolveHitpayRuntime, resolvePaymentRailSettings } = await import("@/lib/hitpay-runtime.server");
      // Club fee requests have no domain row, but must honor the platform master rail.
      const rail = await resolvePaymentRailSettings();
      if (!rail.hitpayEnabled || !rail.hitpayReady) throw new Error("HitPay is not available for new payments.");
      // One resolution for the whole create (C2-05): the stored environment and the key always agree.
      const { mode, apiKey } = await resolveHitpayRuntime();
      const { data: ins, error } = await context.supabase
        .from("club_memberships")
        .insert({
          club_id: data.clubId,
          user_id: context.userId,
          plan_id: data.planId,
          status: "pending_payment",
          payment_method: "hitpay",
          payment_ref: null,
          // FR-019-13: bind the row to the environment it is created in, so
          // verify/cancel/webhook never read the ambient HITPAY_MODE.
          payment_mode: mode,
          // amount_cents/currency/payment_url land via migration
          // 20260918130000; the generated types lag until regen.
          amount_cents: feeCents,
          currency,
        } as any)
        .select("id")
        .single();
      if (error) throw new Error(error.message);

      const origin = "https://ilwirsports.app";
      let provider: any = null;
      try {
        const res = await fetch(hitpayPaymentRequestsUrl(mode), {
          method: "POST",
          signal: AbortSignal.timeout(30000),
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
            "X-BUSINESS-API-KEY": apiKey,
            "X-Requested-With": "XMLHttpRequest",
          },
          // T190: no `webhook` parameter on the create call. HitPay deprecated
          // it — delivery is configured only in the dashboard under
          // Developers → Webhook Endpoints. The URL on that line used to read
          // like the thing that delivers the event; nothing in this request does.
          body: new URLSearchParams({
            amount: (feeCents / 100).toFixed(2),
            currency,
            reference_number: ins!.id,
            redirect_url: `${origin}/clubs/${data.clubId}?clubFee=${ins!.id}`,
            name: `Club fee — ${(plan as any).name ?? "membership"}`,
            email: "",
            // FR-019-14: the page must not outlive the fee it was opened for.
            expiry_date: hitpayExpiryDateFromNow(60),
          }),
        });
        provider = await res.json().catch(() => null);
        if (!res.ok || !provider?.id || !provider?.url) {
          throw new Error("provider did not confirm a payment page");
        }
      } catch (e: any) {
        throw new Error(
          "Payment could not be started with the provider. No charge was made; try again.",
        );
      }
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      await supabaseAdmin
        .from("club_memberships")
        .update({ payment_ref: String(provider.id), payment_url: String(provider.url) } as any)
        .eq("id", ins!.id);
      return { ok: true, id: ins!.id, paymentUrl: String(provider.url) };
    }

    // ── DuitNow rail (manual review, unchanged semantics) ──
    // The client-supplied ref IS the receipt artifact here by design; a club
    // admin reviews it before approving. Distinct status/proof from HitPay.
    const { data: ins, error } = await context.supabase
      .from("club_memberships")
      .insert({
        club_id: data.clubId,
        user_id: context.userId,
        plan_id: data.planId,
        status: "pending_payment",
        payment_method: "duitnow_receipt",
        payment_ref: data.paymentRef,
        amount_cents: Number((plan as any).fee_cents ?? 0),
        currency: String((plan as any).currency ?? "MYR").toUpperCase(),
      } as any)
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
          body:
            data.paymentMethod === "duitnow_receipt"
              ? "Review the DuitNow receipt and approve."
              : "Member is paying via HitPay (self-verifying); approve manually only if provider verification fails.",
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

/**
 * Verify a HitPay club-fee payment and activate on provider authority.
 * The browser return URL is NOT authority: this GETs the payment-request
 * status from HitPay using the SERVER-held provider id, verifies paid +
 * amount/currency against the snapshot, then activates idempotently.
 * DuitNow rows can never activate here (manual admin review only).
 */
export const verifyClubMembershipPayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ membershipId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row, error: rErr } = await supabaseAdmin
      .from("club_memberships")
      .select(
        // amount_cents/currency land via migration 20260918130000; the
        // generated types lag until regen, so the row is untyped below.
        "id, club_id, user_id, plan_id, status, payment_method, payment_ref, amount_cents, currency, payment_mode, club_membership_plans(period)",
      )
      .eq("id", data.membershipId)
      .eq("user_id", context.userId)
      .maybeSingle();
    if (rErr) throw new Error(rErr.message);
    const m = row as any;
    if (!m) throw new Error("Membership not found");
    if (m.status === "active") return { ok: true, already: true };
    if (m.payment_method !== "hitpay") {
      throw new Error("Manual-review payments are approved by a club admin");
    }
    if (!m.payment_ref) throw new Error("No provider payment to verify yet");

    const { hitpayPaymentRequestsUrl, requireStoredHitpayMode } = await import("@/lib/hitpay-mode");
    const { resolveHitpayRuntime } = await import("@/lib/hitpay-runtime.server");
    // FR-019-13: verify against the environment this fee was created in, never
    // the ambient one. A NULL is mode_unknown (fail closed).
    const mode = requireStoredHitpayMode(m.payment_mode);
    const { apiKey } = await resolveHitpayRuntime({ mode });
    const res = await fetch(
      `${hitpayPaymentRequestsUrl(mode)}/${encodeURIComponent(m.payment_ref as string)}`,
      {
        method: "GET",
        signal: AbortSignal.timeout(30000),
        headers: {
          Accept: "application/json",
          "X-BUSINESS-API-KEY": apiKey,
          "X-Requested-With": "XMLHttpRequest",
        },
      },
    );
    const pr = await res.json().catch(() => null);
    if (!res.ok || !pr) throw new Error("Provider verification unavailable — try again");
    const st = String(pr.status ?? "").toLowerCase();
    if (st !== "paid" && st !== "completed" && st !== "succeeded") {
      return { ok: false, status: st || "pending" };
    }
    if (pr.reference_number !== m.id) {
      throw new Error("Provider reference does not match this membership request");
    }
    // Amount authority: provider major-units vs the server snapshot.
    const { verifyProviderAmount } = await import("@/lib/provider-amount-check");
    const verdict = verifyProviderAmount(pr as any, {
      total_cents: Number(m.amount_cents ?? 0),
      currency: String(m.currency ?? "MYR"),
    });
    if (verdict.state !== "match") {
      throw new Error(`Payment amount could not be verified (${verdict.detail})`);
    }

    const period = (m.club_membership_plans?.period ?? "one_time") as z.infer<
      typeof Period
    >;
    const startedAt = new Date();
    const expiresAt = nextExpiry(period, startedAt);
    const { error: upErr, count: activatedCount } = await supabaseAdmin
      .from("club_memberships")
      .update({
        status: "active",
        started_at: startedAt.toISOString(),
        expires_at: expiresAt ? expiresAt.toISOString() : null,
      },
      // P1-2: the row count is the AUTHORITY, not the error. A cancelled /
      // expired / rejected row (or any concurrent transition out of
      // pending_payment) matches zero rows: the update "succeeds" with no
      // error and must NEVER continue to the roster upsert below. Supabase
      // returns the affected count when { count: "exact" } is set; treat
      // missing/unexpected counts as zero (fail closed, never roster-first).
      { count: "exact" } as any)
      .eq("id", m.id)
      .eq("status", "pending_payment");
    if (upErr) throw new Error(upErr.message);
    if ((activatedCount ?? 0) !== 1) {
      throw new Error(
        "Membership is no longer payable — it was cancelled, expired, or already handled. Ask a club admin if you believe this is wrong.",
      );
    }
    const { error: rosterErr } = await supabaseAdmin
      .from("club_members")
      .upsert(
        { club_id: m.club_id, user_id: m.user_id, role: "member" },
        { onConflict: "club_id,user_id" },
      );
    // P1-2/RISK-B: the roster row is the paid-access half of ONE transition.
    // A failed upsert after activation must not leave paid-but-no-access: the
    // membership is rolled back to pending_payment (the only state the retry
    // path can re-enter) and the caller answers retryable, so the next
    // verification converges instead of stranding the customer.
    if (rosterErr) {
      const { error: rbErr } = await supabaseAdmin
        .from("club_memberships")
        .update({ status: "pending_payment", started_at: null, expires_at: null })
        .eq("id", m.id)
        .eq("status", "active");
      if (rbErr) {
        throw new Error(
          `Membership activated but roster access failed and could not be rolled back (reconciliation required): ${rosterErr.message}`,
        );
      }
      throw new Error(`Membership roster could not be written — try again: ${rosterErr.message}`);
    }
    try {
      const { data: club } = await supabaseAdmin
        .from("clubs")
        .select("name")
        .eq("id", m.club_id)
        .maybeSingle();
      const { notifyUsers } = await import("@/lib/notify.server");
      await notifyUsers({
        userIds: [m.user_id as string],
        category: "clubs",
        title: `Welcome to ${club?.name ?? "your new club"}`,
        body: "Your membership is active. Tap to open the club.",
        url: `/clubs/${m.club_id}`,
        source: "club-fees.verify",
        event: "club_membership_approved",
        dedupeKey: `club_membership_approved:${m.id}`,
      });
    } catch (e) {
      console.warn("[verifyClubMembershipPayment] notify failed", (e as Error).message);
    }
    return { ok: true };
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
      .select("id, club_id, user_id, plan_id, status, payment_method, payment_ref, amount_cents, currency, club_membership_plans(period,fee_cents,currency)")
      .eq("id", data.membershipId)
      .maybeSingle();
    if (rErr) throw new Error(rErr.message);
    if (!row) throw new Error("Membership not found");
    if (row.status === "active") return { ok: true, already: true };

    // Only pending_payment memberships may be approved. Expired, cancelled,
    // or rejected memberships must go through a new payment, not a free
    // re-approval — otherwise an admin can silently grant unlimited free
    // terms by re-approving expired rows.
    if (row.status !== "pending_payment") {
      throw new Error(
        `Cannot approve a membership with status "${row.status}". Only pending_payment memberships can be approved after payment.`,
      );
    }
    const plan = (row as any).club_membership_plans;
    if (row.payment_method !== "duitnow_receipt" || !row.payment_ref?.trim() ||
        !Number.isInteger(row.amount_cents) || (row.amount_cents ?? 0) <= 0 ||
        !plan || row.amount_cents !== plan.fee_cents || row.currency !== plan.currency) {
      throw new Error("Only a submitted DuitNow receipt can be approved manually; HitPay requires provider verification");
    }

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
      .eq("status", "pending_payment")
      .select("id")
      .maybeSingle();
    if (upErr) throw new Error(upErr.message);
    // RLS restricts this UPDATE to club admins/owners. A zero-row result means
    // the caller is not authorised — never continue to privileged side effects.
    if (!updated) throw new Error("Not authorised to approve this membership");


    // Add to club_members roster if missing (RLS-safe: admin can insert via has_role on club).
    // Use admin client because club_members policies likely require the joining user themselves.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error: rosterErr } = await supabaseAdmin
      .from("club_members")
      .upsert(
        { club_id: row.club_id, user_id: row.user_id, role: "member" },
        { onConflict: "club_id,user_id" },
      );
    if (rosterErr) {
      const { error: rollbackErr } = await supabaseAdmin
        .from("club_memberships")
        .update({ status: "pending_payment", started_at: null, expires_at: null, approved_by: null, approved_at: null })
        .eq("id", row.id)
        .eq("status", "active");
      if (rollbackErr) throw new Error(`Membership access failed; reconciliation required: ${rosterErr.message}`);
      throw new Error(`Membership roster could not be written — retry approval: ${rosterErr.message}`);
    }
    try {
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
      console.warn("[approveClubMembership] notify failed", (e as Error).message);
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
