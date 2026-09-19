/**
 * MEM-2 — Membership billing server functions.
 *
 * HitPay path now creates a TRUE RECURRING subscription via HitPay's
 * Recurring Billing API (POST /v1/recurring-billing). Previously this
 * called /v1/payment-requests, which only charges once and does NOT
 * auto-renew — that was a bug for a subscription product.
 *
 * If `membership_tiers.hitpay_plan_{monthly,yearly}_id` is set, we pass
 * `plan_id` and HitPay uses the plan's amount/cycle. If it's NULL we
 * create an ad-hoc recurring subscription by passing `cycle` + `amount`
 * + `currency` — plans are OPTIONAL.
 *
 * The webhook at `/api/public/webhooks/hitpay`:
 *  - matches the initial `reference` = `mem_<intentId>` to activate
 *  - matches subsequent renewal `charge` events by `recurring_billing_id`
 *    (stored on memberships) to extend `period_end` for another cycle
 *  - flips status to `cancelled` when HitPay sends `cancelled`/`canceled`
 *
 * Idempotency lives in the SECURITY DEFINER RPC `apply_membership_event`
 * (unique provider_ref/event_id).
 *
 * Manual DuitNow path is unchanged — admin approves via
 * `approveMembershipIntent`.
 */
import { createServerFn } from "@tanstack/react-start";
import { assertHitpayReady, hitpayApiBase, resolveHitpayMode } from "@/lib/hitpay-mode";
import { parseMajorUnitsToCents } from "@/lib/provider-amount-check";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { MembershipTier } from "@/lib/membership-perks";

const CYCLE = z.enum(["monthly", "yearly"]);
const PAID_TIER = z.enum(["plus", "pro", "elite"]);

function hitpayHost(): string {
  return hitpayApiBase();
}

const CANONICAL_APP_ORIGIN = "https://ilwirsports.app";

function isResolvableAppOrigin(origin: string | null | undefined): origin is string {
  if (!origin) return false;
  try {
    const host = new URL(origin).hostname;
    // The id-preview--*.lovable.app build URL is NOT user-resolvable
    // (returns "No Lovable project found"). Never redirect there.
    if (host.startsWith("id-preview--")) return false;
    if (host === "localhost" || host === "127.0.0.1") return false;
    return true;
  } catch {
    return false;
  }
}

function appOrigin(): string {
  const configured = process.env.PUBLIC_APP_ORIGIN;
  if (isResolvableAppOrigin(configured)) return configured!.replace(/\/$/, "");
  try {
    const url = getRequest()?.url;
    const requestOrigin = url ? new URL(url).origin : null;
    if (isResolvableAppOrigin(requestOrigin)) return requestOrigin!;
  } catch {
    /* ignore */
  }
  return CANONICAL_APP_ORIGIN;
}

function todayInSingaporeDateString(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: "Asia/Singapore",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

async function fetchHitPayRecurringBilling(recurringBillingId: string): Promise<any> {
  // hitpayHost() is derived from the mode, so the key must be too. See the
  // note on hitpayCancelRecurring below for what reading the shared
  // HITPAY_API_KEY costs on the sandbox->live flip.
  const { apiKey } = assertHitpayReady();
  const res = await fetch(`${hitpayHost()}/v1/recurring-billing/${recurringBillingId}`, {
    method: "GET",
    headers: {
      Accept: "application/json",
      "X-BUSINESS-API-KEY": apiKey,
      "X-Requested-With": "XMLHttpRequest",
    },
  });
  const text = await res.text();
  let json: any = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = { message: text };
  }
  if (!res.ok) throw new Error(json?.message || "Could not verify membership payment");
  return json;
}

function hitpayMode(): "sandbox" | "live" {
  return resolveHitpayMode();
}

function isAllowedHitPayCheckoutHost(host: string): boolean {
  const normalizedHost = host.toLowerCase();
  const isHitPayDomain =
    normalizedHost === "hit-pay.com" || normalizedHost.endsWith(".hit-pay.com");
  if (isHitPayDomain) return true;
  return hitpayMode() === "sandbox" && normalizedHost === "hitpay-billing-sandbox.fly.dev";
}

function resolveHitPayCheckoutUrl(response: any): string {
  const candidates = [response?.checkout_url, response?.payment_url, response?.url].filter(
    (value): value is string => typeof value === "string" && value.length > 0,
  );
  const checkoutUrl = candidates.find((value) => {
    try {
      const url = new URL(value);
      return url.protocol === "https:" && isAllowedHitPayCheckoutHost(url.hostname);
    } catch {
      return false;
    }
  });
  if (!checkoutUrl) throw new Error("Checkout couldn't start — please try again");
  return checkoutUrl;
}

export const startMembershipCheckout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { tier: "plus" | "pro" | "elite"; cycle: "monthly" | "yearly" }) =>
    z.object({ tier: PAID_TIER, cycle: CYCLE }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { userId, claims } = context as any;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // Load price + currency + (optional) HitPay plan id from tier catalog
    const { data: tierRow, error: tErr } = await supabaseAdmin
      .from("membership_tiers")
      .select(
        "price_monthly_cents, price_yearly_cents, currency, active, hitpay_plan_monthly_id, hitpay_plan_yearly_id",
      )
      .eq("tier", data.tier)
      .maybeSingle();
    if (tErr) throw new Error(tErr.message);
    if (!tierRow || !tierRow.active) throw new Error("Tier not available");

    const amountCents =
      data.cycle === "yearly" ? tierRow.price_yearly_cents : tierRow.price_monthly_cents;
    if (!amountCents || amountCents <= 0) throw new Error("Invalid tier price");

    const planId =
      data.cycle === "yearly"
        ? (tierRow as any).hitpay_plan_yearly_id
        : (tierRow as any).hitpay_plan_monthly_id;

    // Need an email to create a HitPay recurring subscription
    const email =
      (claims?.email as string | undefined) ??
      (await supabaseAdmin.auth.admin.getUserById(userId)).data.user?.email ??
      "";
    if (!email) throw new Error("Email required to start subscription");

    // Issue #5 — canonical subscription binding, enforced BEFORE any HitPay
    // call. claim_membership_checkout_slot serializes under a transaction-local
    // advisory lock: a double-click, two tabs, or concurrent API calls converge
    // on ONE pending intent, and an already-subscribed user (active row + live
    // canonical recurring id + not cancelled) is refused here — never sent to
    // a second provider subscription. The old inline check-then-insert raced.
    const { data: claim, error: claimError } = await supabaseAdmin.rpc(
      "claim_membership_checkout_slot",
      {
        _user_id: userId,
        _tier: data.tier,
        _cycle: data.cycle,
        _amount_cents: amountCents,
        _currency: tierRow.currency ?? "MYR",
      },
    );
    if (claimError) throw new Error(claimError.message);
    if (!claim || (claim as any).ok !== true) {
      const reason = String((claim as any)?.reason ?? "unknown");
      if (reason === "already_subscribed") {
        throw new Error(
          "You already have an active subscription for this tier. Manage or cancel it before starting a new one.",
        );
      }
      throw new Error(`Could not start membership checkout: ${reason}`);
    }
    const intentId = (claim as any).intent_id as string;
    const { data: intent, error: iErr } = await supabaseAdmin
      .from("membership_billing_intents")
      .select("id")
      .eq("id", intentId)
      .maybeSingle();
    if (iErr || !intent) throw new Error((iErr as any)?.message ?? "Checkout slot claimed but intent missing");

    // Issue #5 H — cross-tier switch sequencing. Buying tier B while tier A
    // is actively subscribed on HitPay must retire A's provider subscription
    // FIRST, or A keeps billing invisibly (dual billing). Retire provider-side
    // via DELETE, then flip A to cancel_at_period_end (paid-for perks run out
    // naturally — nothing is stolen). A failed provider cancel aborts the
    // whole checkout with reconciliation: no B is created and A is untouched.
    // Manual/DuitNow siblings are admin-managed and left alone.
    const { data: siblingSubs } = await supabaseAdmin
      .from("memberships")
      .select("tier, recurring_billing_id, provider, period_end")
      .eq("user_id", userId)
      .eq("status", "active")
      .neq("tier", data.tier);
    for (const sib of (siblingSubs ?? []) as Array<{
      tier: string; recurring_billing_id: string | null; provider: string; period_end: string | null;
    }>) {
      const liveHitpay =
        sib.provider === "hitpay" &&
        !!sib.recurring_billing_id &&
        !!sib.period_end &&
        new Date(sib.period_end).getTime() > Date.now();
      if (!liveHitpay) continue;
      const retired = await hitpayCancelRecurring(sib.recurring_billing_id as string);
      if (!retired) {
        // Fail halfway → reconciliation, not invisible dual billing.
        await supabaseAdmin.from("membership_billing_intents").update({ status: "abandoned" }).eq("id", intent.id);
        throw new Error(
          `Could not retire your existing ${sib.tier} subscription at the provider (reconciliation required). No new subscription was created and your ${sib.tier} access is unchanged.`,
        );
      }
      await supabaseAdmin
        .from("memberships")
        .update({ cancel_at_period_end: true })
        .eq("user_id", userId)
        .eq("tier", sib.tier as "plus" | "pro" | "elite");
      await supabaseAdmin
        .from("membership_provider_subscriptions")
        .update({ status: "cancelled", notes: `retired by tier switch to ${data.tier} (intent ${intent.id})` })
        .eq("recurring_billing_id", sib.recurring_billing_id as string);
    }

    const { apiKey } = assertHitpayReady();

    const origin = appOrigin();
    const reference = `mem_${intent.id}`;
    // HitPay requires a bare YYYY-MM-DD date in the merchant timezone.
    // Send TODAY in Singapore so the first billing attempt happens immediately.
    const startDate = todayInSingaporeDateString();

    // HitPay Recurring Billing API expects JSON; form-encoding can be accepted
    // by older endpoints but may drop `customer_email` on recurring billing.
    // https://docs.hitpayapp.com/apis/recurring-billing/create-billing
    const payload: Record<string, string | number | null | string[]> = {
      name: `ILWIR ${data.tier.toUpperCase()} (${data.cycle})`,
      customer_email: email.trim().toLowerCase(),
      currency: tierRow.currency ?? "MYR",
      reference,
      start_date: startDate,
      redirect_url: `${origin}/membership/success?intent=${intent.id}`,
      webhook: `${origin}/api/public/webhooks/hitpay`,
      payment_methods: ["card"],
      save_card: "false",
      save_payment_method: "false",
      send_email: "false",
    };
    if (planId) {
      // Use a pre-created HitPay subscription plan — amount/cycle come from the plan.
      payload.plan_id = String(planId);
    } else {
      // Ad-hoc recurring — no plan needed.
      payload.plan_id = null;
      payload.amount = Number((amountCents / 100).toFixed(2));
      payload.cycle = data.cycle === "yearly" ? "yearly" : "monthly";
    }

    if (process.env.HITPAY_DEBUG === "true") {
      console.info(
        "[hitpay-membership-debug] request",
        JSON.stringify({
          endpoint: `${hitpayHost()}/v1/recurring-billing`,
          start_date: payload.start_date,
          start_date_type: typeof payload.start_date,
          body: payload,
        }),
      );
    }

    const res = await fetch(`${hitpayHost()}/v1/recurring-billing`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-BUSINESS-API-KEY": apiKey,
        "X-Requested-With": "XMLHttpRequest",
      },
      body: JSON.stringify(payload),
    });
    const responseText = await res.text();
    if (process.env.HITPAY_DEBUG === "true") {
      console.info(
        "[hitpay-membership-debug] response",
        JSON.stringify({ status: res.status, ok: res.ok, body: responseText }),
      );
    }
    let json: any = {};
    try {
      json = responseText ? JSON.parse(responseText) : {};
    } catch {
      json = { message: responseText };
    }
    if (!res.ok) {
      const { error: failedIntentError } = await supabaseAdmin
        .from("membership_billing_intents")
        .update({ status: "failed" })
        .eq("id", intent.id)
        .select("id")
        .maybeSingle();
      if (failedIntentError) {
        throw new Error(`${json?.message || "Failed to start membership subscription"}; intent status update failed: ${failedIntentError.message}`);
      }
      throw new Error(json?.message || "Failed to start membership subscription");
    }
    const checkoutUrl = resolveHitPayCheckoutUrl(json);
    if (!json?.id || !checkoutUrl) throw new Error("HitPay recurring billing response was missing its persisted reference");

    // HitPay recurring billing returns { id, url, ... } where `url` is the hosted checkout.
    // Never construct this URL locally; redirect only to HitPay's returned, mode-allowed URL.
    const { data: persistedIntent, error: persistIntentError } = await supabaseAdmin
      .from("membership_billing_intents")
      .update({
        provider_ref: json.id as string,
        recurring_billing_id: json.id as string,
        checkout_url: checkoutUrl,
      })
      .eq("id", intent.id)
      .select("id")
      .maybeSingle();
    if (persistIntentError || !persistedIntent) {
      throw new Error(`membership provider reference persistence failed: ${persistIntentError?.message ?? "no intent row"}`);
    }

    return {
      intent_id: intent.id as string,
      url: checkoutUrl,
      provider_ref: json.id as string,
      recurring_billing_id: json.id as string,
    };
  });

export const submitMembershipDuitnowReceipt = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { tier: "plus" | "pro" | "elite"; cycle: "yearly"; receipt_ref?: string }) =>
    z
      .object({
        tier: PAID_TIER,
        cycle: z.literal("yearly"),
        receipt_ref: z.string().max(200).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { userId } = context as any;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: tierRow } = await supabaseAdmin
      .from("membership_tiers")
      .select("price_yearly_cents, currency, active")
      .eq("tier", data.tier)
      .maybeSingle();
    if (!tierRow?.active) throw new Error("Tier not available");

    const { data: intent, error } = await supabaseAdmin
      .from("membership_billing_intents")
      .insert({
        user_id: userId,
        tier: data.tier,
        cycle: "yearly",
        provider: "manual",
        amount_cents: tierRow.price_yearly_cents,
        currency: tierRow.currency ?? "MYR",
        status: "pending",
        provider_ref: data.receipt_ref ?? null,
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);

    // Notify admins (best effort)
    try {
      const { data: admins } = await supabaseAdmin
        .from("user_roles")
        .select("user_id")
        .eq("role", "admin");
      for (const a of admins ?? []) {
        await supabaseAdmin.rpc("create_notification", {
          _user_id: a.user_id,
          _type: "payment_to_review",
          _title: "DuitNow membership receipt to review",
          _body: `User submitted a ${data.tier} yearly receipt.`,
          _link: "/admin/memberships",
        });
      }
    } catch {}

    return { intent_id: intent.id as string };
  });

export const approveMembershipIntent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { intent_id: string }) => z.object({ intent_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const { data: isAdmin } = await supabase.rpc("has_role", {
      _user_id: userId,
      _role: "admin",
    });
    if (!isAdmin) throw new Error("Forbidden");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: intent, error } = await supabaseAdmin
      .from("membership_billing_intents")
      .select("*")
      .eq("id", data.intent_id)
      .maybeSingle();
    if (error || !intent) throw new Error("Intent not found");
    if (intent.status === "completed") return { ok: true, duplicate: true };
    // This action is the manual DuitNow approval rail. A HitPay intent must
    // only become active after the signed provider webhook verifies the money;
    // approving it here would bypass amount verification and create a second,
    // differently-keyed membership event for the same purchase.
    if (intent.provider !== "manual") {
      throw new Error("Only manual DuitNow membership intents can be approved here.");
    }

    const eventId = `manual:${intent.id}`;
    const { data: rpcResult, error: rErr } = await supabaseAdmin.rpc("apply_membership_event", {
      _event_id: eventId,
      _event_type: "manual_approve",
      _user_id: intent.user_id,
      _tier: intent.tier as MembershipTier,
      _cycle: intent.cycle,
      _status: "active",
      _provider: intent.provider,
      _provider_ref: intent.provider_ref ?? eventId,
      _payload: { source: "admin", approver: userId },
    });
    if (rErr || !rpcResult || (rpcResult as any).ok !== true) {
      throw new Error(`membership event RPC failed: ${rErr?.message ?? "no successful result"}`);
    }

    const { data: intentUpdate, error: intentUpdateError } = await supabaseAdmin
      .from("membership_billing_intents")
      .update({ status: "completed" })
      .eq("id", intent.id)
      .select("id")
      .maybeSingle();
    if (intentUpdateError || !intentUpdate) {
      throw new Error(`membership intent completion update failed: ${intentUpdateError?.message ?? "no intent row"}`);
    }

    try {
      const { sendMembershipReceipt } = await import("@/lib/membership-emails.server");
      await sendMembershipReceipt({
        userId: intent.user_id,
        tier: intent.tier as string,
        eventId,
        isRenewal: false,
      });
    } catch (e) {
      console.warn("[mem-receipt] manual send failed", (e as Error)?.message);
    }

    return { ok: true };
  });

export type MembershipReturnAmountVerdict =
  | { state: "match"; amountCents: number; currency: string }
  | { state: "absent"; detail: string }
  | { state: "mismatch"; detail: string };

function parseMembershipProviderAmount(raw: unknown): number | null {
  if (typeof raw === "string") return parseMajorUnitsToCents(raw);
  if (typeof raw !== "number" || !Number.isFinite(raw) || raw < 0) return null;

  // HitPay's recurring-billing API documents amount/price as major-unit JSON
  // numbers. Accept at most two decimal places without trusting a float that
  // would round a malformed value such as 29.005 into a different price.
  const scaled = raw * 100;
  const rounded = Math.round(scaled);
  if (Math.abs(scaled - rounded) > 1e-8 || !Number.isSafeInteger(rounded)) return null;
  return rounded;
}

/**
 * Fail-closed amount check for the membership checkout RETURN path.
 *
 * The return endpoint already verifies (server-side, via HitPay GET) that the
 * subscription is active AND bound to this intent's reference. This adds the
 * missing money comparison: when the provider response carries a readable
 * amount/currency and the intent carries an expected amount, they must agree;
 * a positive mismatch refuses activation. Some valid recurring-billing
 * responses omit amount/currency, so absence is retained in the audit payload
 * but does not override an active, intent-bound provider subscription.
 *
 * A MISMATCH is payment evidence that contradicts the intent and must fail
 * closed. ABSENT means the provider supplied no comparable field; the caller
 * may proceed only after its independent provider-status/reference checks.
 *
 * Pure: same (billing, intent) → same verdict, no I/O.
 */
export function verifyMembershipReturnAmount(
  billing: Record<string, unknown> | null | undefined,
  intent: { amount_cents?: number | null; currency?: string | null },
): MembershipReturnAmountVerdict {
  const expectedCents = intent?.amount_cents ?? null;
  const expectedCurrency = (intent?.currency ?? "").trim().toUpperCase();
  if (!Number.isSafeInteger(expectedCents) || (expectedCents as number) <= 0 || !expectedCurrency) {
    return { state: "absent", detail: "intent carries no comparable total" };
  }
  const b = (billing ?? {}) as Record<string, unknown>;
  // `total_charge` is cumulative subscription history (and can be zero on a
  // newly-created billing), not the configured per-cycle price. Compare the
  // documented recurring amount first, with price as the provider's legacy
  // alias. Keep total_charge only as a legacy fallback for older response
  // shapes that omit both per-cycle fields.
  const rawAmount =
    b.amount ??
    b.price ??
    (typeof b.total_charge === "string" ? b.total_charge : null) ??
    (typeof b.charged_amount === "string" ? b.charged_amount : null);
  const rawCurrency = b.currency ?? b.plan_currency ?? null;
  const reportedCents = parseMembershipProviderAmount(rawAmount);
  const reportedCurrency =
    typeof rawCurrency === "string" ? rawCurrency.trim().toUpperCase() : "";
  if (reportedCents === null || !reportedCurrency) {
    return { state: "absent", detail: "provider response carried no comparable amount" };
  }
  if (reportedCurrency !== expectedCurrency || reportedCents !== expectedCents) {
    return {
      state: "mismatch",
      detail: `provider reported ${reportedCurrency} ${(reportedCents / 100).toFixed(2)} but the intent total is ${expectedCurrency} ${((expectedCents as number) / 100).toFixed(2)}`,
    };
  }
  return { state: "match", amountCents: reportedCents, currency: expectedCurrency };
}

export const confirmMembershipCheckoutReturn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { intent_id: string; status?: string; reference?: string }) =>
    z
      .object({
        intent_id: z.string().uuid(),
        status: z.string().max(40).optional(),
        reference: z.string().max(255).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { userId } = context as any;
    const normalizedStatus = (data.status ?? "").toLowerCase();
    if (normalizedStatus !== "active" && normalizedStatus !== "completed") {
      throw new Error("Membership checkout was not completed");
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: intent, error } = await supabaseAdmin
      .from("membership_billing_intents")
      .select("*")
      .eq("id", data.intent_id)
      .eq("user_id", userId)
      .maybeSingle();
    if (error || !intent) throw new Error("Membership checkout not found");

    // The browser's return query is not provider authority and may contain the
    // merchant reference (`mem_<intent>`) rather than the subscription id.
    // Checkout persisted the recurring-billing id before redirecting, so use
    // only that server-held identifier for the provider verification request.
    const recurringId = intent.recurring_billing_id ?? intent.provider_ref;
    if (!recurringId) throw new Error("Membership checkout is still syncing");
    const billing = await fetchHitPayRecurringBilling(recurringId);
    const billingStatus = String(billing?.status ?? "").toLowerCase();
    const billingReference = String(billing?.reference ?? "");
    const expectedReference = `mem_${intent.id}`;
    if (billingReference !== expectedReference) {
      throw new Error("Membership checkout reference mismatch");
    }
    if (billingStatus !== "active" && billingStatus !== "completed") {
      throw new Error("Membership checkout is still syncing");
    }
    // Fail closed on positive evidence of wrong money: when the provider
    // response carries a readable amount AND the intent carries an expected
    // total, they must agree. Absent evidence does not refuse (see
    // verifyMembershipReturnAmount) — the raw figure is snapshotted below.
    const amountVerdict = verifyMembershipReturnAmount(billing, {
      amount_cents: intent.amount_cents,
      currency: intent.currency,
    });
    if (amountVerdict.state === "mismatch") {
      throw new Error(`Membership checkout amount mismatch: ${amountVerdict.detail}`);
    }

    // The success webhook and authenticated return page can both observe the
    // same initial activation. Share one idempotency key for that event; a
    // renewal remains keyed to its provider delivery.
    const eventId = `hitpay:membership-initial:${intent.id}`;
    const { data: rpcResult, error: rErr } = await supabaseAdmin.rpc("apply_membership_event", {
      _event_id: eventId,
      _event_type: "return_verified",
      _user_id: intent.user_id,
      _tier: intent.tier as MembershipTier,
      _cycle: intent.cycle,
      _status: "active",
      _provider: "hitpay",
      _provider_ref: recurringId,
      _recurring_id: recurringId,
      _payload: {
        source: "hitpay_return_verified",
        status: normalizedStatus,
        reference: data.reference ?? null,
        hitpay_status: billingStatus,
        total_charge: billing?.total_charge ?? null,
        payment_provider_charge_method: billing?.payment_provider_charge_method ?? null,
        amount_check: amountVerdict.state,
        amount_check_detail:
          amountVerdict.state === "match"
            ? `match ${amountVerdict.currency} ${(amountVerdict.amountCents / 100).toFixed(2)}`
            : amountVerdict.detail,
      },
    });
    if (rErr || !rpcResult || (rpcResult as any).ok !== true) {
      throw new Error(`membership return RPC failed: ${rErr?.message ?? "no successful result"}`);
    }

    const { data: intentUpdate, error: intentUpdateError } = await supabaseAdmin
      .from("membership_billing_intents")
      .update({
        status: "completed",
        provider_ref: recurringId,
        recurring_billing_id: recurringId,
      })
      .eq("id", intent.id)
      .select("id")
      .maybeSingle();
    if (intentUpdateError || !intentUpdate) {
      throw new Error(`membership intent completion update failed: ${intentUpdateError?.message ?? "no intent row"}`);
    }

    // Adopt the canonical binding only when the row has none (first
    // activation wins — Issue #5). Never overwrite: a later return must not
    // float the binding to a different subscription.
    if (recurringId) {
      const { error: membershipUpdateError } = await supabaseAdmin
        .from("memberships")
        .update({ recurring_billing_id: recurringId })
        .eq("user_id", intent.user_id)
        .eq("tier", intent.tier)
        .is("recurring_billing_id", null);
      if (membershipUpdateError) {
        throw new Error(`membership recurring id adopt failed: ${membershipUpdateError.message}`);
      }
    }

    try {
      const { sendMembershipReceipt } = await import("@/lib/membership-emails.server");
      await sendMembershipReceipt({
        userId: intent.user_id,
        tier: intent.tier as string,
        eventId,
        isRenewal: false,
      });
    } catch (e) {
      console.warn("[mem-receipt] return send failed", (e as Error)?.message);
    }

    return { ok: true, tier: intent.tier as MembershipTier };
  });

/**
 * Cancel a HitPay recurring subscription on the provider side. Called by
 * `cancelMyAutoRenew` after the DB flip so the customer is not charged
 * again. Idempotent — missing/unknown subscription is treated as success.
 */
export async function hitpayCancelRecurring(recurringBillingId: string): Promise<boolean> {
  // This used to `return false` when HitPay was not configured, and all three
  // callers discarded the return value and answered {ok:true}. So a customer
  // who cancelled auto-renew was told it was done, the DB flipped, HitPay was
  // never told, and the charges continued. Missing configuration is not a
  // quiet "no" — it is the one case where the caller most needs to hear that
  // nothing was cancelled.
  const { apiKey } = assertHitpayReady();
  const res = await fetch(`${hitpayHost()}/v1/recurring-billing/${recurringBillingId}`, {
    method: "DELETE",
    headers: {
      "X-BUSINESS-API-KEY": apiKey,
      "X-Requested-With": "XMLHttpRequest",
    },
  });
  return res.ok || res.status === 404;
}
