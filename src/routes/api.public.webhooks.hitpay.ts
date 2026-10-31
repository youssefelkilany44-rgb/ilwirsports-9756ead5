import { createFileRoute } from "@tanstack/react-router";
import { parseMajorUnitsToCents } from "@/lib/provider-amount-check";
import { logPaymentAudit } from "@/lib/payment-audit.server";
import { verifyProviderAmount } from "@/lib/provider-amount-check";
import { createHash, createHmac, timingSafeEqual } from "crypto";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  recordHitpayWebhookEvent,
  releaseHitpayWebhookEvent,
  hitpayDedupeEventType,
} from "@/lib/hitpay-idempotency.server";
import { webhookDeliveryMode } from "@/lib/hitpay-mode";
import {
  resolveEventWebhookSaltCandidates,
  resolveHitpayCurrentMode,
  resolveWebhookSaltCandidates,
} from "@/lib/hitpay-runtime.server";
import { orderPaymentMode } from "@/lib/payment-mode";
import { advanceHitpayRefundSnapshot } from "@/lib/refund/hitpay-snapshot.server";
import { resolveStorePaidDeliveryOutboxOwnership } from "@/lib/store-paid-delivery-contract";
import {
  paidTransitionStatusPredicate,
  resolvePaidOrderCasMiss,
} from "@/lib/order-paid-transition";
// (ENTRY_TAG_* kinds describe order_entitlements rows; the webhook never
// parses orders.notes — see the competition-entitlement block.)

// HitPay HMAC: SHA256 over key=value sorted alphabetically (excluding hmac field), key = salt
export function verifyHmac(payload: Record<string, string>, salt: string | null | undefined): boolean {
  // Fail closed: an empty, missing, or non-string salt must never verify.
  // resolveWebhookSalts already drops empty values, so reaching here with one
  // means misconfiguration — and createHmac with an empty key still computes
  // a deterministic digest, which must be refused outright, never compared.
  if (typeof salt !== "string" || salt.length === 0) return false;
  const sig = payload.hmac;
  if (!sig) return false;
  const keys = Object.keys(payload)
    .filter((k) => k !== "hmac")
    .sort();
  const src = keys.map((k) => `${k}${payload[k]}`).join("");
  const expected = createHmac("sha256", salt).update(src).digest("hex");
  try {
    return (
      sig.length === expected.length && timingSafeEqual(Buffer.from(sig), Buffer.from(expected))
    );
  } catch {
    return false;
  }
}

// HitPay Header HMAC: SHA256 over raw request body, key = salt (for JSON event webhooks)
export function verifyHeaderHmac(rawBody: string, headerSig: string | null | undefined, salt: string | null | undefined): boolean {
  // Fail closed on the salt before anything else: see verifyHmac.
  if (typeof salt !== "string" || salt.length === 0) return false;
  if (!headerSig) return false;
  const cleanSig = headerSig.trim().toLowerCase();
  const expected = createHmac("sha256", salt).update(rawBody).digest("hex").toLowerCase();
  try {
    return (
      cleanSig.length === expected.length && timingSafeEqual(Buffer.from(cleanSig), Buffer.from(expected))
    );
  } catch {
    return false;
  }
}

/**
 * Statuses from which an order can no longer be fulfilled by a webhook. A
 * successful payment arriving here is a real payment against a dead order and
 * needs a human decision, not a retry.
 */
const CLOSED_ORDER_STATUSES = new Set(["cancelled", "abandoned", "failed", "refunded"]);

/**
 * Orders that already hold the customer's money (or moved past it into
 * fulfilment) must never be overwritten by a late or out-of-order delivery. A
 * `failed` event arriving after fulfilment — or a retried `completed` after
 * shipping — describes an older event, not the current truth. Both guards
 * below compare-and-swap on a fresh status read: an already-settled order
 * answers 200 without a single write.
 */
const FULFILLED_ORDER_STATUSES = new Set(["paid", "packed", "shipped", "delivered"]);
/** Fulfilled states plus refunded: nothing may move these back to pending/failed. */
const DOWNGRADE_PROTECTED_STATUSES = new Set([...FULFILLED_ORDER_STATUSES, "refunded"]);

/**
 * Which environment a verified delivery was signed in, read off the NAME of
 * the salt that verified it — never the value. The shared HITPAY_SALT predates
 * the mode-specific salts and could belong to either side, so it answers
 * "unknown" and skips the mode check: single-pair deployments behave exactly
 * as before, and only an unambiguous cross-mode delivery is ever refused.
 */
// Mode binding lives in hitpay-mode.ts so checkout, refunds and this handler
// all read the shared HITPAY_SALT the same way: as the current mode's salt,
// never as "unknown" (which used to switch the mode check off entirely).
const deliveryModeFromSalt = (saltName: string | null) => webhookDeliveryMode(saltName);

const RECOGNIZED_STORE_TOPICS = new Set([
  "completed",
  "succeeded",
  "failed",
  "pending",
  "payment.created",
  "payment.succeeded",
  "payment.failed",
  "charge.succeeded",
  "charge.failed",
  // HitPay charge.updated carries refund notifications; the body's status
  // field distinguishes full vs partial refund. Also recognise terminal
  // non-success states so they are processed (mapped to failed/refunded)
  // rather than silently ignored as unknown topics.
  "refunded",
  "partially_refunded",
  "cancelled",
  "canceled",
  "expired",
]);

const RECOGNIZED_MEMBERSHIP_TOPICS = new Set([
  "completed",
  "succeeded",
  "charged",
  "active",
  "failed",
  "past_due",
  "cancelled",
  "canceled",
  "expired",
]);

/** Club-membership rows carry UUID primary keys, and submitClubMembershipPayment
 * stores that id as the HitPay reference_number. A non-UUID reference can
 * never name a club row, so it skips the club branch (and its query)
 * entirely — store order references are free-form text. */
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function logEvent(row: {
  event_type?: string | null;
  order_id?: string | null;
  payment_id?: string | null;
  signature_valid?: boolean | null;
  http_status: number;
  payload: any;
  error?: string | null;
}, required = false) {
  try {
    const uuid = (value: string | null | undefined) =>
      value && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
        ? value : null;
    const { error } = await supabaseAdmin.from("webhook_events").insert({
      provider: "hitpay",
      event_type: row.event_type ?? null,
      order_id: uuid(row.order_id),
      payment_id: uuid(row.payment_id),
      signature_valid: row.signature_valid ?? null,
      http_status: row.http_status,
      payload: row.payload ?? null,
      error: row.error ?? null,
    });
    if (error) throw new Error(error.message);
  } catch (e) {
    if (required) throw e;
    console.warn("[hitpay] webhook_events insert failed", (e as Error).message);
  }
}

// A reconciliation acknowledgement stops provider retries. It therefore needs
// a durable operator-visible record, not a best-effort session-payment audit.
async function acknowledgeReconciliation(
  row: Parameters<typeof logEvent>[0],
  message: string,
  dedupeKey: string | null,
  eventType: string | null,
) {
  // The dedupe claim protects a COMPLETED fulfilment. This path completed
  // nothing: the delivery was parked for a human because of an amount
  // mismatch, a closed order or an environment mismatch. Holding the claim
  // would make every later redelivery — including the legitimate one that
  // arrives after the operator fixes the order — answer "duplicate ignored"
  // and vanish. So the claim is always released here; the durable
  // reconciliation row, not the claim, is what records that this happened.
  const release = async () => {
    if (dedupeKey && eventType) {
      await releaseDedupeClaim(dedupeKey, eventType, row.order_id ?? null, row.payload ?? null);
    }
  };
  try {
    await logEvent(row, true);
    await release();
    return new Response(message, { status: 200 });
  } catch {
    await release();
    return new Response("Reconciliation record unavailable", { status: 500 });
  }
}

// One recorder, shared with every other path that takes or stops money. This
// was defined here; the membership cancel path needed the same durable trace,
// and two recorders writing one table is how they drift apart.
const logAudit = (row: Parameters<typeof logPaymentAudit>[0]) =>
  logPaymentAudit({
    ...row,
    subject_type: "commerce_webhook",
    provider_reference: row.provider_reference ?? row.payment_id ?? null,
    payment_id: null,
  });

async function releaseDedupeClaim(
  paymentRequestId: string,
  eventType: string,
  orderId: string | null,
  payload: unknown,
) {
  const result = await releaseHitpayWebhookEvent(supabaseAdmin as any, {
    paymentRequestId,
    eventType,
  });
  if (!result.released) {
    await logEvent({
      event_type: eventType,
      order_id: orderId,
      payment_id: paymentRequestId,
      signature_valid: true,
      http_status: 500,
      payload,
      error: `dedupe_claim_release_failed: ${result.error ?? "unknown error"}`,
    });
  }
  return result;
}

/** Hard cap on an (unauthenticated) webhook body. HitPay payloads are a few KB. */
const MAX_WEBHOOK_BODY_BYTES = 64 * 1024;

async function reportWebhookError(message: string, context: Record<string, unknown>) {
  try {
    const { reportServerError } = await import("@/lib/error-reporter.server");
    await reportServerError({ source: "webhooks.hitpay", message, route: "/api/public/webhooks/hitpay", context });
  } catch {
    console.warn("[hitpay] error report failed", message);
  }
}

/**
 * Admin FCM/in-app fan-out has no durable outbox (the store paid-delivery
 * outbox only owns email kinds). notifyAdmins never throws and reports
 * `delivered`; retry once with the same dedupe key, then make the loss visible.
 */
async function notifyAdminsWithRetry(args: Parameters<typeof import("@/lib/notify-admins.server").notifyAdmins>[0]) {
  const { notifyAdmins } = await import("@/lib/notify-admins.server");
  let result = await notifyAdmins(args);
  if (result.admins > 0 && !result.delivered) result = await notifyAdmins(args);
  if (result.admins > 0 && !result.delivered) {
    await reportWebhookError(`admin notification not delivered after retry: ${args.dedupeKey}`, { event: args.event ?? null });
  }
  return result;
}

/**
 * MONEY-02: a verified capture landed on an order that is already closed
 * (reservation expired / swept). Record the capture on the payment ledger so
 * the admin refund path can find it, and tell an admin a decision is owed.
 * Only a payment row bound to this exact provider reference and amount moves.
 */
async function recordPaidAfterClose(
  orderId: string,
  providerRef: string | null,
  payload: Record<string, string>,
  closedStatus: string,
) {
  try {
    const { data: payment, error } = await supabaseAdmin
      .from("payments")
      .select("id, status, provider_ref, amount_cents, currency")
      .eq("order_id", orderId)
      .eq("provider", "hitpay")
      .maybeSingle();
    if (error) throw new Error(`payment lookup: ${error.message}`);
    const bound = !!payment && !!providerRef &&
      String(payment.provider_ref ?? "").trim() === providerRef &&
      verifyProviderAmount(payload, {
        total_cents: Number(payment.amount_cents),
        currency: String(payment.currency ?? ""),
      }).state === "match";
    if (bound && (payment!.status === "pending" || payment!.status === "failed")) {
      const { data: updated, error: updateError } = await supabaseAdmin
        .from("payments")
        .update({ status: "succeeded" })
        .eq("id", payment!.id)
        .eq("status", payment!.status)
        .select("id")
        .maybeSingle();
      if (updateError || !updated) throw new Error(`payment capture record: ${updateError?.message ?? "no row"}`);
      await logAudit({
        payment_id: payment!.id,
        action: "webhook_paid_after_close_captured",
        previous_status: payment!.status,
        new_status: "succeeded",
        reason: `order ${orderId}: verified capture on a '${closedStatus}' order ref=${providerRef}`,
      });
    } else if (!bound) {
      await reportWebhookError(`paid_after_close capture not bound to payment row for order ${orderId}`, { order_id: orderId });
    }
  } catch (e) {
    await reportNonFatal("paid_after_close_capture", orderId, e);
  }
  try {
    await notifyAdminsWithRetry({
      title: "Paid after reservation expired — refund or reinstate",
      body: `Order ${orderId.slice(0, 8)} was paid after it closed ('${closedStatus}'). Refund or reinstate it.`,
      url: `/admin/orders/${orderId}`,
      event: "admin_paid_after_close",
      source: "webhooks.hitpay",
      dedupeKey: `admin_paid_after_close:${orderId}`,
      alsoEmail: true,
    });
  } catch (e) {
    await reportNonFatal("admin_paid_after_close_notify", orderId, e);
  }
}

/** A duplicate RPC result is only success if the entitlement is actually live. */
async function membershipEntitlementLive(userId: string, tier: string): Promise<boolean> {
  const { data, error } = await supabaseAdmin
    .from("memberships")
    .select("status, period_end")
    .eq("user_id", userId)
    .eq("tier", tier as any)
    .maybeSingle();
  if (error) throw new Error(`membership entitlement lookup failed: ${error.message}`);
  return !!data && data.status === "active" && !!data.period_end && Date.parse(String(data.period_end)) > Date.now();
}

/**
 * A background step failed, and the paid order must survive it — but nobody may
 * have to read a server log to find out.
 *
 * Every one of these steps was `catch { console.warn(...) }` and nothing else.
 * A customer whose receipt email throws has paid, been fulfilled, and been told
 * nothing; the owner whose sale notification throws never learns there was a
 * sale. On a Worker, that console line is the only trace and it is gone by
 * morning. The order still commits — that part was right — but the failure is
 * now a row somebody can query.
 */
async function reportNonFatal(step: string, orderId: string | null, error: unknown, eventType: string | null = null) {
  const message = error instanceof Error ? error.message : String(error);
  console.warn(`[hitpay] ${step} failed`, message);
  await logAudit({
    payment_id: null,
    order_id: orderId,
    action: `webhook_step_failed:${step}`,
    reason: `order ${orderId ?? "unknown"}: ${message}`.slice(0, 500),
  });
  // payment_audit_logs.payment_id is NOT NULL with an FK to participant_payments
  // and actor_id is NOT NULL — neither holds for a commerce webhook (a HitPay
  // payment_request_id is not a participant_payments id, and the actor is the
  // system). Those inserts fail in production, which would leave this step
  // console-only. The webhook ledger accepts commerce references, so mirror the
  // failure there: still best-effort (the recorders stay console-only), but
  // queryable in webhook-logs next to every other delivery for this order.
  // Deliberately NOT a reconciliation-card prefix: a failed receipt email on an
  // otherwise fulfilled order is not stranded money.
  await logEvent({
    event_type: eventType,
    order_id: orderId,
    payment_id: null,
    signature_valid: true,
    http_status: 200,
    payload: null,
    error: `step_failed:${step}: order ${orderId ?? "unknown"}: ${message}`.slice(0, 500),
  });
}

async function deliverPaidStoreMessages(orderId: string, order: Record<string, any>, eventType: string | null, replay = false) {
  let outboxOwnership = resolveStorePaidDeliveryOutboxOwnership({
    data: null,
    error: { code: "lookup_unavailable" },
  });
  try {
    // This table belongs to the unapplied outbox migration and is absent from
    // generated target-schema types; keep the cast at this server boundary.
    const lookup = await supabaseAdmin.from("store_paid_delivery_jobs" as any)
      .select("kind")
      .eq("order_id", orderId)
      .in("kind", ["merchant_email", "buyer_receipt"]);
    outboxOwnership = resolveStorePaidDeliveryOutboxOwnership({
      data: lookup.data as { kind: string }[] | null,
      error: lookup.error,
    });
    if (outboxOwnership.lookupFailed) {
      try {
        await reportNonFatal("paid_delivery_outbox_lookup", orderId, lookup.error, eventType);
      } catch {
        // Failure telemetry is best-effort and must not interrupt a paid order.
      }
    }
  } catch (error) {
    try {
      await reportNonFatal("paid_delivery_outbox_lookup", orderId, error, eventType);
    } catch {
      // Failure telemetry is best-effort and must not interrupt a paid order.
    }
  }

  try {
    const cents = Number(order.total_cents ?? 0);
    const currency = String(order.currency ?? "MYR");
    const who = order.shipping_name || (order.guest_email ? "a guest" : "a member");
    await notifyAdminsWithRetry({
      title: "New sale 🛒",
      body: `${currency} ${(cents / 100).toFixed(2)} order paid by ${who}.`,
      url: `/admin/orders/${orderId}`,
      event: "admin_store_sale",
      source: "webhooks.hitpay",
      dedupeKey: `admin_store_sale:${orderId}`,
      alsoEmail: !outboxOwnership.merchantEmailOwned,
    });
  } catch (e) {
    await reportNonFatal("admin_sale_notify", orderId, e, eventType);
  }

  // Durable job rows own only the corresponding email. An absent row keeps
  // historical paid orders on the legacy replay path.
  if (outboxOwnership.buyerReceiptOwned) return;

  // A guest order may have gained a user_id after the first delivery. Its
  // original guest receipt and welcome keys still belong to that order.
  if (order.guest_email && (replay || !order.user_id)) {
    try {
      const { handleGuestOrderPaid } = await import("@/lib/guest-account.server");
      await handleGuestOrderPaid({
        orderId,
        guestEmail: String(order.guest_email),
        guestToken: String(order.guest_token ?? ""),
        guestExpiresAt: order.guest_expires_at ?? null,
        shippingName: order.shipping_name ?? null,
        totalCents: order.total_cents,
        currency: order.currency ?? "MYR",
      });
    } catch (e) {
      await reportNonFatal("guest_account_and_receipt_email", orderId, e, eventType);
    }
  } else if (order.user_id) {
    try {
      const { sendMemberOrderReceipt } = await import("@/lib/guest-account.server");
      await sendMemberOrderReceipt({
        userId: order.user_id as string,
        orderId,
        shippingName: order.shipping_name ?? null,
        totalCents: order.total_cents,
        currency: order.currency ?? "MYR",
      });
    } catch (e) {
      await reportNonFatal("member_receipt_email", orderId, e, eventType);
    }
  }
}

async function replayPaidStoreMessages(
  orderId: string | null,
  providerRef: string | null,
  payload: Record<string, string>,
  verifiedWith: string | null,
  eventType: string | null,
) {
  if (!orderId || !providerRef || (eventType !== "completed" && eventType !== "succeeded")) return;
  const { data: order, error: orderError } = await supabaseAdmin
    .from("orders")
    .select("id, status, user_id, guest_email, guest_token, guest_expires_at, shipping_name, total_cents, currency, payment_mode")
    .eq("id", orderId)
    .maybeSingle();
  if (orderError) throw new Error(`paid-message replay order lookup: ${orderError.message}`);
  if (!order || !FULFILLED_ORDER_STATUSES.has(String(order.status))) return;

  const { data: payment, error: paymentError } = await supabaseAdmin
    .from("payments")
    .select("status, provider_ref, amount_cents, currency")
    .eq("order_id", orderId)
    .eq("provider", "hitpay")
    .maybeSingle();
  if (paymentError) throw new Error(`paid-message replay payment lookup: ${paymentError.message}`);
  if (!payment || payment.status !== "succeeded" || payment.provider_ref !== providerRef) return;
  if (verifyProviderAmount(payload, order as any).state !== "match") return;
  if (verifyProviderAmount(payload, {
    total_cents: Number(payment.amount_cents),
    currency: String(payment.currency ?? ""),
  }).state !== "match") return;
  const orderMode = orderPaymentMode(order as { payment_mode?: string | null });
  const deliveryMode = deliveryModeFromSalt(verifiedWith);
  if (orderMode !== "unknown" && deliveryMode !== "unknown" && orderMode !== deliveryMode) return;

  await deliverPaidStoreMessages(orderId, order as Record<string, any>, eventType, true);
}

export const Route = createFileRoute("/api/public/webhooks/hitpay")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        // The salt must be resolved the SAME way checkout resolves its
        // credentials, or the sandbox->live cutover silently breaks fulfilment.
        //
        // C2-05: resolveWebhookSaltCandidates puts the owner's Vault salts first,
        // then the env salts in the order hitpay-mode defines. The old handler
        // read process.env.HITPAY_SALT directly. So the moment the owner adds
        // mode-specific variables and flips to live, one of two things happens:
        // HITPAY_SALT is still the sandbox value and every live signature fails
        // verification, or HITPAY_SALT is gone and every webhook returns 500
        // "Not configured". Either way HitPay reports delivered, the money is
        // taken, and every order sits at pending — the outage this app has
        // already lived through once.
        //
        // Both candidates are tried because a webhook for an order created
        // before the cutover can arrive after it. A signature valid under
        // either of the merchant's own salts is authentic; it does not decide
        // anything about the order, whose payment_mode is enforced separately
        // and cannot be switched (see finalize/attempt guards).
        const salts = await resolveWebhookSaltCandidates();
        if (salts.length === 0) {
          await logEvent({
            http_status: 500,
            payload: null,
            error: "no HitPay salt configured (HITPAY_SALT / HITPAY_SANDBOX_SALT / HITPAY_LIVE_SALT)",
          });
          return new Response("Not configured", { status: 500 });
        }

        // Parse fail-closed: a malformed or non-object body must never escape
        // as an unhandled exception (500). Live traffic includes retries and
        // intermediary proxies; reject cleanly with 400 so HitPay's retry
        // schedule handles redelivery instead of our error budget.
        const ct = request.headers.get("content-type") || "";
        const headerSig =
          request.headers.get("hitpay-signature") ||
          request.headers.get("x-hitpay-signature") ||
          request.headers.get("x-signature") ||
          null;

        const declaredLength = Number(request.headers.get("content-length") ?? "");
        if (Number.isFinite(declaredLength) && declaredLength > MAX_WEBHOOK_BODY_BYTES) {
          return new Response("Payload too large", { status: 413 });
        }
        let rawBody = "";
        let payload: Record<string, string> = {};
        try {
          rawBody = await request.text();
          if (new TextEncoder().encode(rawBody).length > MAX_WEBHOOK_BODY_BYTES) {
            return new Response("Payload too large", { status: 413 });
          }
          if (ct.includes("application/json")) {
            const parsed = JSON.parse(rawBody || "{}");
            if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
              throw new Error("payload_not_object");
            }
            for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
              payload[k] =
                v === null || v === undefined
                  ? ""
                  : typeof v === "object"
                    ? JSON.stringify(v)
                    : String(v);
            }
          } else {
            const form = new URLSearchParams(rawBody);
            form.forEach((v, k) => {
              payload[k] = String(v);
            });
          }
        } catch (e) {
          await logEvent({
            http_status: 400,
            payload: null,
            error: `payload_parse_failed: ${(e as Error).message}`,
          });
          return new Response("Bad request", { status: 400 });
        }

        // Dual verification path (Spec 011 T002):
        // Path A: Form / JSON delivery with payload.hmac (sorted key concat HMAC)
        // Path B: JSON delivery with signature header (raw body HMAC)
        const isHeaderDelivery = Boolean(headerSig && ct.includes("application/json"));
        let validHeader = false;
        let valid = false;
        let verifiedWith: string | null = null;
        // Spec 016 FR-016-07: dashboard event webhooks are signed with the
        // ENDPOINT's own salt (HITPAY_*_WEBHOOK_SALT), not the API-key salt.
        // Header deliveries try those first; `hmac`-field deliveries are only
        // ever checked against the API-key salts.
        const apiKeySaltValues = new Set(salts.map((s) => s.value));
        const candidatesToTry = isHeaderDelivery ? await resolveEventWebhookSaltCandidates() : salts;
        for (const candidate of candidatesToTry) {
          const headerOk = isHeaderDelivery
            ? verifyHeaderHmac(rawBody, headerSig, candidate.value)
            : false;
          // A per-endpoint salt never signs an `hmac`-field delivery, so the
          // body check only accepts API-key salts (bodyOk is masked below).
          const isApiKeySalt = apiKeySaltValues.has(candidate.value);
          const bodyOk = verifyHmac(payload, candidate.value);
          if (headerOk || (bodyOk && isApiKeySalt)) {
            validHeader = headerOk;
            valid = bodyOk && isApiKeySalt;
            // The NAME of the variable, never the value.
            verifiedWith = candidate.name;
            break;
          }
        }
        const signatureVerified = valid || validHeader;
        const orderId = payload.reference_number || payload.reference || null;
        // Official HitPay headers (docs.hitpayapp.com + hit-pay/agent-skills):
        // Hitpay-Event-Object (charge, payment_request, …) + Hitpay-Event-Type
        // (created, updated). Body `status` stays the decision authority; the
        // headers are a fallback signal when the body carries no status, plus
        // diagnostics. Only the bare type word feeds the topic sets — the
        // combined `object.type` form is logged, never added as a new
        // recognized topic, so the accepted set cannot silently widen.
        const headerObject = (request.headers.get("hitpay-event-object") || "").toLowerCase().trim();
        const headerType = (request.headers.get("hitpay-event-type") || "").toLowerCase().trim();
        const headerTopic = headerObject && headerType ? `${headerObject}.${headerType}` : null;
        const eventType = (
          payload.status ||
          payload.event ||
          payload.topic ||
          (headerObject === "payment_request" || headerObject === "charge" || headerObject === "payment" ? headerType : null) ||
          request.headers.get("hitpay-topic") ||
          ""
        ).toLowerCase().trim() || null;
        const providerRef = payload.payment_request_id || payload.payment_id || payload.id || null;
        const recurringBillingId = payload.recurring_billing_id || payload.subscription_id || null;

        const saltSlot: "active" | "standby" | null =
          signatureVerified && verifiedWith
            ? verifiedWith.includes("STANDBY")
              ? "standby"
              : "active"
            : null;

        // A delivery signed with a salt that is not the current mode's first
        // choice is authentic but notable: during a cutover it means a webhook
        // for an order created in the other mode has just landed. Record the
        // variable NAME + salt_slot (active|standby) so the owner can see it in
        // webhook_events; the salt value never leaves this process.
        if (signatureVerified && verifiedWith && (verifiedWith !== salts[0]?.name || saltSlot === "standby")) {
          await logEvent({
            event_type: eventType,
            order_id: orderId,
            payment_id: providerRef,
            signature_valid: true,
            http_status: 200,
            payload: { salt_slot: saltSlot },
            error: `signature_verified_with_secondary_salt:${verifiedWith}:salt_slot=${saltSlot}`,
          });
        }

        if (!signatureVerified) {
          // Non-reversible 6-hex fingerprints so the owner can see WHICH salts
          // were tried (matches scripts/hitpay-salt-fingerprint) — never values.
          const tried = candidatesToTry
            .map((c) => `${c.name}:${createHash("sha256").update(c.value).digest("hex").slice(0, 6)}`)
            .join(" ");
          await logEvent({
            event_type: eventType,
            order_id: orderId,
            signature_valid: false,
            http_status: 401,
            // Unauthenticated bytes are never persisted: length + hash only.
            payload: {
              unverified_body_length: rawBody.length,
              unverified_body_sha256: createHash("sha256").update(rawBody).digest("hex"),
            },
            error: `Invalid signature (tried ${candidatesToTry.length} salt${candidatesToTry.length === 1 ? "" : "s"}${isHeaderDelivery ? ", header delivery — put EVERY endpoint's salt from Developers → Webhooks in HITPAY_<MODE>_WEBHOOK_SALT, comma-separated" : ""}) [${tried}]`,
          });
          await logAudit({
            payment_id: providerRef,
            action: "webhook_rejected",
            reason: `Invalid signature for order ${orderId ?? "unknown"}, topic ${eventType ?? "unknown"}`,
          });
          return new Response("Invalid signature", { status: 401 });
        }

        // ---- Unknown topic gate (Spec 011 T005) ----
        // Unknown topics return 2xx and are ignored without mutating orders or payments.
        const isRecognized =
          !eventType ||
          RECOGNIZED_STORE_TOPICS.has(eventType) ||
          RECOGNIZED_MEMBERSHIP_TOPICS.has(eventType);

        if (!isRecognized) {
          await logEvent({
            event_type: eventType,
            order_id: orderId,
            payment_id: providerRef,
            signature_valid: true,
            http_status: 200,
            payload,
            error: `unknown_topic_ignored:${eventType}`,
          });
          return new Response("Unknown topic ignored", { status: 200 });
        }

        // ---- Idempotency gate (Batch 4) ----
        // HitPay retries on non-2xx (and occasionally even after 2xx). Without
        // a dedupe gate, a retried "completed" event would re-activate the
        // same flex_players row + double-insert payment_audit_logs. Insert
        // into hitpay_webhook_events (UNIQUE on payment_request_id+event_type)
        // BEFORE any downstream writes; if duplicate, short-circuit 200 OK.
        const refundDelivery = eventType === "refunded" || eventType === "partially_refunded";
        // Retain completed-payment dedupe; refund snapshots need distinct
        // identities for successive cumulative amounts on the same charge.
        const dedupeEventType = hitpayDedupeEventType(eventType, payload.refunded_amount);
        const dedupeKey = providerRef ?? orderId ?? recurringBillingId;
        if (dedupeKey && dedupeEventType) {
          let duplicate = false;
          try {
            ({ duplicate } = await recordHitpayWebhookEvent(supabaseAdmin as any, {
              paymentRequestId: dedupeKey,
              eventType: dedupeEventType,
              payload,
            }));
          } catch (e) {
            // Fail closed (no financial writes), but leave a durable trace that
            // the gate itself was down — otherwise the throw below is a bare 500
            // with no row saying why this order never moved.
            await logEvent({
              event_type: eventType,
              order_id: orderId,
              payment_id: providerRef,
              signature_valid: true,
              http_status: 500,
              payload,
              error: `dedupe_unavailable: ${(e as Error).message}`,
            });
            throw e;
          }
          if (duplicate) {
            // A claim is not a completed transaction. If its worker died
            // before the pending->paid CAS, resume through the normal Store
            // amount/reference/mode gates and the payment/order CAS below.
            let resumePendingStore = false;
            try {
              if (orderId && providerRef && (eventType === "completed" || eventType === "succeeded")) {
                const { data: retryOrder, error: retryError } = await supabaseAdmin
                  .from("orders")
                  .select("status")
                  .eq("id", orderId)
                  .maybeSingle();
                if (retryError) throw new Error(`deduped Store order lookup: ${retryError.message}`);
                resumePendingStore = retryOrder?.status === "pending";
              }
              // The first worker may instead have committed paid and died
              // before its emails. Retry stable provider-idempotent keys only
              // after checking the persisted order and payment evidence.
              if (!resumePendingStore) {
                await replayPaidStoreMessages(orderId, providerRef, payload, verifiedWith, eventType);
              }
            } catch (e) {
              await reportNonFatal("paid_message_replay", orderId, e, eventType);
              return new Response("Paid message replay unavailable", { status: 500 });
            }
            if (!resumePendingStore) {
              await logEvent({
                event_type: eventType,
                order_id: orderId,
                payment_id: providerRef,
                signature_valid: true,
                http_status: 200,
                payload,
                error: "duplicate ignored",
              });
              return new Response("duplicate ignored", { status: 200 });
            }
          }
        }

        // ---- Membership recurring billing branch ----
        // Initial activation arrives with reference `mem_<intentId>`.
        // Renewal charges arrive WITHOUT that reference but WITH a
        // `recurring_billing_id` we previously stored on the intent.
        const isMembershipInitial = !!orderId && orderId.startsWith("mem_");
        const isMembershipRenewal = !isMembershipInitial && !!recurringBillingId;

        if (isMembershipInitial || isMembershipRenewal) {
          try {
            const intentQuery = supabaseAdmin
              .from("membership_billing_intents")
              .select("*")
              .order("created_at", { ascending: false })
              .limit(1);
            const { data: intentRows, error: intentLookupError } = isMembershipInitial
              ? await intentQuery.eq("id", orderId!.slice(4))
              : await intentQuery.eq("recurring_billing_id", recurringBillingId!);
            if (intentLookupError) throw new Error(`membership intent lookup failed: ${intentLookupError.message}`);
            const intent = (intentRows ?? [])[0];

            if (!intent) {
              return acknowledgeReconciliation({
                event_type: eventType,
                order_id: orderId ?? recurringBillingId,
                payment_id: providerRef,
                signature_valid: true,
                http_status: 200,
                payload,
                error: "membership_intent_missing: held for reconciliation",
              }, "Membership intent not found — held for reconciliation", dedupeKey, eventType);
            }

            if (intent) {
              // FR-019-13: a delivery signed in one environment must never
              // settle a membership created in the other. An intent with NO
              // recorded mode is held too: every pre-column row was backfilled
              // 'sandbox', and checkout now refuses (mode_unknown) to create a
              // subscription for an unstamped intent, so a NULL here is an
              // anomaly a human must look at — never a silent settle.
              const intentMode = orderPaymentMode(intent as { payment_mode?: string | null });
              const membershipDeliveryMode = deliveryModeFromSalt(verifiedWith);
              if (
                intentMode === "unknown" ||
                (membershipDeliveryMode !== "unknown" && intentMode !== membershipDeliveryMode)
              ) {
                await logAudit({
                  payment_id: providerRef,
                  action: "webhook_mode_mismatch",
                  previous_status: "pending",
                  new_status: "pending",
                  reason: intentMode === "unknown"
                    ? `membership intent ${intent.id}: ${membershipDeliveryMode}-signed delivery against an intent with no recorded payment environment. Left untouched for a human.`
                    : `membership intent ${intent.id}: ${membershipDeliveryMode}-signed delivery against a ${intentMode}-stamped intent. Real money may exist against the wrong environment; left untouched for a human.`,
                });
                return acknowledgeReconciliation({
                  event_type: eventType,
                  order_id: orderId ?? recurringBillingId,
                  payment_id: providerRef,
                  signature_valid: true,
                  http_status: 200,
                  payload,
                  error: intentMode === "unknown"
                    ? `mode_unknown: ${membershipDeliveryMode}-signed delivery for a membership intent with no recorded payment_mode`
                    : `mode_mismatch: ${membershipDeliveryMode}-signed delivery for ${intentMode}-stamped membership intent`,
                }, "Payment environment does not match the membership — held for reconciliation", dedupeKey, eventType);
              }

              const status =
                eventType === "completed" ||
                eventType === "succeeded" ||
                eventType === "charged" ||
                eventType === "active"
                  ? "active"
                  : eventType === "failed" || eventType === "past_due"
                    ? "past_due"
                    : eventType === "cancelled" || eventType === "canceled"
                      ? "cancelled"
                      : null;

              // MEM-03: a full refund of a membership charge revokes the paid
              // entitlement now and stops the provider subscription. A partial
              // refund is money evidence only: held for reconciliation.
              if (intent && eventType === "partially_refunded") {
                await reportWebhookError(`membership partial refund held for reconciliation: intent ${intent.id}`, {
                  intent_id: intent.id, tier: intent.tier,
                });
                return acknowledgeReconciliation({
                  event_type: eventType,
                  order_id: orderId ?? recurringBillingId,
                  payment_id: providerRef,
                  signature_valid: true,
                  http_status: 200,
                  payload,
                  error: "membership_partial_refund: held for reconciliation (entitlement unchanged)",
                }, "Membership partial refund held for reconciliation", dedupeKey, dedupeEventType);
              }
              if (intent && eventType === "refunded") {
                const nowIso = new Date().toISOString();
                const { data: revoked, error: revokeError } = await supabaseAdmin
                  .from("memberships")
                  .update({ status: "expired", period_end: nowIso, cancel_at_period_end: true, updated_at: nowIso })
                  .eq("user_id", intent.user_id)
                  .eq("tier", intent.tier)
                  .select("recurring_billing_id")
                  .maybeSingle();
                if (revokeError) throw new Error(`membership refund revoke failed: ${revokeError.message}`);
                const { error: refundEventError } = await supabaseAdmin.from("membership_billing_events").insert({
                  provider: "hitpay",
                  event_id: `hitpay:refund:${providerRef ?? intent.id}`,
                  event_type: "refunded",
                  provider_ref: providerRef,
                  user_id: intent.user_id,
                  tier: intent.tier,
                  payload: payload as any,
                });
                if (refundEventError && (refundEventError as { code?: string }).code !== "23505") {
                  await reportNonFatal("membership_refund_event", intent.id, refundEventError, eventType);
                }
                const subscriptionId = String(
                  (revoked as any)?.recurring_billing_id ?? recurringBillingId ?? intent.recurring_billing_id ?? "",
                ).trim();
                if (subscriptionId) {
                  try {
                    const { hitpayCancelRecurring } = await import("@/lib/membership-billing.functions");
                    // FR-019-13: cancel in the environment the intent recorded.
                    if (!(await hitpayCancelRecurring(subscriptionId, (intent as any).payment_mode ?? null))) {
                      throw new Error(`provider cancel refused for ${subscriptionId}`);
                    }
                  } catch (e) {
                    await reportWebhookError(
                      `membership refund: provider subscription cancel failed: ${(e as Error).message}`,
                      { intent_id: intent.id, recurring_billing_id: subscriptionId },
                    );
                  }
                }
                await logAudit({
                  payment_id: providerRef,
                  action: "webhook_membership_refund_revoked",
                  previous_status: "active",
                  new_status: "expired",
                  reason: `membership ${intent.tier} for intent ${intent.id} revoked on full provider refund`,
                });
              }

              if (status) {
                // MEM-02: a `mem_` reference alone does not prove an initial
                // charge — HitPay may echo the subscription reference on
                // renewals. Once the initial event is applied (intent
                // completed), a later paid charge with its own per-charge id
                // is a renewal keyed by that id. The age gate keeps a late
                // redelivery of the initial charge (webhook after the return
                // page completed the intent) on the shared initial key.
                const persistedIds = new Set(
                  [intent.recurring_billing_id, intent.provider_ref, recurringBillingId]
                    .map((v) => String(v ?? "").trim()).filter(Boolean),
                );
                const RENEWAL_MIN_AGE_MS = 7 * 24 * 3600_000;
                const initialAlreadyApplied =
                  isMembershipInitial &&
                  status === "active" &&
                  intent.status === "completed" &&
                  !!providerRef &&
                  !persistedIds.has(providerRef) &&
                  Date.now() - Date.parse(String(intent.updated_at ?? "")) > RENEWAL_MIN_AGE_MS;
                const chargeIsInitial = isMembershipInitial && !initialAlreadyApplied;
                const chargeIsRenewal = !chargeIsInitial;
                // Cancellation and past-due notifications describe a state
                // transition, not a successful charge. Positive entitlement
                // activation requires exact persisted intent evidence.
                if (status === "active") {
                  const amountVerdict = verifyProviderAmount(payload, {
                    total_cents: Number(intent.amount_cents),
                    currency: String(intent.currency ?? ""),
                  });
                  // A positive mismatch is never safe. Some valid recurring
                  // webhook shapes omit amount/currency, though, so absence is
                  // not proof of underpayment when the signed callback is bound
                  // to the exact intent and (when supplied) subscription id.
                  if (amountVerdict.state === "mismatch") {
                    return acknowledgeReconciliation({
                      event_type: eventType,
                      order_id: orderId ?? recurringBillingId,
                      payment_id: providerRef,
                      signature_valid: true,
                      http_status: 200,
                      payload,
                      error: `membership_${amountVerdict.state}: ${amountVerdict.detail}`,
                    }, "Membership payment held for reconciliation", dedupeKey, eventType);
                  }
                  // Absent amount on an INITIAL activation must hold: we know
                  // the exact intent amount, and activating a fresh account
                  // with zero amount evidence is the widest fraud window.
                  // Renewals stay bound to the signed subscription id.
                  if (amountVerdict.state === "absent" && isMembershipInitial) {
                    return acknowledgeReconciliation({
                      event_type: eventType,
                      order_id: orderId ?? recurringBillingId,
                      payment_id: providerRef,
                      signature_valid: true,
                      http_status: 200,
                      payload,
                      error: `membership_absent_amount: ${amountVerdict.detail ?? "no readable amount"}`,
                    }, "Membership initial payment held for reconciliation (amount absent)", dedupeKey, eventType);
                  }
                  if (isMembershipInitial && orderId !== `mem_${intent.id}`) {
                    return acknowledgeReconciliation({
                      event_type: eventType,
                      order_id: orderId,
                      payment_id: providerRef,
                      signature_valid: true,
                      http_status: 200,
                      payload,
                      error: "membership_intention_mismatch: reference does not match intent",
                    }, "Membership reference held for reconciliation", dedupeKey, eventType);
                  }
                  const persistedRecurringId = String(
                    intent.recurring_billing_id ?? intent.provider_ref ?? "",
                  ).trim();
                  if (
                    isMembershipInitial &&
                    recurringBillingId &&
                    (!persistedRecurringId || persistedRecurringId !== recurringBillingId)
                  ) {
                    return acknowledgeReconciliation({
                      event_type: eventType,
                      order_id: orderId,
                      payment_id: providerRef,
                      signature_valid: true,
                      http_status: 200,
                      payload,
                      error: "membership_recurring_reference_unverified: held for reconciliation",
                    }, "Membership provider reference held for reconciliation", dedupeKey, eventType);
                  }
                }
                const dedupeRef = providerRef ?? recurringBillingId ?? intent.id;
                // Provider event time (HitPay docs: charge payloads carry
                // created_at/updated_at/closed_at ISO8601; subscription_updated
                // carries updated_at). Null when absent → RPC treats the event
                // as unorderable (legacy apply). Never fabricated.
                const { extractProviderEventTime } = await import(
                  "@/lib/provider-amount-check"
                );
                const providerTime = extractProviderEventTime(
                  payload as unknown as Record<string, unknown>,
                );
                // The success webhook and the authenticated return page can
                // both observe the same initial activation. Share one RPC
                // event id for that one period; renewal charges remain keyed
                // to their provider delivery.
                //
                // Renewal double-apply guard: one charge can arrive under two
                // topics (charged + completed both map to active), and the old
                // key included the topic — so the same payment extended the
                // period twice. Key renewals by charge id alone when a real
                // per-charge ref exists; fall back to the topic-qualified key
                // when it does not (never collapse distinct charges).
                const eventId = chargeIsInitial && status === "active"
                  ? `hitpay:membership-initial:${intent.id}`
                  : providerRef
                    ? `hitpay:${dedupeRef}`
                    : `hitpay:${dedupeRef}:${eventType}`;
                // Issue #5 — canonical recurring ownership (renewals only).
                // A renewal charge for a provider subscription that is NOT the
                // membership row's canonical recurring_billing_id must NOT
                // extend entitlement: it is a superseded/duplicate subscription
                // still billing on the provider side. Park it for
                // reconciliation (money evidence already in webhook_events);
                // the RPC guard below is defense-in-depth for the same rule.
                if (chargeIsRenewal && status === "active" && recurringBillingId) {
                  const { data: canonicalRow, error: canonicalError } = await supabaseAdmin
                    .from("memberships")
                    .select("recurring_billing_id")
                    .eq("user_id", intent.user_id)
                    .eq("tier", intent.tier)
                    .maybeSingle();
                  if (canonicalError) throw new Error(`membership canonical lookup failed: ${canonicalError.message}`);
                  const canonical = String((canonicalRow as any)?.recurring_billing_id ?? "").trim();
                  if (canonical && canonical !== recurringBillingId) {
                    return acknowledgeReconciliation({
                      event_type: eventType,
                      order_id: orderId ?? recurringBillingId,
                      payment_id: providerRef,
                      signature_valid: true,
                      http_status: 200,
                      payload,
                      error: `membership_superseded_recurring: event subscription ${recurringBillingId} is not canonical ${canonical}; held with 0 extension`,
                    }, "Membership renewal from superseded subscription held for reconciliation", dedupeKey, eventType);
                  }
                }
                const { data: rpcResult, error: rpcError } = await supabaseAdmin.rpc("apply_membership_event", {
                  _event_id: eventId,
                  _event_type: eventType ?? "unknown",
                  _user_id: intent.user_id,
                  _tier: intent.tier as any,
                  _cycle: intent.cycle,
                  _status: status as any,
                  _provider: "hitpay",
                  _provider_ref:
                    recurringBillingId ?? intent.recurring_billing_id ?? intent.provider_ref ?? providerRef ?? eventId,
                  _payload: payload as any,
                  _provider_time: providerTime ?? undefined,
                  // Issue #5 defense-in-depth: the RPC withholds extension
                  // when this id differs from the row's canonical binding.
                  _recurring_id: recurringBillingId ?? undefined,
                });
                if (rpcError || !rpcResult || (rpcResult as any).ok !== true) {
                  throw new Error(`membership event RPC failed: ${rpcError?.message ?? "no successful result"}`);
                }
                // MEM-01: `ok:true` with `skipped` (e.g. 'superseded') means the
                // paid charge did NOT grant entitlement. A duplicate is only a
                // success if the entitlement is actually live. Never complete
                // the intent or tell the member they are active in that case.
                if (status === "active") {
                  const skipped = (rpcResult as any).skipped;
                  const notApplied = !!skipped ||
                    ((rpcResult as any).duplicate === true &&
                      !(await membershipEntitlementLive(intent.user_id, String(intent.tier))));
                  if (notApplied) {
                    const reason = skipped ? `skipped:${String(skipped)}` : "duplicate_without_live_entitlement";
                    await reportWebhookError(`membership paid charge not applied (${reason})`, {
                      intent_id: intent.id, tier: intent.tier, event_id: eventId,
                    });
                    return acknowledgeReconciliation({
                      event_type: eventType,
                      order_id: orderId ?? recurringBillingId,
                      payment_id: providerRef,
                      signature_valid: true,
                      http_status: 200,
                      payload,
                      error: `membership_not_applied: ${reason}; paid charge held for reconciliation`,
                    }, "Membership payment not applied — held for reconciliation", dedupeKey, eventType);
                  }
                }

                // Adopt the recurring_billing_id on the membership row ONLY
                // when the row has none (first activation wins). Never
                // overwrite: that was the last-writer-wins half of Issue #5.
                // cancelMyAutoRenew reads this column for HitPay DELETE.
                if (recurringBillingId && status === "active") {
                  const { error: membershipUpdateError } = await supabaseAdmin
                    .from("memberships")
                    .update({ recurring_billing_id: recurringBillingId })
                    .eq("user_id", intent.user_id)
                    .eq("tier", intent.tier)
                    .is("recurring_billing_id", null);
                  if (membershipUpdateError) {
                    throw new Error(`membership recurring id adopt failed: ${membershipUpdateError.message}`);
                  }
                }

                // FR-019-13: carry the intent's environment onto the membership
                // here too. It used to be stamped only by the return page, so a
                // webhook-only activation left memberships.payment_mode NULL and
                // every later cancel failed mode_unknown. Overwrites when the row
                // is bound to this subscription (a re-bind follows its mode).
                // (intentMode is never "unknown" here — that case is held above.)
                if (status === "active") {
                  try {
                    const { stampMembershipPaymentMode } = await import("@/lib/membership-billing.functions");
                    const stampFailure = await stampMembershipPaymentMode(
                      supabaseAdmin,
                      String(intent.user_id),
                      String(intent.tier),
                      intentMode,
                      recurringBillingId ?? intent.recurring_billing_id ?? null,
                    );
                    // The stamp never throws, so the catch below cannot see a
                    // failed UPDATE. Record it explicitly.
                    if (stampFailure) {
                      await reportNonFatal("membership payment_mode stamp", intent.id, new Error(stampFailure), eventType);
                    }
                  } catch (e) {
                    await reportNonFatal("membership payment_mode stamp", intent.id, e, eventType);
                  }
                }

                if (chargeIsInitial) {
                  const { data: intentUpdate, error: intentUpdateError } = await supabaseAdmin
                    .from("membership_billing_intents")
                    .update({
                      status:
                        status === "active"
                          ? "completed"
                          : status === "past_due"
                            ? "failed"
                            : "cancelled",
                      // provider_ref was created as the recurring-subscription
                      // id. Do not replace it with a per-charge payment id.
                      provider_ref: intent.provider_ref,
                      recurring_billing_id: recurringBillingId ?? intent.recurring_billing_id,
                    })
                    .eq("id", intent.id)
                    .select("id")
                    .maybeSingle();
                  if (intentUpdateError || !intentUpdate) {
                    throw new Error(`membership intent update failed: ${intentUpdateError?.message ?? "no row"}`);
                  }
                }

                if (status === "active") {
                  try {
                    const { notifyUsers } = await import("@/lib/notify.server");
                    const notificationResult = await notifyUsers({
                      userIds: [intent.user_id as string],
                      category: "general",
                      title: chargeIsRenewal ? "Membership renewed ✅" : "Membership active 🎉",
                      body: `${chargeIsRenewal ? "Renewed" : "Welcome to"} ILWIR ${String(intent.tier).toUpperCase()}.`,
                      url: "/membership",
                      source: "webhooks.hitpay",
                      event: chargeIsRenewal ? "membership_renewed" : "membership_active",
                      dedupeKey: `membership_${chargeIsRenewal ? "renewed" : "active"}:${dedupeRef}`,
                      });
                    if (notificationResult && (notificationResult as any).ok === false) {
                      await reportNonFatal("membership notification", intent.id, (notificationResult as any).error ?? "notification failed", eventType);
                    }
                  } catch (e) {
                    await reportNonFatal("membership notification", intent.id, e, eventType);
                  }

                  // Transactional receipt — idempotent (latched in DB).
                  try {
                    const { sendMembershipReceipt } =
                      await import("@/lib/membership-emails.server");
                    await sendMembershipReceipt({
                      userId: intent.user_id as string,
                      tier: String(intent.tier),
                      eventId,
                      isRenewal: chargeIsRenewal,
                    });
                  } catch (e) {
                    console.warn("[hitpay/mem] receipt failed", (e as Error).message);
                  }
                }
              }
            }
          } catch (e) {
            console.warn("[hitpay/mem] failed", (e as Error).message);
            await logEvent({
              event_type: eventType,
              order_id: orderId ?? recurringBillingId,
              payment_id: providerRef,
              signature_valid: true,
              http_status: 500,
              payload,
              error: `membership_fulfilment_failed: ${(e as Error).message}`,
            });
            if (dedupeKey && eventType) {
              await releaseDedupeClaim(dedupeKey, dedupeEventType ?? eventType, orderId ?? recurringBillingId, payload);
            }
            return new Response("Membership event failed", { status: 500 });
          }
          await logEvent({
            event_type: eventType,
            order_id: orderId ?? recurringBillingId,
            signature_valid: true,
            http_status: 200,
            payload,
          }, true);
          return new Response("ok");
        }
        // ---- End membership branch ----

        // ---- Club-membership branch ----
        // A club-fee payment request is created with
        // reference_number = club_memberships.id (a bare UUID, no mem_ prefix
        // and no recurring_billing_id). Without this branch the delivery fell
        // through to the store-order path, the orders lookup missed, and the
        // handler answered 500 forever while the membership sat at
        // pending_payment: paying members were never auto-activated unless
        // they hit the return page (verifyClubMembershipPayment) or an admin
        // approved manually. The return page stays a valid authority; this
        // branch is the automatic one. Both activate idempotently through the
        // same pending_payment → active compare-and-set.
        //
        // UUID gate: club rows are UUID-keyed, store references are
        // free-form text. A non-UUID reference skips the branch (and its
        // query) entirely — against a uuid-typed id column it would only
        // produce an invalid-input error, and against older schemas without
        // the table it would fail a lookup the store path must survive.
        if (orderId && UUID_RE.test(orderId)) {
          const { data: clubRow, error: clubLookupError } = await supabaseAdmin
            .from("club_memberships")
            .select(
              "id, club_id, user_id, plan_id, status, payment_method, payment_ref, amount_cents, currency, payment_mode",
            )
            .eq("id", orderId)
            .maybeSingle();
          if (clubLookupError) {
            await logEvent({
              event_type: eventType,
              order_id: orderId,
              payment_id: providerRef,
              signature_valid: true,
              http_status: 500,
              payload,
              error: `club_membership_lookup_failed: ${clubLookupError.message}`,
            });
            if (dedupeKey && eventType) {
              await releaseDedupeClaim(dedupeKey, eventType, orderId, payload);
            }
            return new Response("Club membership lookup failed", { status: 500 });
          }
          const club = clubRow as any | null;
          if (club) {
            try {
              // DuitNow rows are manual-review by design and must never
              // auto-activate from a webhook.
              if (club.payment_method !== "hitpay") {
                await logEvent({
                  event_type: eventType,
                  order_id: orderId,
                  payment_id: providerRef,
                  signature_valid: true,
                  http_status: 200,
                  payload,
                  error: "club_membership_manual_rail: webhook ignored, admin review only",
                }, true);
                return new Response("ok");
              }
              // FR-019-13: a delivery signed in one environment must never
              // activate a club fee created in the other. A row with NO
              // recorded mode is held as well: club fees stamp the mode in
              // the INSERT and pre-column rows were backfilled 'sandbox', so a
              // NULL is an anomaly for a human, never a silent activation.
              const clubMode = orderPaymentMode(club as { payment_mode?: string | null });
              const clubDeliveryMode = deliveryModeFromSalt(verifiedWith);
              if (
                clubMode === "unknown" ||
                (clubDeliveryMode !== "unknown" && clubMode !== clubDeliveryMode)
              ) {
                await logAudit({
                  payment_id: providerRef,
                  action: "webhook_mode_mismatch",
                  previous_status: club.status ?? "pending_payment",
                  new_status: club.status ?? "pending_payment",
                  reason: clubMode === "unknown"
                    ? `club membership ${club.id}: ${clubDeliveryMode}-signed delivery against a row with no recorded payment environment. Left for a human.`
                    : `club membership ${club.id}: ${clubDeliveryMode}-signed delivery against a ${clubMode}-stamped row. Left pending_payment for a human.`,
                });
                return acknowledgeReconciliation({
                  event_type: eventType,
                  order_id: orderId,
                  payment_id: providerRef,
                  signature_valid: true,
                  http_status: 200,
                  payload,
                  error: clubMode === "unknown"
                    ? `mode_unknown: ${clubDeliveryMode}-signed delivery for a club membership with no recorded payment_mode`
                    : `mode_mismatch: ${clubDeliveryMode}-signed delivery for ${clubMode}-stamped club membership`,
                }, "Payment environment does not match the club membership — held for reconciliation", dedupeKey, eventType);
              }
              // Already active: the return page won the race. Ack without
              // rerunning activation side effects.
              if (club.status === "active") {
                await logEvent({
                  event_type: eventType,
                  order_id: orderId,
                  payment_id: providerRef,
                  signature_valid: true,
                  http_status: 200,
                  payload,
                  error: "club_membership_already_active: delivery ignored",
                });
                return new Response("ok");
              }
              const clubPaid =
                eventType === "completed" || eventType === "succeeded";
              if (!clubPaid) {
                // failed/pending: leave pending_payment so the member can
                // retry or the admin can reject; record the signal durably.
                await logEvent({
                  event_type: eventType,
                  order_id: orderId,
                  payment_id: providerRef,
                  signature_valid: true,
                  http_status: 200,
                  payload,
                  error: `club_membership_not_paid: status '${eventType ?? "unknown"}' leaves pending_payment`,
                }, true);
                return new Response("ok");
              }
              // Provider-reference binding: the delivery must name the exact
              // provider payment id persisted at submit time.
              const storedClubRef = String(club.payment_ref ?? "").trim();
              if (!storedClubRef || !providerRef || storedClubRef !== providerRef) {
                return acknowledgeReconciliation({
                  event_type: eventType,
                  order_id: orderId,
                  payment_id: providerRef,
                  signature_valid: true,
                  http_status: 200,
                  payload,
                  error: `club_membership_reference_unverified: ${!storedClubRef ? "no persisted provider reference" : `delivery ${providerRef ?? "missing"} != persisted ${storedClubRef}`}`,
                }, "Club payment reference held for reconciliation", dedupeKey, eventType);
              }
              // Amount authority: provider evidence vs the server snapshot.
              const clubVerdict = verifyProviderAmount(payload, {
                total_cents: Number(club.amount_cents ?? 0),
                currency: String(club.currency ?? "MYR"),
              });
              if (clubVerdict.state !== "match") {
                return acknowledgeReconciliation({
                  event_type: eventType,
                  order_id: orderId,
                  payment_id: providerRef,
                  signature_valid: true,
                  http_status: 200,
                  payload,
                  error: `club_membership_${clubVerdict.state}: ${clubVerdict.detail}`,
                }, "Club payment held for reconciliation", dedupeKey, eventType);
              }
              // Expiry from the plan period (mirrors nextExpiry in
              // club-fees.functions.ts: monthly +1mo, yearly +1yr, else none).
              const { data: clubPlan } = await supabaseAdmin
                .from("club_membership_plans")
                .select("period")
                .eq("id", club.plan_id)
                .maybeSingle();
              const clubPeriod = String((clubPlan as any)?.period ?? "one_time");
              const clubStarted = new Date();
              const clubExpires =
                clubPeriod === "monthly"
                  ? new Date(new Date(clubStarted).setMonth(clubStarted.getMonth() + 1))
                  : clubPeriod === "yearly"
                    ? new Date(new Date(clubStarted).setFullYear(clubStarted.getFullYear() + 1))
                    : null;
              const { data: clubActivated, error: clubActivateError } = await supabaseAdmin
                .from("club_memberships")
                .update({
                  status: "active",
                  started_at: clubStarted.toISOString(),
                  expires_at: clubExpires ? clubExpires.toISOString() : null,
                })
                .eq("id", club.id)
                .eq("status", "pending_payment")
                .select("id")
                .maybeSingle();
              if (clubActivateError) {
                throw new Error(`club membership activation failed: ${clubActivateError.message}`);
              }
              // P1-2: a zero-row CAS miss means the row left pending_payment
              // (cancelled / expired / concurrently transitioned). The update
              // reports NO error — only the missing row proves it. Roster
              // access must NEVER follow a transition that did not happen.
              // Retries from the member converge here; a non-payable row is a
              // durable 200 (not a 500 loop), so the member gets told to see
              // an admin instead of retrying forever.
              if (!clubActivated) {
                await logAudit({
                  actor_id: club.user_id as string,
                  action: "club_membership_not_payable",
                  previous_status: String((club as any)?.status ?? ""),
                  new_status: String((club as any)?.status ?? ""),
                  reason: `membership ${club.id}: paid delivery arrived but the row is not pending_payment (cancelled/expired/handled). No roster access granted.`,
                  payment_id: providerRef,
                });
                await logEvent({
                  event_type: eventType,
                  order_id: orderId,
                  payment_id: providerRef,
                  signature_valid: true,
                  http_status: 200,
                  payload,
                  error: "club_membership_not_payable: held for reconciliation",
                }, true);
                return new Response("ok");
              }
              {
                // P1-2/RISK-B: roster upsert failure after activation must not
                // leave paid-but-no-access. Roll the membership back to
                // pending_payment (the only re-enterable state) and answer
                // 500 with the dedupe claim released, so the retry converges
                // instead of stranding the customer. Notify failure stays
                // best-effort below — it never touches access state.
                const { error: rosterErr } = await supabaseAdmin
                  .from("club_members")
                  .upsert(
                    { club_id: club.club_id, user_id: club.user_id, role: "member" },
                    { onConflict: "club_id,user_id" },
                  );
                if (rosterErr) {
                  const { error: rbErr } = await supabaseAdmin
                    .from("club_memberships")
                    .update({ status: "pending_payment", started_at: null, expires_at: null })
                    .eq("id", club.id)
                    .eq("status", "active");
                  if (rbErr) {
                    await logAudit({
                      actor_id: club.user_id as string,
                      action: "club_membership_roster_rollback_failed",
                      previous_status: "active",
                      new_status: "active",
                      reason: `membership ${club.id}: roster write failed AND rollback failed (reconciliation required): ${rosterErr.message} / ${rbErr.message}`,
                      payment_id: providerRef,
                    });
                  } else {
                    await logAudit({
                      actor_id: club.user_id as string,
                      action: "club_membership_roster_rolled_back",
                      previous_status: "active",
                      new_status: "pending_payment",
                      reason: `membership ${club.id}: roster write failed; membership returned to pending_payment for retry: ${rosterErr.message}`,
                      payment_id: providerRef,
                    });
                  }
                  throw new Error(`club roster write failed: ${rosterErr.message}`);
                }
                try {
                  const { notifyUsers } = await import("@/lib/notify.server");
                  const notifyResult = await notifyUsers({
                    userIds: [club.user_id as string],
                    category: "clubs",
                    title: "Membership active 🎉",
                    body: "Your club payment cleared — welcome in.",
                    url: `/clubs/${club.club_id}`,
                    source: "webhooks.hitpay",
                    event: "club_membership_approved",
                    dedupeKey: `club_membership_approved:${club.id}`,
                  });
                  if (notifyResult && (notifyResult as any).ok === false) {
                    await reportNonFatal("club membership notification", club.id, (notifyResult as any).error ?? "notification failed", eventType);
                  }
                } catch (e) {
                  await reportNonFatal("club membership notification", club.id, e, eventType);
                }
              }
            } catch (e) {
              console.warn("[hitpay/club] failed", (e as Error).message);
              await logEvent({
                event_type: eventType,
                order_id: orderId,
                payment_id: providerRef,
                signature_valid: true,
                http_status: 500,
                payload,
                error: `club_membership_fulfilment_failed: ${(e as Error).message}`,
              });
              if (dedupeKey && eventType) {
                await releaseDedupeClaim(dedupeKey, eventType, orderId, payload);
              }
              return new Response("Club membership event failed", { status: 500 });
            }
            await logEvent({
              event_type: eventType,
              order_id: orderId,
              payment_id: providerRef,
              signature_valid: true,
              http_status: 200,
              payload,
            }, true);
            return new Response("ok");
          }
          // No club_memberships row: fall through to the store-order path.
        }
        // ---- End club-membership branch ----

        if (!orderId) {
          await logEvent({
            event_type: eventType,
            signature_valid: true,
            http_status: 200,
            payload,
            error: "Missing reference_number",
          });
          return new Response("ok");
        }

        // Map HitPay event types to ILWIR payment status per the official
        // HitPay webhook contract:
        //   charge.created / payment_request.completed / succeeded → succeeded
        //   charge.updated with refund charge status → validated snapshot path below
        //   failed / payment_request.failed → failed
        //   cancelled / expired → failed (terminal non-success)
        // Unknown types stay "pending" and are caught by the unknown-topic
        // gate above — they never silently downgrade settled money.
        //
        // Refund amount evidence (official HitPay charge.updated semantics):
        //   payload.status can be "partially_refunded"
        //   payload contains original amount + refunded_amount
        // A partial refund MUST NOT become a full refund: the order is not
        // flipped to "refunded", commission is not fully reversed, and stock
        // is not fully restocked. Only a cumulative full refund (refunded
        // amount == captured amount) triggers the terminal refund settlement.
        const newPaymentStatus =
          eventType === "completed" || eventType === "succeeded"
            ? "succeeded"
            : eventType === "failed"
              ? "failed"
              : eventType === "refunded" || eventType === "partially_refunded"
                ? "refunded"
                : eventType === "cancelled" || eventType === "canceled" || eventType === "expired"
                  ? "failed"
                  : "pending";

        // A completed callback may only touch the payment ledger after the
        // order lookup and provider evidence have both succeeded. A valid HMAC
        // authenticates the sender; it does not prove this order was paid in
        // the expected amount or currency.
        if (newPaymentStatus === "succeeded") {
          let orderForCheck: Record<string, unknown> | null = null;
          let orderLookupError: { code?: string; message: string } | null = null;
          try {
            const lookup = await supabaseAdmin
              .from("orders")
              .select("total_cents, currency, status, payment_mode")
              .eq("id", orderId)
              .maybeSingle();
            orderForCheck = lookup.data as Record<string, unknown> | null;
            orderLookupError = lookup.error;
          } catch (error) {
            orderLookupError = {
              message: error instanceof Error ? error.message : String(error),
            };
          }

          if (orderLookupError || !orderForCheck) {
            const reason = orderLookupError
              ? `${orderLookupError.code ?? "error"}: ${orderLookupError.message}`
              : `order ${orderId} was not found`;
            await logAudit({
              payment_id: providerRef,
              action: orderLookupError ? "webhook_order_lookup_failed" : "webhook_order_missing",
              reason,
            });
            await logEvent({
              event_type: eventType,
              order_id: orderId,
              payment_id: providerRef,
              signature_valid: true,
              http_status: 500,
              payload,
              error: `order_lookup_failed: ${reason}`,
            });
            if (dedupeKey && eventType) {
              await releaseDedupeClaim(dedupeKey, eventType, orderId, payload);
            }
            return new Response("Order lookup failed", { status: 500 });
          }

          const verdict = verifyProviderAmount(payload, orderForCheck as any);
          if (verdict.state !== "match") {
            const mismatch = verdict.state === "mismatch";
            await logAudit({
              payment_id: providerRef,
              action: mismatch ? "webhook_amount_mismatch" : "webhook_amount_unverified",
              previous_status: "pending",
              new_status: "pending",
              reason: `order ${orderId}: ${verdict.detail}`,
            });
            return acknowledgeReconciliation({
              event_type: eventType,
              order_id: orderId,
              payment_id: providerRef,
              signature_valid: true,
              http_status: 200,
              payload,
              error: `${mismatch ? "amount_mismatch" : "amount_unverified"}: ${verdict.detail}`,
            },
              mismatch
                ? "Amount or currency mismatch — order left pending for reconciliation"
                : "Payment evidence incomplete — order left pending for reconciliation",
              dedupeKey, eventType,
            );
          }

          // A valid payment against a closed order is still a human
          // reconciliation case, never an automatic fulfilment.
          const closedStatus = String((orderForCheck as any).status ?? "");
          if (CLOSED_ORDER_STATUSES.has(closedStatus)) {
            await logAudit({
              payment_id: providerRef,
              action: "webhook_paid_after_order_closed",
              previous_status: closedStatus,
              new_status: closedStatus,
              reason: `order ${orderId}: payment succeeded but the order is '${closedStatus}'. Money was taken; reinstate or refund.`,
            });
            // The order stays closed; only the verified capture is recorded so
            // the admin refund path can find it, and an admin is told.
            await recordPaidAfterClose(orderId, providerRef, payload, closedStatus);
            return acknowledgeReconciliation({
              event_type: eventType,
              order_id: orderId,
              payment_id: providerRef,
              signature_valid: true,
              http_status: 200,
              payload,
              error: `paid_after_order_closed: status '${closedStatus}'`,
            }, "Order already closed — payment recorded for reconciliation", dedupeKey, eventType);
          }

          // Compare-and-swap: the order already holds this money (or moved
          // past it into fulfilment). A redelivered success must not rewrite
          // `shipped` back to `paid`, and a concurrent fulfilment must win.
          // Same redelivery shape as every other park: durable row, 200.
          const currentStatus = String((orderForCheck as any).status ?? "");
          if (FULFILLED_ORDER_STATUSES.has(currentStatus)) {
            try {
              await replayPaidStoreMessages(orderId, providerRef, payload, verifiedWith, eventType);
            } catch (e) {
              await reportNonFatal("paid_message_replay", orderId, e, eventType);
              return new Response("Paid message replay unavailable", { status: 500 });
            }
            await logAudit({
              payment_id: providerRef,
              action: "webhook_already_fulfilled_ignored",
              previous_status: currentStatus,
              new_status: currentStatus,
              reason: `order ${orderId}: '${eventType}' arrived after the order was already '${currentStatus}'. Order left untouched.`,
            });
            return acknowledgeReconciliation({
              event_type: eventType,
              order_id: orderId,
              payment_id: providerRef,
              signature_valid: true,
              http_status: 200,
              payload,
              error: `already_fulfilled_ignored: status '${currentStatus}'`,
            }, "Order already fulfilled — delivery ignored", dedupeKey, eventType);
          }

          // Provider-reference/mode binding. A signature valid under either of
          // the merchant's own salts is authentic, but a live-signed delivery
          // against a sandbox-stamped order (or the reverse) must never
          // auto-fulfil: one side is real money and the other is a test, and
          // guessing which side to honour ships goods nobody paid for or strands
          // a real payment. Either side "unknown" (legacy rows predating
          // payment_mode, or the shared HITPAY_SALT that could be either side)
          // keeps today's behaviour and proceeds to the existing checks.
          const orderMode = orderPaymentMode(orderForCheck as { payment_mode?: string | null });
          const deliveryMode = deliveryModeFromSalt(verifiedWith);
          if (orderMode !== "unknown" && deliveryMode !== "unknown" && orderMode !== deliveryMode) {
            await logAudit({
              payment_id: providerRef,
              action: "webhook_mode_mismatch",
              previous_status: "pending",
              new_status: "pending",
              reason: `order ${orderId}: ${deliveryMode}-signed payment against a ${orderMode}-stamped order. Real money may exist against the wrong generation of this order; left pending for a human.`,
            });
            return acknowledgeReconciliation({
              event_type: eventType,
              order_id: orderId,
              payment_id: providerRef,
              signature_valid: true,
              http_status: 200,
              payload,
              error: `mode_mismatch: ${deliveryMode}-signed delivery for ${orderMode}-stamped order`,
            }, "Payment environment does not match the order — left pending for reconciliation", dedupeKey, eventType);
          }
        }

        // Read prior status for audit
        const { data: priorPayment, error: paymentLookupError } = await supabaseAdmin
          .from("payments")
          .select("id, status, provider_ref, amount_cents, currency")
          .eq("order_id", orderId)
          .eq("provider", "hitpay")
          .maybeSingle();

        if (paymentLookupError || !priorPayment) {
          await logEvent({
            event_type: eventType, order_id: orderId, payment_id: providerRef,
            signature_valid: true, http_status: 500, payload,
            error: `payment_ledger_unavailable: ${paymentLookupError?.message ?? "payment row missing"}`,
          });
          if (dedupeKey && eventType) {
            await releaseDedupeClaim(dedupeKey, dedupeEventType!, orderId, payload);
          }
          return new Response("Payment ledger unavailable", { status: 500 });
        }

        if (refundDelivery) {
          if (!providerRef) {
            return acknowledgeReconciliation({ event_type: eventType, order_id: orderId,
              signature_valid: true, http_status: 200, payload, error: "refund_reference_missing" },
            "Refund reference missing — reconciliation required", dedupeKey, dedupeEventType);
          }
          // The durable snapshot claim above protects exact replays. A short-lived
          // per-charge claim serializes different snapshots so they cannot both
          // calculate a delta against the same ledger total. A crashed claim
          // blocks auto-processing until an operator reconciles it.
          let locked: boolean;
          try {
            ({ duplicate: locked } = await recordHitpayWebhookEvent(supabaseAdmin as any, {
              paymentRequestId: providerRef, eventType: "refund.processing", payload,
            }));
          } catch (error) {
            await releaseDedupeClaim(dedupeKey!, dedupeEventType!, orderId, payload);
            await logEvent({ event_type: eventType, order_id: orderId, signature_valid: true,
              http_status: 500, payload, error: `refund_lock_unavailable:${String(error)}` });
            return new Response("Refund claim unavailable", { status: 500 });
          }
          if (locked) {
            await releaseDedupeClaim(dedupeKey!, dedupeEventType!, orderId, payload);
            return new Response("Refund processing; retry later", { status: 503 });
          }
          try {
            const { data: order, error: orderErr } = await supabaseAdmin
              .from("orders").select("status,total_cents,currency,payment_mode,user_id")
              .eq("id", orderId).maybeSingle();
            if (orderErr) throw new Error(orderErr.message);
            const capturedCents = Number(priorPayment.amount_cents);
            const orderMode = orderPaymentMode(order as { payment_mode?: string | null } | null);
            const deliveryMode = deliveryModeFromSalt(verifiedWith);
            const bound = !!order &&
              String(priorPayment.provider_ref ?? "") === providerRef &&
              Number(order.total_cents) === capturedCents &&
              String(order.currency ?? "").toUpperCase() === String(priorPayment.currency ?? "").toUpperCase() &&
              (orderMode === "unknown" || deliveryMode === "unknown" || orderMode === deliveryMode);
            if (!bound || !["succeeded", "refunded"].includes(priorPayment.status)) {
              return acknowledgeReconciliation({ event_type: eventType, order_id: orderId,
                signature_valid: true, http_status: 200, payload, error: "refund_binding_mismatch" },
              "Refund binding mismatch — reconciliation required", dedupeKey, dedupeEventType);
            }
            const decision = await advanceHitpayRefundSnapshot({
              status: eventType!, amount: payload.amount,
              refundedAmount: payload.refunded_amount, currency: payload.currency,
              capturedCents, capturedCurrency: String(priorPayment.currency ?? ""),
            }, {
              readSettledCents: async () => {
                const { data, error } = await supabaseAdmin.from("refund_requests")
                  .select("amount_cents").eq("order_id", orderId).eq("status", "refunded");
                if (error) throw new Error(error.message);
                return (data ?? []).reduce((total, row) => total + Number(row.amount_cents), 0);
              },
              appendDelta: async (_deltaCents, cumulativeCents) => {
                const { data, error } = await (supabaseAdmin as any).rpc("record_hitpay_refund_snapshot", {
                  _payment_id: priorPayment.id, _cumulative: cumulativeCents,
                });
                if (error) throw new Error(error.message);
                if (data?.settled !== true && data?.stale !== true) throw new Error("Refund snapshot not confirmed");
                return data?.inserted ? "inserted" : "duplicate";
              },
              settleFull: async () => {
                const { data, error } = await (supabaseAdmin as any).rpc("record_hitpay_refund_snapshot", {
                  _payment_id: priorPayment.id, _cumulative: capturedCents,
                });
                if (error) throw new Error(error.message);
                if (data?.settled !== true) throw new Error("Refund settlement not confirmed");
                try {
                  const { recordStoreEvent } = await import("@/lib/store-events.server");
                  await recordStoreEvent({
                    event: "payment_refund",
                    order_id: orderId,
                    user_id: (order as any)?.user_id ?? null,
                    amount_cents: capturedCents,
                    currency: String(priorPayment.currency ?? ""),
                    mode: (await resolveHitpayCurrentMode()).mode === "sandbox" ? "preview" : "live",
                    event_id: orderId,
                  });
                } catch {
                  /* store funnel event is best-effort; ledger + reversal already committed */
                }
                await logAudit({
                  payment_id: priorPayment.id,
                  action: "webhook_refund_settled",
                  previous_status: priorPayment.status,
                  new_status: "refunded",
                  reason: `order ${orderId}: cumulative provider refund reached captured ${capturedCents}c ref=${providerRef ?? ""}`,
                });
              },
            });
            if (decision.kind === "duplicate") {
              // Equal partial snapshots can follow a recorded provider refund
              // whose local settlement failed. Acknowledge only after repair.
              const { data, error } = await (supabaseAdmin as any).rpc("record_hitpay_refund_snapshot", {
                _payment_id: priorPayment.id, _cumulative: parseMajorUnitsToCents(payload.refunded_amount),
              });
              if (error || (data?.settled !== true && data?.stale !== true)) {
                throw new Error(error?.message ?? "Refund reconciliation not confirmed");
              }
            }
            if (decision.kind === "reconcile") {
              return acknowledgeReconciliation({ event_type: eventType, order_id: orderId,
                payment_id: priorPayment.id, signature_valid: true, http_status: 200, payload,
                error: `refund_reconciliation_required:${decision.reason}` },
              "Refund evidence requires reconciliation", dedupeKey, dedupeEventType);
            }
            await logEvent({ event_type: eventType, order_id: orderId,
              payment_id: priorPayment.id, signature_valid: true, http_status: 200, payload,
              error: decision.kind === "stale" ? "stale_refund_snapshot_ignored" : null });
            return new Response("ok");
          } catch (error) {
            await logEvent({ event_type: eventType, order_id: orderId, signature_valid: true,
              http_status: 500, payload, error: `refund_processing_failed:${String(error)}` });
            await releaseDedupeClaim(dedupeKey!, dedupeEventType!, orderId, payload);
            return new Response("Refund processing failed", { status: 500 });
          } finally {
            await releaseDedupeClaim(providerRef, "refund.processing", orderId, payload);
          }
        }

        if (newPaymentStatus === "succeeded") {
          const storedProviderRef = String((priorPayment as any).provider_ref ?? "").trim();
          if (!storedProviderRef || !providerRef || storedProviderRef !== providerRef) {
            const reason = !storedProviderRef
              ? `payment ${priorPayment.id} has no persisted provider reference`
              : `provider reference ${providerRef ?? "missing"} does not match persisted reference ${storedProviderRef}`;
            await logAudit({
              payment_id: priorPayment.id,
              action: "webhook_provider_reference_unverified",
              previous_status: priorPayment.status,
              new_status: "pending",
              reason: `order ${orderId}: ${reason}`,
            });
            return acknowledgeReconciliation({
              event_type: eventType,
              order_id: orderId,
              payment_id: providerRef,
              signature_valid: true,
              http_status: 200,
              payload,
              error: `provider_reference_unverified: ${reason}`,
            }, "Payment reference held for reconciliation", dedupeKey, eventType);
          }
          const paymentVerdict = verifyProviderAmount(payload, {
            total_cents: Number((priorPayment as any).amount_cents),
            currency: String((priorPayment as any).currency ?? ""),
          });
          if (paymentVerdict.state !== "match") {
            return acknowledgeReconciliation({
              event_type: eventType,
              order_id: orderId,
              payment_id: providerRef,
              signature_valid: true,
              http_status: 200,
              payload,
              error: `payment_ledger_${paymentVerdict.state}: ${paymentVerdict.detail}`,
            }, "Payment held for reconciliation", dedupeKey, eventType);
          }
        }

        // Monotonic ledger: a payment already recorded `succeeded` must never
        // move backwards on a late 'failed' or 'pending' delivery. Statuses here
        // are different HitPay topics for the same money, and a failure topic
        // arriving after success describes an older event, not a refund — acting
        // on it would un-pay a paid order. Same redelivery shape as a mismatch:
        // acknowledge durably so the provider stops retrying a settled event.
        //
        // EXCEPTION: `refunded` and `partially_refunded` are legitimate
        // FORWARD transitions from `succeeded` (charge.updated carrying a
        // refund). They must not be blocked by this stale-event guard.
        if (
          priorPayment &&
          (priorPayment as any).status === "succeeded" &&
          newPaymentStatus !== "succeeded" &&
          newPaymentStatus !== "refunded" &&
          eventType !== "partially_refunded"
        ) {
          await logAudit({
            payment_id: providerRef,
            action: "webhook_stale_event_ignored",
            previous_status: "succeeded",
            new_status: "succeeded",
            reason: `order ${orderId}: '${eventType}' arrived after the payment was already recorded succeeded. Ledger left untouched.`,
          });
          return acknowledgeReconciliation({
            event_type: eventType,
            order_id: orderId,
            payment_id: providerRef,
            signature_valid: true,
            http_status: 200,
            payload,
            error: `stale_event_ignored: '${eventType}' after succeeded`,
          }, "Payment already recorded — ledger left untouched", dedupeKey, eventType);
        }

        // A missing payments row is a real defect, not a no-op: the customer was
        // sent to HitPay without one, so there is nothing here to mark succeeded.
        // Record it rather than letting an UPDATE that matched zero rows pass for
        // success. Measured 2026-09-05: the 2026-09-02/03 orders had no row at all.
        //
        // Order-level compare-and-swap for failure deliveries. The monotonic
        // guard above only stops a `succeeded` payment row moving backwards; a
        // settled order with a lagging payment row needs the order-level read
        // to stop the downgrade. A failure topic for an already-settled order
        // is stale by definition — the money moved and the order moved with
        // it — so it is parked before ANY write, ledger included, and answers
        // 200 without touching a row.
        if (newPaymentStatus === "failed") {
          const { data: failedGuard } = await supabaseAdmin
            .from("orders")
            .select("status")
            .eq("id", orderId)
            .maybeSingle();
          const guardStatus = String((failedGuard as any)?.status ?? "");
          if (DOWNGRADE_PROTECTED_STATUSES.has(guardStatus)) {
            await logAudit({
              payment_id: priorPayment.id,
              action: "webhook_stale_failure_ignored",
              previous_status: guardStatus,
              new_status: guardStatus,
              reason: `order ${orderId}: '${eventType}' arrived after the order was already '${guardStatus}'. Order left untouched.`,
            });
            return acknowledgeReconciliation({
              event_type: eventType,
              order_id: orderId,
              payment_id: providerRef,
              signature_valid: true,
              http_status: 200,
              payload,
              error: `stale_failure_ignored: '${eventType}' after '${guardStatus}'`,
            }, "Order already settled — failure event ignored", dedupeKey, eventType);
          }
        }
        const { data: updatedPayment, error: paymentUpdateError } = await supabaseAdmin
          .from("payments")
          .update({ status: newPaymentStatus })
          .eq("id", priorPayment.id)
          // The prior read is only a snapshot. Requiring that snapshot's
          // status here makes the transition compare-and-set: a late failure
          // cannot overwrite a concurrently committed success.
          .eq("status", priorPayment.status)
          .select("id")
          .maybeSingle();

        if (paymentUpdateError || !updatedPayment) {
          await logAudit({
            payment_id: providerRef,
            action: priorPayment ? "webhook_payment_update_failed" : "webhook_payment_row_missing",
            reason: paymentUpdateError
              ? `order ${orderId}: ${paymentUpdateError.message}`
              : `order ${orderId}: no hitpay payments row existed at webhook time`,
          });
          await logEvent({
            event_type: eventType, order_id: orderId, payment_id: providerRef,
            signature_valid: true, http_status: 500, payload,
            error: `payment_ledger_update_failed: ${paymentUpdateError?.message ?? "update matched no payment row"}`,
          });
          if (dedupeKey && eventType) {
            await releaseDedupeClaim(dedupeKey, eventType, orderId, payload);
          }
          return new Response("Payment ledger update failed", { status: 500 });
        }

        if (priorPayment && priorPayment.status !== newPaymentStatus) {
          await logAudit({
            payment_id: priorPayment.id,
            action: "webhook_status_change",
            previous_status: priorPayment.status,
            new_status: newPaymentStatus,
            reason: `hitpay webhook ref=${providerRef ?? ""}`,
          });
        }

        if (newPaymentStatus === "succeeded") {
          // NEVER let this write fail quietly. Until 2026-09-05 only `data` was
          // destructured, so a rejected UPDATE was indistinguishable from a
          // successful one and the handler still answered 200 - which tells HitPay
          // the event is settled and stops the retries. Six verified webhooks
          // between 2026-08-20 and 2026-09-03 returned 200 while their orders
          // stayed `pending`, and nobody could see it.
          const { data: order, error: orderUpdateError } = await supabaseAdmin
            .from("orders")
            .update({ status: "paid" })
            .eq("id", orderId)
            // Paid compare-and-set: only pending may become paid, so a
            // concurrent success topic cannot overwrite paid/packed/shipped.
            // Cast keeps the generated row-type union happy; the runtime value
            // still comes from the single helper source of truth.
            .eq("status", paidTransitionStatusPredicate() as "pending")
            .select(
              "id, user_id, notes, total_cents, currency, guest_email, guest_token, guest_expires_at, shipping_name, status",
            )
            .maybeSingle();

          // Write error: preserve fulfilment_failed / 500 / dedupe-release.
          if (orderUpdateError) {
            const reason = `${orderUpdateError.code ?? "error"}: ${orderUpdateError.message}`;
            await logAudit({
              payment_id: providerRef,
              action: "webhook_fulfilment_failed",
              previous_status: "pending",
              new_status: "paid",
              reason: `order ${orderId}: ${reason}`,
            });
            await logEvent({
              event_type: eventType,
              order_id: orderId,
              payment_id: providerRef,
              signature_valid: true,
              http_status: 500,
              payload,
              error: `fulfilment_failed: ${reason}`,
            });
            // Release the dedupe claim, or the retry we just asked for would be
            // answered "duplicate ignored" and the order could never recover.
            if (dedupeKey && eventType) {
              await releaseDedupeClaim(dedupeKey, eventType, orderId, payload);
            }
            return new Response("Order not fulfilled", { status: 500 });
          }

          // Zero-row CAS miss: another delivery won the pending->paid race, or
          // the order moved elsewhere. Re-read and classify; only the CAS
          // winner continues to the paid-order side effects below.
          if (!order || (order as any).status !== "paid") {
            // Row returned but a trigger left the status outside paid: fail
            // closed like any other fulfilment failure.
            if (order) {
              const reason = `status stayed '${(order as any).status}' after update`;
              await logAudit({
                payment_id: providerRef,
                action: "webhook_fulfilment_failed",
                previous_status: "pending",
                new_status: "paid",
                reason: `order ${orderId}: ${reason}`,
              });
              await logEvent({
                event_type: eventType,
                order_id: orderId,
                payment_id: providerRef,
                signature_valid: true,
                http_status: 500,
                payload,
                error: `fulfilment_failed: ${reason}`,
              });
              if (dedupeKey && eventType) {
                await releaseDedupeClaim(dedupeKey, eventType, orderId, payload);
              }
              return new Response("Order not fulfilled", { status: 500 });
            }
            const { data: casRow } = await supabaseAdmin
              .from("orders")
              .select("status")
              .eq("id", orderId)
              .maybeSingle();
            const currentStatus = (casRow as any)?.status ?? null;
            const resolution = resolvePaidOrderCasMiss(currentStatus);
            const alreadyFulfilledOrderRow =
              resolution.outcome === "already_fulfilled"
                ? ((await supabaseAdmin
                    .from("orders")
                    .select("id, user_id, notes, total_cents, currency")
                    .eq("id", orderId)
                    .maybeSingle()) as { data: any }).data ?? null
                : null;
            // CAS loser that arrived after fulfilment: ack 200, then run the
            // convergence path. Entitlement writes are idempotent
            // (insert-if-absent / conditional confirm), so a first delivery
            // that crashed between the CAS and its effects converges here
            // instead of stranding the customer as permanently
            // paid-but-unfulfilled. Receipt/admin messages replay with stable
            // provider idempotency keys after rechecking payment evidence. (RISK-A)
            if (resolution.outcome === "already_fulfilled") {
              try {
                await fulfilCompetitionEntitlement(orderId, alreadyFulfilledOrderRow);
                await replayPaidStoreMessages(orderId, providerRef, payload, verifiedWith, eventType);
              } catch {
                if (dedupeKey && eventType) {
                  await releaseDedupeClaim(dedupeKey, eventType, orderId, payload);
                }
                return new Response("Paid-order convergence unavailable", { status: 500 });
              }
              await logAudit({
                payment_id: providerRef,
                action: "webhook_cas_already_fulfilled",
                previous_status: String(currentStatus ?? ""),
                new_status: String(currentStatus ?? ""),
                reason: `order ${orderId}: '${eventType}' lost the paid CAS; order already '${currentStatus}'. Idempotent effects converged.`,
              });
              return acknowledgeReconciliation({
                event_type: eventType,
                order_id: orderId,
                payment_id: providerRef,
                signature_valid: true,
                http_status: 200,
                payload,
                error: `cas_already_fulfilled: status '${currentStatus}'`,
              }, "Order already fulfilled — delivery ignored", dedupeKey, eventType);
            }
            // Valid payment against a closed order: park for a human, no fulfil.
            if (resolution.outcome === "closed") {
              await logAudit({
                payment_id: providerRef,
                action: "webhook_cas_paid_after_order_closed",
                previous_status: String(currentStatus ?? ""),
                new_status: String(currentStatus ?? ""),
                reason: `order ${orderId}: payment succeeded but the order is '${currentStatus}'. Money was taken; reinstate or refund.`,
              });
              return acknowledgeReconciliation({
                event_type: eventType,
                order_id: orderId,
                payment_id: providerRef,
                signature_valid: true,
                http_status: 200,
                payload,
                error: `cas_paid_after_order_closed: status '${currentStatus}'`,
              }, "Order already closed — payment recorded for reconciliation", dedupeKey, eventType);
            }
            // Missing / conflict / still pending: fail closed so retry or
            // reconciliation remains possible.
            const reason = `cas_miss: update matched no row (status '${currentStatus ?? "missing"}', outcome '${resolution.outcome}')`;
            await logAudit({
              payment_id: providerRef,
              action: "webhook_fulfilment_failed",
              previous_status: "pending",
              new_status: "paid",
              reason: `order ${orderId}: ${reason}`,
            });
            await logEvent({
              event_type: eventType,
              order_id: orderId,
              payment_id: providerRef,
              signature_valid: true,
              http_status: 500,
              payload,
              error: `fulfilment_failed: ${reason}`,
            });
            if (dedupeKey && eventType) {
              await releaseDedupeClaim(dedupeKey, eventType, orderId, payload);
            }
            return new Response("Order not fulfilled", { status: 500 });
          }

          // Decisive server-side money event (dedup by order+event).
          try {
            const { recordStoreEvent } = await import("@/lib/store-events.server");
            await recordStoreEvent({
              event: "payment_success",
              order_id: orderId,
              user_id: (order?.user_id as string) ?? null,
              amount_cents: (order as any)?.total_cents ?? null,
              currency: (order as any)?.currency ?? null,
              // Was hardcoded "live", so every sandbox payment landed in the money
              // ledger as real revenue. ProductDetail.tsx:444 follows the same
              // sandbox -> "preview" convention rather than inventing a third value.
              // (2026-09-08: neither checkout fn records store events any more, so
              // no hardcoded site remains on the HitPay path. The two hardcoded
              // mode:"live" sites in admin.functions.ts are manual DuitNow/admin
              // approvals — human-verified real money with no sandbox equivalent.)
              mode: (await resolveHitpayCurrentMode()).mode === "sandbox" ? "preview" : "live",
              event_id: orderId,
            });
          } catch (e) {
            await reportNonFatal("store_events_paid", orderId, e, eventType);
          }

          await deliverPaidStoreMessages(orderId, order as Record<string, any>, eventType);
          try {
            const { checkAwaitingLicenseCodesAlert } = await import("@/lib/order-paid-fulfilment.server");
            await checkAwaitingLicenseCodesAlert(orderId);
          } catch (licErr) {
            await reportNonFatal("license_codes_alert", orderId, licErr, eventType);
          }

          // P1-1 + RISK-A: fulfilment authority lives HERE (a function
          // declaration at the paid-block scope), before BOTH the CAS-winner
          // path below and the CAS-miss convergence path above. Function
          // declarations hoist, so there is no use-before-declaration: the
          // convergence call at the top of the miss branch resolves to this
          // definition.
          //
          // `orders.notes` is customer-controlled (free-text field on the
          // store checkout) and carries NO fulfilment authority. The only
          // competition handle is `order_entitlements`, written by the trusted
          // checkout writers (startEntryCheckout / flex entry checkout) at
          // order creation. No binding row => ordinary store order => no
          // competition effect, however the notes read.
          //
          // Crash-safety: every effect below is idempotent
          // (insert-if-absent / conditional confirm UPDATE), so the
          // already_fulfilled CAS path reruns the same helper to convergence
          // instead of parking the customer as paid-but-unfulfilled forever.
          async function fulfilCompetitionEntitlement(
            paidOrderId: string,
            paidOrder: any,
          ): Promise<{ fulfilled: boolean; skipped: boolean }> {
            const { data: claim, error: claimError } = await supabaseAdmin.rpc(
              "fulfil_order_entitlement" as never,
              { _order_id: paidOrderId } as never,
            );
            if (claimError) {
              await reportNonFatal("competition_binding_claim", paidOrderId, claimError, eventType);
              return { fulfilled: false, skipped: false };
            }
            const binding = (claim ?? {}) as any;
            // No binding: ordinary store order. Silent skip (not an error).
            if (!binding || binding.ok !== true) {
              if (binding?.reason && binding.reason !== "no_binding" && binding.reason !== "already_fulfilled") {
                await reportNonFatal(
                  "competition_binding_claim",
                  paidOrderId,
                  new Error(`unexpected binding state: ${binding.reason}`),
                  eventType,
                );
              }
              return { fulfilled: false, skipped: true };
            }
            // Binding must describe THIS order: same payer, same priced total,
            // same currency. A mismatch is parked for a human — never fulfilled,
            // never silently skipped (the money moved).
            const payer = String(paidOrder?.user_id ?? "");
            const bindingUser = String(binding.user_id ?? "");
            const bindingCents = Number(binding.amount_cents);
            const orderCents = Number(paidOrder?.total_cents);
            const bindingCcy = String(binding.currency ?? "").toUpperCase();
            const orderCcy = String(paidOrder?.currency ?? "").toUpperCase();
            if (
              !payer || !bindingUser || payer !== bindingUser ||
              !Number.isSafeInteger(bindingCents) || bindingCents !== orderCents ||
              !bindingCcy || bindingCcy !== orderCcy
            ) {
              await logAudit({
                actor_id: payer || null,
                action: "competition_binding_mismatch",
                new_status: "pending",
                reason:
                  `order:${paidOrderId} binding kind=${binding.kind} target=${binding.target_id} ` +
                  `binding(user=${bindingUser},amount=${bindingCents},ccy=${bindingCcy}) ` +
                  `order(user=${payer},amount=${orderCents},ccy=${orderCcy})`,
                payment_id: priorPayment?.id ?? null,
              });
              await logEvent({
                event_type: eventType, order_id: paidOrderId,
                payment_id: priorPayment?.id ?? null,
                signature_valid: true, http_status: 200, payload,
                error: "competition_binding_mismatch: held for reconciliation",
              });
              return { fulfilled: false, skipped: false };
            }
            const tag = `${binding.kind}:${binding.target_id}`;
            try {
              if (binding.kind === "flex_entry") {
                const seasonId = String(binding.target_id);
                const divCode = String(binding.division_code ?? "");
                const { data: season } = await supabaseAdmin
                  .from("league_seasons")
                  .select("league_id")
                  .eq("id", seasonId)
                  .maybeSingle();
                let divisionId: string | null = null;
                if (season?.league_id) {
                  const code = divCode === "smart_placement" ? "C" : divCode;
                  const { data: div } = await supabaseAdmin
                    .from("league_divisions")
                    .select("id")
                    .eq("league_id", season.league_id)
                    .eq("code", code)
                    .maybeSingle();
                  divisionId = (div?.id as string) ?? null;
                  // Fallback — if the requested division doesn't exist for this
                  // league (e.g. smart_placement → C on a league with only A/B),
                  // place the player in the lowest available division by sort.
                  if (!divisionId) {
                    const { data: anyDiv } = await supabaseAdmin
                      .from("league_divisions")
                      .select("id, sort")
                      .eq("league_id", season.league_id)
                      .order("sort", { ascending: false })
                      .limit(1)
                      .maybeSingle();
                    divisionId = (anyDiv?.id as string) ?? null;
                  }
                }
                if (!divisionId) {
                  throw new Error(`flex division unresolvable for season ${seasonId}`);
                }
                const { data: existing } = await supabaseAdmin
                  .from("flex_players")
                  .select("id")
                  .eq("season_id", seasonId)
                  .eq("user_id", payer)
                  .maybeSingle();
                if (!existing?.id) {
                  const { error: flexInsErr } = await supabaseAdmin.from("flex_players").insert({
                    season_id: seasonId,
                    user_id: payer,
                    division_id: divisionId,
                    rating: 1500,
                    rating_deviation: 350,
                  } as any);
                  if (flexInsErr) throw new Error(`flex_players insert failed: ${flexInsErr.message}`);
                }
                await logAudit({
                  actor_id: payer,
                  action: "flex_entry_confirmed",
                  new_status: "active",
                  reason: `order:${paidOrderId} ${tag}`,
                  payment_id: priorPayment?.id ?? null,
                });
              } else if (binding.kind === "league_entry" || binding.kind === "tournament_entry") {
                const stamp = {
                  status: "confirmed" as any,
                  approved_by: payer,
                  approved_at: new Date().toISOString(),
                };
                if (binding.kind === "league_entry") {
                  const snapshot = await (supabaseAdmin as any).rpc("bind_legacy_team_currency", {
                    _team_id: String(binding.target_id),
                  });
                  if (snapshot.error) throw new Error("league_entry_snapshot_requires_review");
                  // Scoped to the captain: a webhook must never confirm a team
                  // the payer does not own, however the binding arrived.
                  const { data: teamRows, error: teamErr } = await supabaseAdmin
                    .from("league_teams")
                    .update(stamp)
                    .eq("id", String(binding.target_id))
                    .eq("captain_user_id", payer)
                    .eq("amount_cents", bindingCents)
                    .eq("currency" as any, bindingCcy)
                    .in("status", ["pending_payment", "confirmed"])
                    .select("id");
                  if (teamErr) throw new Error(`league_teams confirm failed: ${teamErr.message}`);
                  if (!teamRows || teamRows.length === 0) {
                    // Target gone or not owned: retries can never succeed.
                    // Park durably for a human instead of 500-looping forever.
                    await logAudit({
                      actor_id: payer,
                      action: `${binding.kind}_unmatched`,
                      new_status: "pending",
                      reason: `order:${paidOrderId} ${tag}: confirm matched no team (deleted or not captained by payer)`,
                      payment_id: priorPayment?.id ?? null,
                    });
                    await logEvent({
                      event_type: eventType, order_id: paidOrderId,
                      payment_id: priorPayment?.id ?? null,
                      signature_valid: true, http_status: 200, payload,
                      error: `${binding.kind}_unmatched: held for reconciliation`,
                    });
                    return { fulfilled: false, skipped: false };
                  }
                } else {
                  const { data: regRows, error: regErr } = await supabaseAdmin
                    .from("tournament_registrations")
                    .update(stamp)
                    .eq("id", String(binding.target_id))
                    .eq("user_id", payer)
                    .is("cancelled_at", null)
                    .select("id");
                  if (regErr) throw new Error(`tournament_registrations confirm failed: ${regErr.message}`);
                  if (!regRows || regRows.length === 0) {
                    await logAudit({
                      actor_id: payer,
                      action: `${binding.kind}_unmatched`,
                      new_status: "pending",
                      reason: `order:${paidOrderId} ${tag}: confirm matched no registration (deleted, cancelled, or not owned by payer)`,
                      payment_id: priorPayment?.id ?? null,
                    });
                    await logEvent({
                      event_type: eventType, order_id: paidOrderId,
                      payment_id: priorPayment?.id ?? null,
                      signature_valid: true, http_status: 200, payload,
                      error: `${binding.kind}_unmatched: held for reconciliation`,
                    });
                    return { fulfilled: false, skipped: false };
                  }
                }
                await logAudit({
                  actor_id: payer,
                  action: `${binding.kind}_confirmed`,
                  new_status: "confirmed",
                  reason: `order:${paidOrderId} ${tag}`,
                  payment_id: priorPayment?.id ?? null,
                });
              } else {
                throw new Error(`unknown entitlement kind: ${binding.kind}`);
              }
              return { fulfilled: true, skipped: false };
            } catch (e) {
              // Transient effect failure: durable record + throw so the caller
              // answers 500, releases the dedupe claim, and HitPay retries.
              // The retry re-runs these same idempotent writes to convergence.
              await reportNonFatal("competition_entitlement", paidOrderId, e, eventType);
              throw e;
            }
          };

          // CAS winner runs the entitlement exactly once (claim converges
          // duplicates); failures 500 so the retry path below converges.
          try {
            await fulfilCompetitionEntitlement(orderId, order);
          } catch {
            if (dedupeKey && eventType) {
              await releaseDedupeClaim(dedupeKey, eventType, orderId, payload);
            }
            return new Response("Competition entitlement not fulfilled", { status: 500 });
          }

          if (order?.user_id) {
            try {
              const { notifyUsers } = await import("@/lib/notify.server");
              await notifyUsers({
                userIds: [order.user_id as string],
                category: "general",
                title: "Payment received ✅",
                body: "Your order is confirmed and being prepared.",
                url: "/orders",
                source: "webhooks.hitpay",
                event: "order_paid",
                dedupeKey: `order_paid:${orderId}`,
              });
            } catch (e) {
              await reportNonFatal("participant_notify", orderId, e, eventType);
            }
          }
        } else if (newPaymentStatus === "failed") {
          // The stale-failure CAS above already parked settled orders before
          // any write, so reaching here means the order is still open.
          //
          // MONEY-03: a `failed` payment-request event is a declined attempt,
          // not a dead request — the customer can retry on the same HitPay
          // page. Leave the order pending (stock stays reserved); reservation
          // expiry closes it. Terminal topics (cancelled/expired) still close.
          const declinedAttempt = eventType === "failed";
          const { data: failedOrder } = declinedAttempt
            ? await supabaseAdmin
              .from("orders")
              .select("user_id, total_cents, currency")
              .eq("id", orderId)
              .maybeSingle()
            : await supabaseAdmin
              .from("orders")
              .update({ status: "failed" as any })
              .eq("id", orderId)
              .select("user_id, total_cents, currency")
              .maybeSingle();
          try {
            const { recordStoreEvent } = await import("@/lib/store-events.server");
            await recordStoreEvent({
              event: "payment_failure",
              order_id: orderId,
              user_id: (failedOrder?.user_id as string) ?? null,
              amount_cents: (failedOrder as any)?.total_cents ?? null,
              currency: (failedOrder as any)?.currency ?? null,
              mode: (await resolveHitpayCurrentMode()).mode === "sandbox" ? "preview" : "live",
              event_id: orderId,
            });
          } catch (e) {
            await reportNonFatal("store_events_failed", orderId, e, eventType);
          }
        }

        await logEvent({
          event_type: eventType,
          order_id: orderId,
          payment_id: priorPayment?.id ?? null,
          signature_valid: true,
          http_status: 200,
          payload,
        });

        return new Response("ok");
      },
    },
  },
});
