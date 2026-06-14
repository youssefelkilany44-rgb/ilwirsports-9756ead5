/**
 * MEM-2 — Membership billing server functions.
 *
 * Two paths:
 *  1. HitPay recurring → `startMembershipCheckout` creates a billing intent and
 *     a HitPay payment-request, returns the checkout URL. The webhook at
 *     `/api/public/webhooks/hitpay` matches `reference_number = "mem_<intentId>"`
 *     and calls `apply_membership_event` to upsert the membership row.
 *  2. DuitNow manual → `submitMembershipDuitnowReceipt` creates an intent
 *     with provider='manual', status='pending'; an admin approves it via
 *     `approveMembershipIntent`, which calls `apply_membership_event` to
 *     activate the membership.
 *
 * Idempotency lives in the SECURITY DEFINER RPC (unique provider_ref/event_id).
 * Downgrades never delete history — `process_membership_grace` flips past_due
 * → cancelled after period_end, and the tier resolver treats anything not
 * `active && period_end > now` as `free`.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { MembershipTier } from "@/lib/membership-perks";

const CYCLE = z.enum(["monthly", "yearly"]);
const PAID_TIER = z.enum(["plus", "pro", "elite"]);

function hitpayBase(): string {
  const mode = (process.env.HITPAY_MODE ?? "sandbox").toLowerCase();
  return mode === "live"
    ? "https://api.hit-pay.com/v1/payment-requests"
    : "https://api.sandbox.hit-pay.com/v1/payment-requests";
}

function appOrigin(): string {
  return (
    process.env.PUBLIC_APP_ORIGIN ||
    `https://id-preview--${process.env.VITE_SUPABASE_PROJECT_ID ?? ""}.lovable.app`
  );
}

export const startMembershipCheckout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { tier: "plus" | "pro" | "elite"; cycle: "monthly" | "yearly" }) =>
    z.object({ tier: PAID_TIER, cycle: CYCLE }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { userId } = context as any;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // Load price + currency from tier catalog
    const { data: tierRow, error: tErr } = await supabaseAdmin
      .from("membership_tiers")
      .select("price_monthly_cents, price_yearly_cents, currency, active")
      .eq("tier", data.tier)
      .maybeSingle();
    if (tErr) throw new Error(tErr.message);
    if (!tierRow || !tierRow.active) throw new Error("Tier not available");

    const amountCents =
      data.cycle === "yearly"
        ? tierRow.price_yearly_cents
        : tierRow.price_monthly_cents;
    if (!amountCents || amountCents <= 0) throw new Error("Invalid tier price");

    // Create intent
    const { data: intent, error: iErr } = await supabaseAdmin
      .from("membership_billing_intents")
      .insert({
        user_id: userId,
        tier: data.tier,
        cycle: data.cycle,
        provider: "hitpay",
        amount_cents: amountCents,
        currency: tierRow.currency ?? "MYR",
        status: "pending",
      })
      .select("id")
      .single();
    if (iErr) throw new Error(iErr.message);

    const apiKey = process.env.HITPAY_API_KEY;
    if (!apiKey) throw new Error("HitPay is not configured");

    const origin = appOrigin();
    const referenceNumber = `mem_${intent.id}`;

    const body = new URLSearchParams({
      amount: (amountCents / 100).toFixed(2),
      currency: tierRow.currency ?? "MYR",
      reference_number: referenceNumber,
      redirect_url: `${origin}/membership/success?intent=${intent.id}`,
      webhook: `${origin}/api/public/webhooks/hitpay`,
      name: `ILWIR ${data.tier.toUpperCase()} (${data.cycle})`,
      email: "",
    });

    const res = await fetch(hitpayBase(), {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "X-BUSINESS-API-KEY": apiKey,
        "X-Requested-With": "XMLHttpRequest",
      },
      body,
    });
    const json: any = await res.json();
    if (!res.ok) {
      await supabaseAdmin
        .from("membership_billing_intents")
        .update({ status: "failed" })
        .eq("id", intent.id);
      throw new Error(json?.message || "Failed to start membership checkout");
    }

    await supabaseAdmin
      .from("membership_billing_intents")
      .update({ provider_ref: json.id as string, checkout_url: json.url as string })
      .eq("id", intent.id);

    return {
      intent_id: intent.id as string,
      url: json.url as string,
      provider_ref: json.id as string,
    };
  });

export const submitMembershipDuitnowReceipt = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (d: { tier: "plus" | "pro" | "elite"; cycle: "yearly"; receipt_ref?: string }) =>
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
  .inputValidator((d: { intent_id: string }) =>
    z.object({ intent_id: z.string().uuid() }).parse(d),
  )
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

    const eventId = `manual:${intent.id}`;
    const { error: rErr } = await supabaseAdmin.rpc("apply_membership_event", {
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
    if (rErr) throw new Error(rErr.message);

    await supabaseAdmin
      .from("membership_billing_intents")
      .update({ status: "completed" })
      .eq("id", intent.id);

    return { ok: true };
  });
