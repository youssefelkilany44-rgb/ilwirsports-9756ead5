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
  resolveWebhookSaltCandidates,
} from "@/lib/hitpay-runtime.server";
import { orderPaymentMode } from "@/lib/payment-mode";
import { captureVerifiedHitPayInstrument } from "@/lib/store/payment-instrument.server";
import { advanceHitpayRefundSnapshot } from "@/lib/refund/hitpay-snapshot.server";
import { resolveHitpayReference } from "@/lib/hitpay-reference";
import {
  parseRecurringBillingEvent,
  recurringEventRejection,
  recurringStatusAction,
} from "@/lib/hitpay-recurring-webhook";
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
  status = 200,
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
    if (/^refund_(reconciliation_required|reference_missing|binding_mismatch)/.test(row.error ?? "")) {
      // A parked refund snapshot means money may have moved at HitPay without the
      // ledger knowing. Alert the admins (best-effort, deduped per order + reason).
      try {
        const { notifyAdmins } = await import("@/lib/notify-admins.server");
        const reason = String(row.error).split(":")[0];
        await notifyAdmins({
          title: "Refund needs reconciliation",
          body: `A HitPay refund event was parked (${reason}). Check the order against the HitPay dashboard and record it with "Mark as refunded" if it was refunded.`,
          url: row.order_id ? `/admin/orders/${row.order_id}` : "/admin/payments",
          dedupeKey: `admin_refund_parked:${row.order_id ?? "none"}:${reason}`,
          event: "admin_refund_request",
          source: "hitpay-webhook.refund_parked",
          alsoEmail: true,
        });
      } catch {
        /* alert is best-effort; the webhook_events row is the durable record */
      }
    }
    return new Response(message, { status });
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
  // Sandbox charges are test results, not customer sales or delivery instructions.
  if (orderPaymentMode(order) === "sandbox") return;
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
  methodContext?:{headerVerified:boolean;headerObject:string},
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

  if(methodContext)await captureVerifiedHitPayInstrument({...methodContext,orderId,reference:providerRef,payload,saltName:verifiedWith});
  await deliverPaidStoreMessages(orderId, order as Record<string, any>, eventType, true);
}

/* ---------------------------------------------------------------------------
 * LES (Little Egypt Shop) branch - additive, LES-only.
 *
 * LES orders live in the shared `orders` table under store_slug
 * "littleegyptshop", keep their own ledger in les_payment_attempts, and use
 * the orders.id UUID as the HitPay reference_number. The ILWIR flow below was
 * built around ILWIR references, so a LES charge reached it and fell through
 * without marking anything paid. This recognises a LES order, marks it paid
 * once (amount and currency checked against the order), records the attempt,
 * and returns early. Every ILWIR branch below runs unchanged for anything that
 * is not a LES order, and the polling confirm stays as the backstop.
 * ------------------------------------------------------------------------- */
/**
 * Diagnostic shape of a membership webhook body: KEY NAMES ONLY, never values.
 *
 * A parked membership delivery keeps a summary (charge id, reference, amount,
 * status, all read from the top level) and a hash of the body, so when HitPay
 * cancelled subscriptions and we parked those deliveries, nothing recorded
 * where the subscription id actually sits in a recurring_billing.subscription_updated
 * body. This records the structure so the parser can be written against the real
 * shape instead of a guess. It carries no customer data: no strings, no ids, no
 * amounts, only key names, capped in depth and breadth so the row stays small.
 */
/**
 * 2026-12-15: the parked row stored only key names, so four signed deliveries
 * arrived and nothing in our own log said what they were about: reference,
 * amount, status and charge id were all null because they sit nested, and the
 * shape carried type names instead of values. Store the values themselves,
 * bounded and depth-limited so a hostile body cannot bloat the row.
 */
function membershipBodySnapshot(value: unknown, depth = 0): unknown {
  const MAX_KEYS = 60;
  const MAX_DEPTH = 4;
  const MAX_STRING = 240;
  if (value === null || value === undefined) return null;
  if (typeof value === "string") {
    const s = value.trim();
    if ((s.startsWith("{") && s.endsWith("}")) || (s.startsWith("[") && s.endsWith("]"))) {
      try { return membershipBodySnapshot(JSON.parse(s), depth + 1); } catch { return s.slice(0, MAX_STRING); }
    }
    return s.slice(0, MAX_STRING);
  }
  if (typeof value !== "object") return value;
  if (depth >= MAX_DEPTH) return Array.isArray(value) ? "[array]" : "[object]";
  if (Array.isArray(value)) return value.slice(0, 5).map((v) => membershipBodySnapshot(v, depth + 1));
  const keys = Object.keys(value as Record<string, unknown>).slice(0, MAX_KEYS);
  const out: Record<string, unknown> = {};
  for (const k of keys) out[k] = membershipBodySnapshot((value as Record<string, unknown>)[k], depth + 1);
  return out;
}

/** First non-empty value for any of these key names, at the top level or one level down. */
function pickDeep(value: unknown, keys: string[], depth = 0): unknown {
  if (!value || typeof value !== "object" || depth > 2) return null;
  const obj = value as Record<string, unknown>;
  for (const k of keys) {
    const v = obj[k];
    if (v !== null && v !== undefined && v !== "") return v;
  }
  for (const v of Object.values(obj)) {
    if (v && typeof v === "object" && !Array.isArray(v)) {
      const found = pickDeep(v, keys, depth + 1);
      if (found !== null) return found;
    }
  }
  return null;
}

function membershipBodyShape(value: unknown, depth = 0): unknown {
  const MAX_KEYS = 40;
  const MAX_DEPTH = 3;
  if (value === null || value === undefined) return null;
  if (typeof value === "string") {
    const s = value.trim();
    if ((s.startsWith("{") && s.endsWith("}")) || (s.startsWith("[") && s.endsWith("]"))) {
      try { return membershipBodyShape(JSON.parse(s), depth + 1); } catch { return "json_unparsed"; }
    }
    return "string";
  }
  if (typeof value !== "object") return typeof value;
  if (depth >= MAX_DEPTH) return Array.isArray(value) ? "array" : "object";
  if (Array.isArray(value)) return value.length ? [membershipBodyShape(value[0], depth + 1)] : [];
  const keys = Object.keys(value as Record<string, unknown>).sort().slice(0, MAX_KEYS);
  const out: Record<string, unknown> = {};
  for (const k of keys) out[k] = membershipBodyShape((value as Record<string, unknown>)[k], depth + 1);
  return out;
}

/**
 * R177: what a verified recurring-billing delivery stores about itself.
 *
 * Bounded, truncated and redacted. customer_email, customer_name and any phone field
 * are dropped: webhook_events is read by the admin surfaces, and a customer's address
 * is not needed to explain what a delivery did. Ids, status, amounts, currency,
 * timestamps and the billing URL stay, so a parked delivery can be read later and, if
 * the bytes ever need replaying, at least the provider state is on the row. The body
 * sha256 is recorded alongside, so the bytes stay verifiable even though they are gone.
 */
const RECURRING_STORAGE_KEYS = [
  "id",
  "status",
  "reference",
  "amount",
  "price",
  "currency",
  "cycle",
  "created_at",
  "updated_at",
  "expires_at",
  "total_charge",
  "times_charged",
  "times_to_be_charged",
  "business_recurring_plans_id",
  "payment_methods",
  "url",
  "webhook_retry_count",
] as const;

/**
 * R192: a delivery we could not interpret must be retried by the provider, not
 * acknowledged - a 200 here means the event is gone for good. But an endpoint that
 * fails repeatedly gets disabled, so this asks for a retry only while the provider's
 * own retry counter says retries remain, and always acknowledges once they do not.
 */
function membershipParkStatus(reason: string, body: Record<string, unknown> | null): number {
  if (reason !== "no_subscription_id_in_body") return 200;
  const billing =
    body && body.recurring_billing && typeof body.recurring_billing === "object"
      ? (body.recurring_billing as Record<string, unknown>)
      : null;
  const retryCount = Number(billing?.webhook_retry_count ?? 0);
  return Number.isFinite(retryCount) && retryCount < 5 ? 503 : 200;
}

function recurringBillingForStorage(payload: unknown): Record<string, unknown> | null {
  const body = payload && typeof payload === "object" && !Array.isArray(payload) ? (payload as Record<string, unknown>) : null;
  const billing =
    body && body.recurring_billing && typeof body.recurring_billing === "object" && !Array.isArray(body.recurring_billing)
      ? (body.recurring_billing as Record<string, unknown>)
      : null;
  if (!billing) return null;
  const out: Record<string, unknown> = {};
  for (const key of RECURRING_STORAGE_KEYS) {
    const value = billing[key];
    if (value === undefined) continue;
    if (typeof value === "string") out[key] = value.slice(0, 400);
    else if (typeof value === "number" || typeof value === "boolean" || value === null) out[key] = value;
    else if (Array.isArray(value))
      out[key] = value
        .slice(0, 8)
        .map((item) =>
          typeof item === "string" ? item.slice(0, 80) : typeof item === "number" || typeof item === "boolean" ? item : null,
        );
  }
  return out;
}

const LES_STORE_SLUG = "littleegyptshop";
const LES_PAID_STATUSES = new Set(["completed", "succeeded", "success", "paid"]);
const LES_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function handleLesHitpayEvent(args: {
  orderId: string | null;
  payload: Record<string, string>;
  eventType: string | null;
  providerRef: string | null;
}): Promise<Response | null> {
  const { orderId, payload, eventType, providerRef } = args;
  if (!orderId || !LES_UUID_RE.test(orderId)) return null;

  const { data: order } = await supabaseAdmin
    .from("orders")
    .select("id, store_slug, payment_method, total_cents, currency")
    .eq("id", orderId)
    .eq("store_slug", LES_STORE_SLUG)
    .maybeSingle();
  // Not a LES order: hand the delivery back to the ILWIR flow untouched.
  if (!order) return null;

  const lesOrder = order as {
    id: string;
    payment_method: string | null;
    total_cents: number | null;
    currency: string | null;
  };
  const status = String(payload.status ?? eventType ?? "").toLowerCase().trim();

  // A failed delivery is recorded, not just logged, matching the dedicated
  // LES webhook route: the order reads failed and the attempt stops being
  // "creating" so the orders page can offer Pay again.
  if (status === "failed") {
    await supabaseAdmin
      .from("orders")
      .update({ payment_method: "failed" })
      .eq("id", lesOrder.id)
      .eq("store_slug", LES_STORE_SLUG)
      .eq("payment_method", "hitpay");
    await supabaseAdmin
      .from("les_payment_attempts")
      .update({ status: "failed", updated_at: new Date().toISOString() })
      .eq("order_id", lesOrder.id)
      .eq("status", "creating");
    await logEvent({
      event_type: eventType,
      order_id: lesOrder.id,
      payment_id: providerRef,
      signature_valid: true,
      http_status: 200,
      payload: { les: true, status: payload.status ?? null },
      error: "les_payment_failed",
    });
    return new Response("ok", { status: 200 });
  }

  if (!LES_PAID_STATUSES.has(status)) {
    await logEvent({
      event_type: eventType,
      order_id: lesOrder.id,
      payment_id: providerRef,
      signature_valid: true,
      http_status: 200,
      payload: { les: true, status: payload.status ?? null },
      error: null,
    });
    return new Response("ok", { status: 200 });
  }

  // A paid delivery must match the order's own total, in the order's currency.
  const paidCents = parseMajorUnitsToCents(payload.amount ?? null);
  const paidCurrency = String(payload.currency ?? "").toUpperCase();
  if (
    paidCents === null ||
    paidCents !== lesOrder.total_cents ||
    paidCurrency !== String(lesOrder.currency ?? "").toUpperCase()
  ) {
    await logEvent({
      event_type: eventType,
      order_id: lesOrder.id,
      payment_id: providerRef,
      signature_valid: true,
      http_status: 200,
      payload: {
        les: true,
        status: payload.status ?? null,
        amount: payload.amount ?? null,
        currency: payload.currency ?? null,
        expected_cents: lesOrder.total_cents,
      },
      error: "les_amount_mismatch_parked",
    });
    return new Response("ok", { status: 200 });
  }

  const { error: orderError } = await supabaseAdmin
    .from("orders")
    .update({ payment_method: "paid" })
    .eq("id", lesOrder.id)
    .eq("store_slug", LES_STORE_SLUG)
    .neq("payment_method", "paid");
  if (orderError) {
    await logEvent({
      event_type: eventType,
      order_id: lesOrder.id,
      payment_id: providerRef,
      signature_valid: true,
      http_status: 500,
      payload: { les: true },
      error: `les_order_update_failed:${orderError.message}`,
    });
    return new Response("LES order update failed", { status: 500 });
  }

  if (providerRef && LES_UUID_RE.test(providerRef)) {
    await supabaseAdmin
      .from("les_payment_attempts")
      .update({ status: "completed", updated_at: new Date().toISOString() })
      .eq("order_id", lesOrder.id)
      .eq("provider_ref", providerRef);
  }

  await logEvent({
    event_type: eventType,
    order_id: lesOrder.id,
    payment_id: providerRef,
    signature_valid: true,
    http_status: 200,
    payload: {
      les: true,
      status: payload.status ?? null,
      amount: payload.amount ?? null,
      currency: payload.currency ?? null,
    },
    error: null,
  });
  return new Response("ok", { status: 200 });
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
        // R192: the flattened payload is for signature checking. Nested objects become
        // strings there, so anything that needs the real body (the recurring_billing
        // evidence) reads this instead.
        let parsedObject: Record<string, unknown> | null = null;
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
            parsedObject = parsed as Record<string, unknown>;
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
        const orderId = resolveHitpayReference(payload);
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
        // R177: live recurring-billing deliveries carry their id at recurring_billing.id,
        // which the top-level reads here never see - every one of them parked as
        // evidence-unbound. Parse the body once and let the parser's id win; the older
        // top-level paths stay as fallbacks inside the parser.
        const recurringEvent = parseRecurringBillingEvent(payload);
        const recurringBillingId =
          recurringEvent?.subscriptionId || payload.recurring_billing_id || payload.subscription_id || null;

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
          // Candidate NAMES only. A six-hex fingerprint of a salt is still a derivative of that
          // salt, and it is written into a table that admin surfaces read: it lets anyone holding
          // the log check a guessed salt offline. The owner needs to know WHICH variable was tried,
          // which the name answers on its own, and never anything derived from its value.
          const tried = candidatesToTry.map((c) => c.name).join(", ");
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
            error: `Invalid signature${isHeaderDelivery ? " (header delivery — put EVERY endpoint's salt from Developers → Webhooks in HITPAY_<MODE>_WEBHOOK_SALT, comma-separated)" : ""}. Salt candidates tried: ${tried || "none configured"}`,
          });
          // The refusal is already recorded above, honestly, with signature_valid false. The audit
          // recorder is for money movement and none happened here; its row for this branch carried
          // signature_valid true, which is the one thing an audit trail must never be.
          return new Response("Invalid signature", { status: 401 });
        }

        // LES store: a separate store in the shared orders table with its own
        // attempt ledger. Handled here, before any ILWIR branch, and returns
        // early. Null means "not a LES order" and the ILWIR flow runs as before.
        const lesWebhookResponse = await handleLesHitpayEvent({
          orderId,
          payload,
          eventType,
          providerRef,
        });
        if (lesWebhookResponse) return lesWebhookResponse;

        // Membership charge authority is independent of Store payment-request
        // dedupe. A recurrent delivery without binding is still membership
        // evidence; never fall through to an order or club entitlement.
        const {isMembershipDelivery,strictMembershipSignedMode,parseMembershipCharge,applyBoundMembershipCharge}
          = await import("@/lib/membership-charge.server");
        if(isMembershipDelivery(payload,headerObject)){
          const evidenceHash=createHash("sha256").update(rawBody).digest("hex");
          const park=async(reason:string,status=200)=>acknowledgeReconciliation({
            event_type:eventType,order_id:null,payment_id:payload.id??null,signature_valid:true,
            http_status:200,payload:{body_sha256:evidenceHash,
              reference:orderId??pickDeep(payload,["reference","reference_number"])??null,
              subscription_id:recurringBillingId??pickDeep(payload,["subscription_id","recurring_billing_id"])??null,
              charge_id:payload.id??pickDeep(payload,["charge_id","id"])??null,
              status:(payload.status??pickDeep(payload,["status"]))??null,
              amount:(payload.amount??pickDeep(payload,["amount","total"]))??null,
              currency:(payload.currency??pickDeep(payload,["currency"]))??null,
              // 2026-12-15: real values, not key names. The next unexplained
              // delivery has to be answerable from our own log.
              body:membershipBodySnapshot(payload),
              body_shape:membershipBodyShape(payload),
              // R177: the recurring_billing object itself, bounded and redacted, so a
              // parked delivery explains what the provider said instead of only its shape.
              recurring_billing: recurringBillingForStorage(parsedObject ?? payload)},
            error:"membership_"+reason,
          },status===200?"Membership delivery recorded for reconciliation":"Membership delivery unreadable — retry",null,null,status);
          try{
            if(!isHeaderDelivery)return park("raw_signature_required");
            const {membershipWebhookSaltEvidence}=await import("@/lib/hitpay-runtime.server");
            const saltEvidence=await membershipWebhookSaltEvidence();
            const mode=strictMembershipSignedMode(rawBody,headerSig,saltEvidence);
            if(!mode){
              const hasLiveKeys=saltEvidence.some(e=>e.mode==="live");
              if(hasLiveKeys){
                await logEvent({
                  event_type:eventType,order_id:null,payment_id:payload.id??null,signature_valid:true,
                  http_status:503,payload:{body_sha256:evidenceHash,reference:orderId??pickDeep(payload,["reference","reference_number"])??null,
                    subscription_id:recurringBillingId??pickDeep(payload,["subscription_id","recurring_billing_id"])??null,
                    charge_id:payload.id??pickDeep(payload,["charge_id","id"])??null,
                    status:(payload.status??pickDeep(payload,["status"]))??null,
                    amount:(payload.amount??pickDeep(payload,["amount","total"]))??null,
                    currency:(payload.currency??pickDeep(payload,["currency"]))??null,
                    body:membershipBodySnapshot(payload)},
                  error:"membership_environment_unverified_retry",
                });
                return new Response("Membership webhook environment unverified — retry",{status:503});
              }
              return park("environment_unverified");
            }
            // R177: a body the parser read but cannot use parks with the parser's own
            // reason, so the row says why instead of falling through to a charge shape.
            if (recurringEvent) {
              const rejection = recurringEventRejection(recurringEvent);
              if (rejection) return park(rejection, membershipParkStatus(rejection, parsedObject));
            }
            const evidence=parseMembershipCharge(JSON.parse(rawBody),mode,headerObject,headerType);
            if(!evidence){
              // R166: Handle verified subscription cancellation / expiry / suspension webhooks
              // using real membership_provider_subscriptions schema + dedupe BEFORE mutation.
              // R177: when the parser read this body its status is the authority, and its
              // terminal set decides whether anything ends. Legacy top-level bodies keep
              // the string checks they had.
              const rawStatus = String(recurringEvent?.status ?? payload?.status ?? headerType ?? "").toLowerCase();
              const isCancelOrExpire =
                Boolean(recurringBillingId) &&
                (recurringEvent
                  ? recurringStatusAction(recurringEvent.status) === "end_subscription"
                  : rawStatus.includes("cancel") || rawStatus.includes("expir") || rawStatus.includes("suspend"));
              if (isCancelOrExpire && recurringBillingId) {
                const isExpired =
                  rawStatus.includes("expir") ||
                  rawStatus.includes("suspend") ||
                  rawStatus === "inactive" ||
                  rawStatus === "completed";
                const cancelDedupeType = isExpired ? "membership_expired" : "membership_cancelled";
                try {
                  const { duplicate } = await recordHitpayWebhookEvent(supabaseAdmin as any, {
                    paymentRequestId: recurringBillingId,
                    eventType: cancelDedupeType,
                    payload,
                  });
                  if (duplicate) return new Response("ok", { status: 200 });
                } catch {
                  return new Response("Membership cancellation dedupe unavailable", { status: 503 });
                }
                const { data: subRow } = await (supabaseAdmin as any)
                  .from("membership_provider_subscriptions")
                  .select("id, user_id, tier, recurring_billing_id, status, notes")
                  .eq("recurring_billing_id", recurringBillingId)
                  .maybeSingle();
                if (subRow?.id && subRow?.user_id) {
                  const { data: memRow } = await (supabaseAdmin as any)
                    .from("memberships")
                    .select("id, payment_mode, status")
                    .eq("user_id", subRow.user_id)
                    .eq("recurring_billing_id", recurringBillingId)
                    .eq("payment_mode", mode)
                    .maybeSingle();
                  if (memRow?.id) {
                    await (supabaseAdmin as any)
                      .from("membership_provider_subscriptions")
                      .update({
                        status: isExpired ? "expired" : "cancelled",
                        notes: `${subRow.notes ? `${subRow.notes} | ` : ""}hitpay_${isExpired ? "expired" : "cancelled"}_${new Date().toISOString()}`,
                      })
                      .eq("id", subRow.id);
                    await (supabaseAdmin as any)
                      .from("memberships")
                      .update(isExpired ? { status: "expired" } : { cancel_at_period_end: true })
                      .eq("user_id", subRow.user_id)
                      .eq("recurring_billing_id", recurringBillingId)
                      .eq("payment_mode", mode)
                      .eq("status", "active");
                    await logEvent({
                      event_type: eventType,
                      order_id: null,
                      payment_id: payload.id ?? null,
                      signature_valid: true,
                      http_status: 200,
                      payload: {
                        body_sha256: evidenceHash,
                        subscription_id: recurringBillingId,
                        status: recurringEvent?.status ?? payload.status ?? null,
                        mode,
                        lifecycle_action: isExpired ? "expired" : "cancelled",
                        recurring_billing: recurringBillingForStorage(payload),
                      },
                      error: null,
                    });
                    return new Response("ok", { status: 200 });
                  }
                }
              }
              // R177: a recurring body whose status cannot end anything parks with a reason
              // that says so, instead of the charge-shaped default.
              return park(recurringEvent ? "recurring_status_not_terminal" : "charge_evidence_unbound_or_non_charge");
            }
            const result=await applyBoundMembershipCharge(evidence,
              (name,args)=>(supabaseAdmin as any).rpc(name,args));
            if(result.state==="held")return park(result.reason);
            // Atomic DB receipt already records the charge or failure.
            // No sandbox customer messages or duplicate effects.
            if(result.state==="applied"&&mode==="live"){
              try{
                const {sendMembershipReceipt}=await import("@/lib/membership-emails.server");
                const r=await sendMembershipReceipt({userId:result.user_id,tier:result.tier,eventId:result.event_id,
                  isRenewal:result.phase==="renewal"});
                if(!r.ok && r.reason!=="duplicate")await reportNonFatal("membership_receipt",result.event_id,r.reason??"receipt_failed",eventType);
              }catch(e){await reportNonFatal("membership_receipt",result.event_id,e,eventType);}
            }
            return new Response("ok",{status:200});
          }catch{
            // No generic dedupe claim to release. Re-delivery is safe at the
            // atomic membership charge ledger, including lost responses.
            return new Response("Membership confirmation unavailable",{status:503});
          }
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
                await replayPaidStoreMessages(orderId, providerRef, payload, verifiedWith, eventType,{headerVerified:validHeader,headerObject});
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
            // Visibility only. A payment against a closed order means money was
            // taken and the customer has no open order, so the owner has to hear
            // about it rather than find it in reconciliation. Wrapped on purpose:
            // nothing here may change the response the provider receives, because
            // a 500 would make HitPay retry a payment we have already recorded.
            try {
              const { notifyAdmins } = await import("@/lib/notify-admins.server");
              await notifyAdmins({
                title: "Payment received for a closed order",
                body: `HitPay confirmed a payment for order ${orderId}, which is ${closedStatus}. Money was taken and the order is not open - reinstate it or refund it from the HitPay dashboard.`,
                url: `/admin/orders/${orderId}`,
                dedupeKey: `admin_paid_after_close:${orderId}:${closedStatus}`,
                event: "admin_paid_after_close",
                source: "hitpay-webhook.paid_after_closed",
                alsoEmail: true,
              });
            } catch (notifyError) {
              console.warn("[hitpay-webhook] paid-after-closed notification failed", notifyError);
            }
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
              await replayPaidStoreMessages(orderId, providerRef, payload, verifiedWith, eventType,{headerVerified:validHeader,headerObject});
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
          if ((orderMode === "sandbox" && deliveryMode !== "sandbox") || (orderMode !== "unknown" && deliveryMode !== "unknown" && orderMode !== deliveryMode)) {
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
                    mode: orderPaymentMode(order) === "sandbox" ? "preview" : "live",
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

        if (newPaymentStatus === "succeeded") await captureVerifiedHitPayInstrument({headerVerified:validHeader,headerObject,saltName:verifiedWith,orderId,reference:providerRef,payload});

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
          const settledOrderStatus = "paid" as const;
          const { data: order, error: orderUpdateError } = await supabaseAdmin
            .from("orders")
            .update({ status: settledOrderStatus, paid_at: new Date().toISOString() })
            .eq("id", orderId)
            // Paid compare-and-set: only pending may become paid, so a
            // concurrent success topic cannot overwrite paid/packed/shipped.
            // Cast keeps the generated row-type union happy; the runtime value
            // still comes from the single helper source of truth.
            .eq("status", paidTransitionStatusPredicate() as "pending")
            .select(
              "id, user_id, notes, total_cents, currency, guest_email, guest_token, guest_expires_at, shipping_name, shipping_phone, status, payment_mode",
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
                await replayPaidStoreMessages(orderId, providerRef, payload, verifiedWith, eventType,{headerVerified:validHeader,headerObject});
              } catch (error) {
                await logEvent({
                  event_type: eventType, order_id: orderId, payment_id: priorPayment.id,
                  signature_valid: true, http_status: 500, payload,
                  error: `competition_convergence_failed: ${String(error)}`.slice(0, 500),
                });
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
              mode: orderPaymentMode(order) === "sandbox" ? "preview" : "live",
              event_id: orderId,
            });
          } catch (e) {
            await reportNonFatal("store_events_paid", orderId, e, eventType);
          }

          // Do NOT send buyer/admin paid-order confirmations until the
          // authoritative entitlement fulfilment has completed. A webhook may
          // have valid captured money but still fail the competition RPC;
          // notifying early falsely promises delivery and makes retries noisy.
          // Replay already fulfils first and sends messages second.

          // Both first delivery and replay call the same transactional authority.
          // The function declaration is hoisted for the replay branch above.
          async function fulfilCompetitionEntitlement(
            paidOrderId: string,
            _paidOrder: unknown,
          ): Promise<{ fulfilled: boolean; skipped: boolean }> {
            const { fulfilOrderCompetitionEntitlement } = await import("@/lib/order-paid-fulfilment.server");
            return fulfilOrderCompetitionEntitlement(paidOrderId);
          }

          // CAS winner runs the entitlement exactly once (claim converges
          // duplicates); failures 500 so the retry path below converges.
          try {
            await fulfilCompetitionEntitlement(orderId, order);
          } catch (error) {
            await logEvent({
              event_type: eventType, order_id: orderId, payment_id: priorPayment.id,
              signature_valid: true, http_status: 500, payload,
              error: `competition_fulfilment_failed: ${String(error)}`.slice(0, 500),
            });
            if (dedupeKey && eventType) {
              await releaseDedupeClaim(dedupeKey, eventType, orderId, payload);
            }
            return new Response("Competition entitlement not fulfilled", { status: 500 });
          }

          // A verified payment is necessary but not sufficient to tell a
          // customer their competition entry was delivered. Confirm only after
          // the transactionally guarded fulfilment RPC has succeeded/skipped.
          await deliverPaidStoreMessages(orderId, order as Record<string, any>, eventType);
          try {
            const { checkAwaitingLicenseCodesAlert } = await import("@/lib/order-paid-fulfilment.server");
            if (orderPaymentMode(order) !== "sandbox") await checkAwaitingLicenseCodesAlert(orderId);
          } catch (licErr) {
            await reportNonFatal("license_codes_alert", orderId, licErr, eventType);
          }

          if (order?.user_id && orderPaymentMode(order) !== "sandbox") {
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

          // R166: Server-side Meta CAPI + TikTok Events API Purchase conversion
          // (deduplicated with browser pixel via event_id = orderId; live mode only;
          // content_ids match Google/Meta/TikTok feeds via catalogVariantItemId).
          if (orderPaymentMode(order) === "live") {
            try {
              const [{ dispatchServerPurchaseConversions }, { catalogVariantItemId }] = await Promise.all([
                import("@/lib/commerce-capi.server"),
                import("@/lib/store-catalog-event-id"),
              ]);
              const [{ data: itemRows }, { data: attrOrderRow }] = await Promise.all([
                (supabaseAdmin as any)
                  .from("order_items")
                  .select("variant_id, product_variants(product_id)")
                  .eq("order_id", orderId),
                (supabaseAdmin as any)
                  .from("orders")
                  .select("shipping_phone, attribution")
                  .eq("id", orderId)
                  .maybeSingle(),
              ]);
              const contentIds: string[] = Array.isArray(itemRows)
                ? itemRows
                    .map((r: any) => {
                      const vid = String(r?.variant_id ?? "").trim();
                      const pid = String(r?.product_variants?.product_id ?? "").trim();
                      return (pid && vid ? catalogVariantItemId(pid, vid) : vid) || "";
                    })
                    .filter((id): id is string => Boolean(id))
                : [];
              let buyerEmail: string | null = (order as any)?.guest_email ?? null;
              if (!buyerEmail && (order as any)?.user_id) {
                try {
                  const { data: authUser } = await supabaseAdmin.auth.admin.getUserById(String((order as any).user_id));
                  buyerEmail = authUser?.user?.email ?? null;
                } catch {
                  // Best-effort email lookup
                }
              }
              const attr = ((attrOrderRow as any)?.attribution ?? {}) as Record<string, any>;
              await dispatchServerPurchaseConversions({
                orderId,
                value: Number((order as any)?.total_cents ?? 0) / 100,
                currency: String((order as any)?.currency ?? "MYR"),
                email: buyerEmail,
                phone: (attrOrderRow as any)?.shipping_phone ?? (order as any)?.shipping_phone ?? null,
                externalId: (order as any)?.user_id ?? null,
                fbc: typeof attr.fbc === "string" ? attr.fbc : null,
                fbp: typeof attr.fbp === "string" ? attr.fbp : null,
                ttclid: typeof attr.ttclid === "string" ? attr.ttclid : null,
                ttp: typeof attr.ttp === "string" ? attr.ttp : null,
                contentIds,
                eventSourceUrl: "https://ilwirsports.app/checkout/success",
              });
            } catch (capiErr) {
              await reportNonFatal("commerce_capi", orderId, capiErr, eventType);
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
              .select("user_id, total_cents, currency, payment_mode")
              .eq("id", orderId)
              .maybeSingle()
            : await supabaseAdmin
              .from("orders")
              .update({ status: "failed" as any })
              .eq("id", orderId)
              .select("user_id, total_cents, currency, payment_mode")
              .maybeSingle();
          try {
            const { recordStoreEvent } = await import("@/lib/store-events.server");
            await recordStoreEvent({
              event: "payment_failure",
              order_id: orderId,
              user_id: (failedOrder?.user_id as string) ?? null,
              amount_cents: (failedOrder as any)?.total_cents ?? null,
              currency: (failedOrder as any)?.currency ?? null,
              mode: orderPaymentMode(failedOrder) === "sandbox" ? "preview" : "live",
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
