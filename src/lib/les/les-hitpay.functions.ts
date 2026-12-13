// LES HitPay checkout (LES-only). Reads the shared HitPay runtime
// (hitpay_settings / env) read-only, creates payment requests whose
// reference_number is the LES order id, and confirms them by polling the
// HitPay API (the redirect alone is never trusted). ILWIR checkout and its
// webhook are untouched; LES attempts are tracked in les_payment_attempts.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const LES_STORE_SLUG = "littleegyptshop";

function resolveLesAppOrigin(): string {
  const configured = process.env.PUBLIC_APP_ORIGIN;
  try {
    if (configured) {
      const h = new URL(configured).hostname;
      if (!h.startsWith("id-preview--") && h !== "localhost" && h !== "127.0.0.1") {
        return configured.replace(/\/$/, "");
      }
    }
  } catch { /* fall through */ }
  return "https://ilwirsports.app";
}



const StartSchema = z.object({
  order_id: z.string().uuid(),
  guest_token: z.string().uuid(),
});

async function loadLesOrder(orderId: string, guestToken: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: order, error } = await supabaseAdmin
    .from("orders")
    .select("id, status, payment_method, total_cents, currency, guest_email, shipping_name, shipping_phone")
    .eq("id", orderId)
    .eq("guest_token", guestToken)
    .eq("store_slug", LES_STORE_SLUG)
    .maybeSingle();
  if (error || !order) throw new Error("Order not found. Please check your orders page.");
  return order;
}

export const startLesHitpayCheckout = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => StartSchema.parse(input))
  .handler(async ({ data }) => {
    const { checkRateLimit } = await import("@/lib/rate-limit.server");
    const rl = checkRateLimit(`les_hitpay:${data.order_id}`, { limit: 10, windowMs: 60_000 });
    if (!rl.ok) throw new Error("Too many attempts. Please try again in a minute.");

    const order = await loadLesOrder(data.order_id, data.guest_token);
    if (order.payment_method === "paid") throw new Error("This order is already paid.");
    if (!Number.isSafeInteger(order.total_cents) || order.total_cents <= 0) {
      throw new Error("This order cannot be paid online.");
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // Reuse an open attempt: never create a second payment page for one.
    const { data: openAttempt } = await supabaseAdmin
      .from("les_payment_attempts")
      .select("id, provider_ref, status")
      .eq("order_id", order.id)
      .eq("status", "creating")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    const { resolveHitpayRuntime } = await import("@/lib/hitpay-runtime.server");
    const { hitpayApiBase } = await import("@/lib/hitpay-mode");
    const { formatHitpayPaymentAmount, getHitpayMinAmountCents } = await import("@/lib/store-currencies");
    const { mode, apiKey } = await resolveHitpayRuntime();

    if (order.total_cents < getHitpayMinAmountCents(order.currency)) {
      throw new Error(`Order total is below the HitPay minimum for ${order.currency}.`);
    }

    if (openAttempt?.provider_ref) {
      const existing = await fetch(`${hitpayApiBase(mode)}/v1/payment-requests/${openAttempt.provider_ref}`, {
        headers: { "X-BUSINESS-API-KEY": apiKey, "X-Requested-With": "XMLHttpRequest" },
        signal: AbortSignal.timeout(15000),
      }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
      if (existing?.status === "pending" && existing?.url) {
        return { url: existing.url as string, payment_request_id: openAttempt.provider_ref, mode };
      }
      await supabaseAdmin.from("les_payment_attempts").update({ status: "stale", updated_at: new Date().toISOString() }).eq("id", openAttempt.id);
    }

    const ref = order.id.slice(0, 8).toUpperCase();
    const origin = resolveLesAppOrigin();
    const redirectUrl = `${origin}/littleegyptshop/orders?ref=${ref}`;

    const { data: attempt, error: attemptError } = await supabaseAdmin
      .from("les_payment_attempts")
      .insert({ order_id: order.id, mode, status: "creating" })
      .select("id")
      .single();
    if (attemptError || !attempt) throw new Error("Payment could not be prepared. Please try again.");

    const response = await fetch(`${hitpayApiBase(mode)}/v1/payment-requests`, {
      method: "POST",
      signal: AbortSignal.timeout(30000),
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "X-BUSINESS-API-KEY": apiKey,
        "X-Requested-With": "XMLHttpRequest",
      },
      body: new URLSearchParams({
        amount: formatHitpayPaymentAmount(order.total_cents, order.currency),
        currency: order.currency,
        reference_number: order.id,
        redirect_url: redirectUrl,
        name: order.shipping_name || "Little Egypt Shop order",
        email: (order.guest_email ?? "").trim().toLowerCase(),
        phone: order.shipping_phone || "",
        purpose: `Little Egypt Shop order #${ref}`.slice(0, 255),
      }),
    });
    const provider = await response.json().catch(() => null);
    if (!response.ok || !provider?.id || !provider?.url) {
      await supabaseAdmin.from("les_payment_attempts").update({ status: "failed", updated_at: new Date().toISOString() }).eq("id", attempt.id);
      throw new Error("Payment provider rejected this request. You were not charged - please retry or choose WhatsApp.");
    }

    await supabaseAdmin.from("les_payment_attempts")
      .update({ provider_ref: provider.id, updated_at: new Date().toISOString() })
      .eq("id", attempt.id);
    // Stamp the environment this order's money was created in. `mode` is the
    // same value resolveHitpayRuntime() gave the attempt row above, so the
    // order and les_payment_attempts cannot disagree about what this was.
    // Without it the row keeps the column default ('sandbox') and a real LES
    // payment files as a test: hidden from revenue, refused a courier.
    await supabaseAdmin.from("orders")
      .update({ payment_method: "hitpay", payment_mode: mode })
      .eq("id", order.id)
      .eq("store_slug", LES_STORE_SLUG);

    return { url: provider.url as string, payment_request_id: provider.id as string, mode };
  });

export const confirmLesHitpayPayment = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => StartSchema.parse(input))
  .handler(async ({ data }) => {
    const { checkRateLimit } = await import("@/lib/rate-limit.server");
    const rl = checkRateLimit(`les_hitpay_confirm:${data.order_id}`, { limit: 20, windowMs: 60_000 });
    if (!rl.ok) throw new Error("Too many attempts. Please try again in a minute.");

    const order = await loadLesOrder(data.order_id, data.guest_token);
    if (order.payment_method === "paid") return { status: "paid" as const };
    if (order.payment_method !== "hitpay" && order.payment_method !== "failed") return { status: order.payment_method as string };

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: attempt } = await supabaseAdmin
      .from("les_payment_attempts")
      .select("id, provider_ref, status")
      .eq("order_id", order.id)
      .not("provider_ref", "is", null)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!attempt?.provider_ref) return { status: "awaiting" as const };

    const { resolveHitpayRuntime } = await import("@/lib/hitpay-runtime.server");
    const { hitpayApiBase } = await import("@/lib/hitpay-mode");
    const { mode, apiKey } = await resolveHitpayRuntime();
    const provider = await fetch(`${hitpayApiBase(mode)}/v1/payment-requests/${attempt.provider_ref}`, {
      headers: { "X-BUSINESS-API-KEY": apiKey, "X-Requested-With": "XMLHttpRequest" },
      signal: AbortSignal.timeout(15000),
    }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    if (!provider?.status) return { status: "awaiting" as const };

    const now = new Date().toISOString();
    if (provider.status === "completed") {
      // Idempotent: only transition rows that are not already paid.
      await supabaseAdmin.from("orders")
        .update({ payment_method: "paid" })
        .eq("id", order.id)
        .eq("store_slug", LES_STORE_SLUG)
        .neq("payment_method", "paid");
      await supabaseAdmin.from("les_payment_attempts").update({ status: "completed", updated_at: now }).eq("id", attempt.id);
      return { status: "paid" as const };
    }
    if (provider.status === "failed") {
      await supabaseAdmin.from("orders")
        .update({ payment_method: "failed" })
        .eq("id", order.id)
        .eq("store_slug", LES_STORE_SLUG)
        .eq("payment_method", "hitpay");
      await supabaseAdmin.from("les_payment_attempts").update({ status: "failed", updated_at: now }).eq("id", attempt.id);
      return { status: "failed" as const };
    }
    return { status: "awaiting" as const };
  });
