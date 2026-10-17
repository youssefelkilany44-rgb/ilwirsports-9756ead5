import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { sendTransactionalEmailServer, type SendResult } from "@/lib/email/send.server";
import { handleGuestOrderPaid, sendMemberOrderReceipt } from "@/lib/guest-account.server";
import { ADMIN_AUTHORITY_ROLES } from "@/lib/admin-authority-roles";

type PaidDeliveryJob = {
  id: string;
  order_id: string;
  kind: "merchant_email" | "buyer_receipt";
  recipient_user_id: string | null;
  attempts: number;
  lease_id: string;
};

type PaidOrder = {
  id: string;
  status: string;
  user_id: string | null;
  guest_email: string | null;
  guest_token: string | null;
  guest_expires_at: string | null;
  shipping_name: string | null;
  total_cents: number;
  currency: string;
  payment_mode: string | null;
  commerce_quote: { quote_hash?: unknown; grand_total_cents?: unknown; currency?: unknown } | null;
};

type PaidPayment = {
  id: string;
  provider: string;
  provider_ref: string | null;
  amount_cents: number;
  currency: string;
};

const PAID_ORDER_STATUSES = new Set([
  "paid", "packed", "shipped", "delivered", "refund_requested", "refunded",
]);
// A refunded payment was captured and provider-verified before its status changed.
const CAPTURED_PAYMENT_STATUSES = ["succeeded", "refunded"] as const;

export async function resolvePaidOrder(db: SupabaseClient, orderId: string): Promise<{
  order: PaidOrder;
  payment: PaidPayment;
}> {
  const { data: order, error: orderError } = await db.from("orders")
    .select("id,status,user_id,guest_email,guest_token,guest_expires_at,shipping_name,total_cents,currency,payment_mode,commerce_quote")
    .eq("id", orderId).maybeSingle();
  if (orderError || !order || !PAID_ORDER_STATUSES.has(String(order.status))) {
    throw new Error("store_paid_order_unavailable");
  }
  const { data: payments, error: paymentError } = await db.from("payments")
    .select("id,provider,provider_ref,amount_cents,currency")
    .eq("order_id", orderId).in("status", [...CAPTURED_PAYMENT_STATUSES]).limit(2);
  if (paymentError) throw new Error("store_paid_payment_unavailable");
  if (!payments || payments.length === 0) {
    // D-276: orders.status alone is NOT proof of payment. Every authoritative
    // path (HitPay webhook, DuitNow approval) records the captured payment
    // BEFORE it flips the order, so a paid order whose payment row is still
    // pending was moved by a non-authoritative path (e.g. the sandbox order
    // simulator). Name that state explicitly; never send a receipt for it.
    throw new Error("store_paid_payment_not_captured");
  }
  if (payments.length !== 1) throw new Error("store_paid_payment_unavailable");
  const payment = payments[0] as PaidPayment;
  if (!["hitpay", "duitnow"].includes(payment.provider) || !payment.provider_ref?.trim() ||
      !Number.isInteger(order.total_cents) || order.total_cents < 0 ||
      payment.amount_cents !== order.total_cents || payment.currency !== order.currency) {
    throw new Error("store_paid_payment_mismatch");
  }
  if (payment.provider === "hitpay") {
    const quote = (order as PaidOrder).commerce_quote;
    const mode = (order as PaidOrder).payment_mode;
    if ((mode !== "sandbox" && mode !== "live") ||
        typeof quote?.quote_hash !== "string" || !quote.quote_hash ||
        quote.grand_total_cents !== order.total_cents || quote.currency !== order.currency) {
      throw new Error("store_paid_attempt_mismatch");
    }
    const { data: attempt, error: attemptError } = await db.from("store_payment_attempts")
      .select("state,provider_ref,payment_id,quote_hash")
      .eq("order_id", orderId).eq("mode", mode).maybeSingle();
    if (attemptError) throw new Error("store_paid_attempt_unavailable");
    if (!attempt || attempt.state !== "ready" || attempt.provider_ref !== payment.provider_ref ||
        attempt.payment_id !== payment.id || attempt.quote_hash !== quote.quote_hash) {
      throw new Error("store_paid_attempt_mismatch");
    }
  }
  return { order: order as PaidOrder, payment };
}

async function sendMerchantEmail(db: SupabaseClient, job: PaidDeliveryJob,
  order: PaidOrder, payment: PaidPayment): Promise<SendResult> {
  if (!job.recipient_user_id) throw new Error("store_paid_recipient_missing");
  const { data: roles, error: roleError } = await db.from("user_roles")
    .select("role").eq("user_id", job.recipient_user_id)
    .in("role", ADMIN_AUTHORITY_ROLES).limit(1);
  if (roleError) throw new Error("store_paid_role_unavailable");
  if (!roles?.length) return { sent: false, reason: "recipient_role_changed" };
  const { data, error } = await supabaseAdmin.auth.admin.getUserById(job.recipient_user_id);
  if (error || !data.user?.email) throw new Error("store_paid_recipient_email_unavailable");

  const manual = payment.provider === "duitnow";
  const who = order.shipping_name || (order.guest_email ? "a guest" : "a member");
  let title = manual ? "Order paid" : "New sale 🛒";
  let body = manual
    ? "A DuitNow receipt was approved. Open the order to fulfil it."
    : `${order.currency} ${(order.total_cents / 100).toFixed(2)} order paid by ${who}.`;
  if (order.status === "refund_requested") {
    title = "Paid order - refund requested";
    body = `${order.currency} ${(order.total_cents / 100).toFixed(2)} order paid by ${who}; refund requested.`;
  } else if (order.status === "refunded") {
    title = "Order refunded";
    body = `${order.currency} ${(order.total_cents / 100).toFixed(2)} paid order for ${who} was refunded.`;
  }
  return sendTransactionalEmailServer({
    templateName: "event-notification",
    recipientEmail: data.user.email,
    idempotencyKey: `admin_store_sale:${order.id}:email:${job.recipient_user_id}`,
    templateData: {
      title,
      body,
      url: `https://ilwirsports.app/admin/orders/${order.id}`,
    },
  });
}

async function sendBuyerReceipt(order: PaidOrder): Promise<SendResult> {
  if (order.guest_email) {
    const result = await handleGuestOrderPaid({
      orderId: order.id,
      guestEmail: order.guest_email,
      guestToken: order.guest_token ?? "",
      guestExpiresAt: order.guest_expires_at,
      shippingName: order.shipping_name,
      totalCents: order.total_cents,
      currency: order.currency,
    });
    if (!result.receipt.sent) return result.receipt;
    if (!result.welcome.sent) {
      return { sent: false, reason: result.welcome.reason === "suppressed"
        ? "guest_welcome_suppressed_after_receipt"
        : "guest_welcome_unavailable_after_receipt" };
    }
    return result.welcome;
  }
  if (order.user_id) {
    return sendMemberOrderReceipt({
      userId: order.user_id,
      orderId: order.id,
      shippingName: order.shipping_name,
      totalCents: order.total_cents,
      currency: order.currency,
    });
  }
  return { sent: false, reason: "buyer_contact_missing" };
}

/** Called by the existing authenticated push-dispatch cron, independently of FCM. */
export async function dispatchStorePaidDeliveries(): Promise<number> {
  const db: SupabaseClient = supabaseAdmin;
  const { data: jobs, error } = await db.rpc("claim_store_paid_deliveries");
  if (error) throw new Error(`store_paid_claim_failed:${error.code ?? "database"}`);
  let accepted = 0;
  for (const job of (jobs ?? []) as PaidDeliveryJob[]) {
    async function save(patch: Record<string, unknown>) {
      const result = await db.from("store_paid_delivery_jobs")
        .update(patch).eq("id", job.id).eq("lease_id", job.lease_id)
        .eq("status", "sending").gt("lease_until", new Date().toISOString())
        .select("id").maybeSingle();
      if (result.error || !result.data) throw new Error("store_paid_lease_or_write_failed");
    }
    try {
      const { order, payment } = await resolvePaidOrder(db, job.order_id);
      const result = await (job.kind === "merchant_email"
        ? sendMerchantEmail(db, job, order, payment)
        : sendBuyerReceipt(order));
      if (!result.sent) {
        if (["suppressed", "recipient_role_changed", "buyer_contact_missing",
          "guest_welcome_suppressed_after_receipt"].includes(result.reason)) {
          await save({ status: "suppressed", last_error: result.reason });
          continue;
        }
        throw new Error(result.reason === "guest_welcome_unavailable_after_receipt"
          ? "store_paid_guest_welcome_unavailable_after_receipt" : "store_paid_email_send_failed");
      }
      await save({ status: "accepted", last_error: null });
      accepted++;
    } catch (failure) {
      // A lost lease (or failed write) on one job must not abort the batch:
      // the job returns to the queue when its lease expires.
      try {
        await save({
          status: job.attempts >= 5 ? "failed" : "queued",
          next_attempt_at: new Date(Date.now() + 60_000 * 2 ** job.attempts).toISOString(),
          last_error: failure instanceof Error && /^store_paid_/.test(failure.message)
            ? failure.message : "store_paid_dispatch_failed",
        });
      } catch (saveFailure) {
        console.warn("[store-paid-delivery] failure state not saved", job.id,
          saveFailure instanceof Error ? saveFailure.message : String(saveFailure));
      }
    }
  }
  return accepted;
}
