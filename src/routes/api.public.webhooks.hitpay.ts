import { createFileRoute } from "@tanstack/react-router";
import { logPaymentAudit } from "@/lib/payment-audit.server";
import { verifyProviderAmount } from "@/lib/provider-amount-check";
import { createHmac, timingSafeEqual } from "crypto";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  recordHitpayWebhookEvent,
  releaseHitpayWebhookEvent,
} from "@/lib/hitpay-idempotency.server";
import { resolveHitpayMode, resolveWebhookSalts, webhookDeliveryMode } from "@/lib/hitpay-mode";
import { orderPaymentMode } from "@/lib/payment-mode";
import { parseEntryTag, ENTRY_TAG_LEAGUE } from "@/lib/entry-checkout.server";
import {
  paidTransitionStatusPredicate,
  resolvePaidOrderCasMiss,
} from "@/lib/order-paid-transition";

// HitPay HMAC: SHA256 over key=value sorted alphabetically (excluding hmac field), key = salt
export function verifyHmac(payload: Record<string, string>, salt: string | null | undefined): boolean {
  if (typeof salt !== "string" || salt.length === 0) return false;
  const sig = payload.hmac;
  if (!sig) return false;
  const keys = Object.keys(payload)
    .filter((k) => k !== "hmac")
    .sort();
  const src = keys.map((k) => `${k}${payload[k]}`).join("");
  const expected = createHmac("sha256", salt).update(src).digest("hex");
  try {
    return sig.length === expected.length && timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
  } catch {
    return false;
  }
}

export function verifyHeaderHmac(rawBody: string, headerSig: string | null | undefined, salt: string | null | undefined): boolean {
  if (typeof salt !== "string" || salt.length === 0) return false;
  if (!headerSig) return false;
  const cleanSig = headerSig.trim().toLowerCase();
  const expected = createHmac("sha256", salt).update(rawBody).digest("hex").toLowerCase();
  try {
    return cleanSig.length === expected.length && timingSafeEqual(Buffer.from(cleanSig), Buffer.from(expected));
  } catch {
    return false;
  }
}

const CLOSED_ORDER_STATUSES = new Set(["cancelled", "abandoned", "failed", "refunded"]);
const FULFILLED_ORDER_STATUSES = new Set(["paid", "packed", "shipped", "delivered"]);
const DOWNGRADE_PROTECTED_STATUSES = new Set([...FULFILLED_ORDER_STATUSES, "refunded"]);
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
]);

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

async function acknowledgeReconciliation(
  row: Parameters<typeof logEvent>[0],
  message: string,
  dedupeKey: string | null,
  eventType: string | null,
) {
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

async function reportNonFatal(step: string, orderId: string | null, error: unknown, eventType: string | null = null) {
  const message = error instanceof Error ? error.message : String(error);
  console.warn(`[hitpay] ${step} failed`, message);
  await logAudit({
    payment_id: null,
    order_id: orderId,
    action: `webhook_step_failed:${step}`,
    reason: `order ${orderId ?? "unknown"}: ${message}`.slice(0, 500),
  });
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

export const Route = createFileRoute("/api/public/webhooks/hitpay")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const salts = resolveWebhookSalts();
        if (salts.length === 0) {
          await logEvent({ http_status: 500, payload: null, error: "no HitPay salt configured (HITPAY_SALT / HITPAY_SANDBOX_SALT / HITPAY_LIVE_SALT)" });
          return new Response("Not configured", { status: 500 });
        }

        const ct = request.headers.get("content-type") || "";
        const headerSig = request.headers.get("hitpay-signature") || request.headers.get("x-hitpay-signature") || request.headers.get("x-signature") || null;
        let rawBody = "";
        let payload: Record<string, string> = {};
        try {
          rawBody = await request.text();
          if (ct.includes("application/json")) {
            const parsed = JSON.parse(rawBody || "{}");
            if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("payload_not_object");
            for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
              payload[k] = v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
            }
          } else {
            const form = new URLSearchParams(rawBody);
            form.forEach((v, k) => { payload[k] = String(v); });
          }
        } catch (e) {
          await logEvent({ http_status: 400, payload: null, error: `payload_parse_failed: ${(e as Error).message}` });
          return new Response("Bad request", { status: 400 });
        }

        const isHeaderDelivery = Boolean(headerSig && ct.includes("application/json"));
        let validHeader = false;
        let valid = false;
        let verifiedWith: string | null = null;
        for (const candidate of salts) {
          const headerOk = isHeaderDelivery ? verifyHeaderHmac(rawBody, headerSig, candidate.value) : false;
          const bodyOk = verifyHmac(payload, candidate.value);
          if (headerOk || bodyOk) {
            validHeader = headerOk;
            valid = bodyOk;
            verifiedWith = candidate.name;
            break;
          }
        }
        const signatureVerified = valid || validHeader;
        const orderId = payload.reference_number || payload.reference || null;
        const eventType = (payload.status || payload.event || payload.topic || request.headers.get("hitpay-topic") || "").toLowerCase().trim() || null;
        const providerRef = payload.payment_request_id || payload.payment_id || payload.id || null;
        const recurringBillingId = payload.recurring_billing_id || payload.subscription_id || null;

        if (!signatureVerified) {
          await logEvent({ event_type: eventType, order_id: orderId, signature_valid: false, http_status: 401, payload, error: `Invalid signature (tried ${salts.length} salt${salts.length === 1 ? "" : "s"})` });
          await logAudit({ payment_id: providerRef, action: "webhook_rejected", reason: `Invalid signature for order ${orderId ?? "unknown"}, topic ${eventType ?? "unknown"}` });
          return new Response("Invalid signature", { status: 401 });
        }

        const isRecognized = !eventType || RECOGNIZED_STORE_TOPICS.has(eventType) || RECOGNIZED_MEMBERSHIP_TOPICS.has(eventType);
        if (!isRecognized) {
          await logEvent({ event_type: eventType, order_id: orderId, payment_id: providerRef, signature_valid: true, http_status: 200, payload, error: `unknown_topic_ignored:${eventType}` });
          return new Response("Unknown topic ignored", { status: 200 });
        }

        const dedupeKey = providerRef ?? orderId ?? recurringBillingId;
        if (dedupeKey && eventType) {
          let duplicate = false;
          try {
            ({ duplicate } = await recordHitpayWebhookEvent(supabaseAdmin as any, { paymentRequestId: dedupeKey, eventType, payload }));
          } catch (e) {
            await logEvent({ event_type: eventType, order_id: orderId, payment_id: providerRef, signature_valid: true, http_status: 500, payload, error: `dedupe_unavailable: ${(e as Error).message}` });
            throw e;
          }
          if (duplicate) {
            await logEvent({ event_type: eventType, order_id: orderId, payment_id: providerRef, signature_valid: true, http_status: 200, payload, error: "duplicate ignored" });
            return new Response("duplicate ignored", { status: 200 });
          }
        }

        const isMembershipInitial = !!orderId && orderId.startsWith("mem_");
        const isMembershipRenewal = !isMembershipInitial && !!recurringBillingId;
        if (isMembershipInitial || isMembershipRenewal) {
          try {
            const intentQuery = supabaseAdmin.from("membership_billing_intents").select("*").order("created_at", { ascending: false }).limit(1);
            const { data: intentRows, error: intentLookupError } = isMembershipInitial ? await intentQuery.eq("id", orderId!.slice(4)) : await intentQuery.eq("recurring_billing_id", recurringBillingId!);
            if (intentLookupError) throw new Error(`membership intent lookup failed: ${intentLookupError.message}`);
            const intent = (intentRows ?? [])[0];
            if (!intent) {
              return acknowledgeReconciliation({ event_type: eventType, order_id: orderId ?? recurringBillingId, payment_id: providerRef, signature_valid: true, http_status: 200, payload, error: "membership_intent_missing: held for reconciliation" }, "Membership intent not found — held for reconciliation", dedupeKey, eventType);
            }
            const status = eventType === "completed" || eventType === "succeeded" || eventType === "charged" || eventType === "active" ? "active" : eventType === "failed" || eventType === "past_due" ? "past_due" : eventType === "cancelled" || eventType === "canceled" ? "cancelled" : null;
            if (status) {
              if (status === "active") {
                const amountVerdict = verifyProviderAmount(payload, { total_cents: Number(intent.amount_cents), currency: String(intent.currency ?? "") });
                if (amountVerdict.state === "mismatch") {
                  return acknowledgeReconciliation({ event_type: eventType, order_id: orderId ?? recurringBillingId, payment_id: providerRef, signature_valid: true, http_status: 200, payload, error: `membership_${amountVerdict.state}: ${amountVerdict.detail}` }, "Membership payment held for reconciliation", dedupeKey, eventType);
                }
              }
              const dedupeRef = providerRef ?? recurringBillingId ?? intent.id;
              const eventId = isMembershipInitial && status === "active" ? `hitpay:membership-initial:${intent.id}` : `hitpay:${dedupeRef}:${eventType}`;
              const { data: rpcResult, error: rpcError } = await supabaseAdmin.rpc("apply_membership_event", { _event_id: eventId, _event_type: eventType ?? "unknown", _user_id: intent.user_id, _tier: intent.tier as any, _cycle: intent.cycle, _status: status as any, _provider: "hitpay", _provider_ref: recurringBillingId ?? intent.recurring_billing_id ?? intent.provider_ref ?? providerRef ?? eventId, _payload: payload as any });
              if (rpcError || !rpcResult || (rpcResult as any).ok !== true) throw new Error(`membership event RPC failed: ${rpcError?.message ?? "no successful result"}`);
            }
          } catch (e) {
            await logEvent({ event_type: eventType, order_id: orderId ?? recurringBillingId, payment_id: providerRef, signature_valid: true, http_status: 500, payload, error: `membership_fulfilment_failed: ${(e as Error).message}` });
            if (dedupeKey && eventType) await releaseDedupeClaim(dedupeKey, eventType, orderId ?? recurringBillingId, payload);
            return new Response("Membership event failed", { status: 500 });
          }
          await logEvent({ event_type: eventType, order_id: orderId ?? recurringBillingId, signature_valid: true, http_status: 200, payload }, true);
          return new Response("ok");
        }

        if (!orderId) {
          await logEvent({ event_type: eventType, signature_valid: true, http_status: 200, payload, error: "Missing reference_number" });
          return new Response("ok");
        }

        const newPaymentStatus = eventType === "completed" || eventType === "succeeded" ? "succeeded" : eventType === "failed" ? "failed" : "pending";

        if (newPaymentStatus === "succeeded") {
          const { data: orderForCheck, error: orderLookupError } = await supabaseAdmin.from("orders").select("total_cents, currency, status, payment_mode").eq("id", orderId).maybeSingle();
          if (orderLookupError || !orderForCheck) {
            const reason = orderLookupError ? `${orderLookupError.code ?? "error"}: ${orderLookupError.message}` : `order ${orderId} was not found`;
            await logAudit({ payment_id: providerRef, action: orderLookupError ? "webhook_order_lookup_failed" : "webhook_order_missing", reason });
            if (dedupeKey && eventType) await releaseDedupeClaim(dedupeKey, eventType, orderId, payload);
            return new Response("Order lookup failed", { status: 500 });
          }
          const verdict = verifyProviderAmount(payload, orderForCheck as any);
          if (verdict.state !== "match") {
            return acknowledgeReconciliation({ event_type: eventType, order_id: orderId, payment_id: providerRef, signature_valid: true, http_status: 200, payload, error: `${verdict.state}: ${verdict.detail}` }, "Payment held for reconciliation", dedupeKey, eventType);
          }
          const closedStatus = String((orderForCheck as any).status ?? "");
          if (CLOSED_ORDER_STATUSES.has(closedStatus)) {
            return acknowledgeReconciliation({ event_type: eventType, order_id: orderId, payment_id: providerRef, signature_valid: true, http_status: 200, payload, error: `paid_after_order_closed: status '${closedStatus}'` }, "Order already closed — payment recorded for reconciliation", dedupeKey, eventType);
          }
          if (FULFILLED_ORDER_STATUSES.has(closedStatus)) {
            return acknowledgeReconciliation({ event_type: eventType, order_id: orderId, payment_id: providerRef, signature_valid: true, http_status: 200, payload, error: `already_fulfilled_ignored: status '${closedStatus}'` }, "Order already fulfilled — delivery ignored", dedupeKey, eventType);
          }
          const orderMode = orderPaymentMode(orderForCheck as { payment_mode?: string | null });
          const deliveryMode = deliveryModeFromSalt(verifiedWith);
          if (orderMode !== "unknown" && deliveryMode !== "unknown" && orderMode !== deliveryMode) {
            return acknowledgeReconciliation({ event_type: eventType, order_id: orderId, payment_id: providerRef, signature_valid: true, http_status: 200, payload, error: `mode_mismatch: ${deliveryMode}-signed delivery for ${orderMode}-stamped order` }, "Payment environment does not match the order — left pending for reconciliation", dedupeKey, eventType);
          }
        }

        const { data: priorPayment, error: paymentLookupError } = await supabaseAdmin.from("payments").select("id, status, provider_ref, amount_cents, currency").eq("order_id", orderId).eq("provider", "hitpay").maybeSingle();
        if (paymentLookupError || !priorPayment) {
          if (dedupeKey && eventType) await releaseDedupeClaim(dedupeKey, eventType, orderId, payload);
          return new Response("Payment ledger unavailable", { status: 500 });
        }

        if (priorPayment.status === "succeeded" && newPaymentStatus !== "succeeded") {
          return acknowledgeReconciliation({ event_type: eventType, order_id: orderId, payment_id: providerRef, signature_valid: true, http_status: 200, payload, error: `stale_event_ignored: '${eventType}' after succeeded` }, "Payment already recorded — ledger left untouched", dedupeKey, eventType);
        }

        const { data: updatedPayment, error: paymentUpdateError } = await supabaseAdmin.from("payments").update({ status: newPaymentStatus }).eq("id", priorPayment.id).eq("status", priorPayment.status).select("id").maybeSingle();
        if (paymentUpdateError || !updatedPayment) {
          if (dedupeKey && eventType) await releaseDedupeClaim(dedupeKey, eventType, orderId, payload);
          return new Response("Payment ledger update failed", { status: 500 });
        }

        if (newPaymentStatus === "succeeded") {
          const { data: order, error: orderUpdateError } = await supabaseAdmin
            .from("orders")
            .update({ status: "paid" })
            .eq("id", orderId)
            .eq("status", paidTransitionStatusPredicate())
            .select("id, user_id, notes, total_cents, currency, guest_email, guest_token, shipping_name, status")
            .maybeSingle();

          if (orderUpdateError) {
            if (dedupeKey && eventType) await releaseDedupeClaim(dedupeKey, eventType, orderId, payload);
            return new Response("Order not fulfilled", { status: 500 });
          }

          if (!order || (order as any).status !== "paid") {
            const { data: currentRow, error: rereadError } = await supabaseAdmin.from("orders").select("status").eq("id", orderId).maybeSingle();
            if (rereadError) {
              if (dedupeKey && eventType) await releaseDedupeClaim(dedupeKey, eventType, orderId, payload);
              return new Response("Order not fulfilled", { status: 500 });
            }
            const miss = resolvePaidOrderCasMiss((currentRow as any)?.status);
            if (miss.acknowledge && miss.outcome === "already_fulfilled") {
              return acknowledgeReconciliation({ event_type: eventType, order_id: orderId, payment_id: providerRef, signature_valid: true, http_status: 200, payload, error: `already_fulfilled_ignored: status '${String((currentRow as any)?.status ?? "")}'` }, "Order already fulfilled — delivery ignored", dedupeKey, eventType);
            }
            if (miss.acknowledge && miss.outcome === "closed") {
              return acknowledgeReconciliation({ event_type: eventType, order_id: orderId, payment_id: providerRef, signature_valid: true, http_status: 200, payload, error: `paid_after_order_closed: status '${String((currentRow as any)?.status ?? "")}'` }, "Order already closed — payment recorded for reconciliation", dedupeKey, eventType);
            }
            if (dedupeKey && eventType) await releaseDedupeClaim(dedupeKey, eventType, orderId, payload);
            return new Response("Order not fulfilled", { status: 500 });
          }

          try {
            const { recordStoreEvent } = await import("@/lib/store-events.server");
            await recordStoreEvent({ event: "payment_success", order_id: orderId, user_id: (order?.user_id as string) ?? null, amount_cents: (order as any)?.total_cents ?? null, currency: (order as any)?.currency ?? null, mode: resolveHitpayMode() === "sandbox" ? "preview" : "live", event_id: orderId });
          } catch (e) {
            await reportNonFatal("store_events_paid", orderId, e, eventType);
          }

          if (order?.user_id) {
            try {
              const { notifyUsers } = await import("@/lib/notify.server");
              await notifyUsers({ userIds: [order.user_id as string], category: "general", title: "Payment received ✅", body: "Your order is confirmed and being prepared.", url: "/orders", source: "webhooks.hitpay", event: "order_paid", dedupeKey: `order_paid:${orderId}` });
            } catch (e) {
              await reportNonFatal("participant_notify", orderId, e, eventType);
            }
          }
        } else if (newPaymentStatus === "failed") {
          await supabaseAdmin.from("orders").update({ status: "failed" as any }).eq("id", orderId);
        }

        await logEvent({ event_type: eventType, order_id: orderId, payment_id: priorPayment?.id ?? null, signature_valid: true, http_status: 200, payload });
        return new Response("ok");
      },
    },
  },
});
