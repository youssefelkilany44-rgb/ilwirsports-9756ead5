import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { PaymentRow, RefundRailId } from "./rail";
import { getRefundAdapter } from "./adapters";
import { orderPaymentMode } from "@/lib/payment-mode";
import type { HitpayMode } from "@/lib/hitpay-mode";
import { resolveHitpayRuntime } from "@/lib/hitpay-runtime.server";
import { hitpayApiRefundsEnabled, REFUND_DASHBOARD_ONLY_MESSAGE } from "./dashboard-only";

/** Labels of the live `payment_status` enum that mean "money was captured". */
export const CAPTURED_PAYMENT_STATUSES = ["succeeded", "refunded"] as const;

/**
 * The refund must go back through the environment the money came in on.
 * Resolved from the ORDER row, never from ambient HITPAY_MODE and never from
 * the caller. `unknown` (rows predating orders.payment_mode) fails closed:
 * guessing sends either a live payment id to the sandbox API or a sandbox id
 * with live credentials.
 */
export async function resolveOrderRefundMode(
  admin: any,
  orderId: string,
): Promise<HitpayMode> {
  const { data: order, error } = await admin
    .from("orders")
    .select("id, payment_mode")
    .eq("id", orderId)
    .maybeSingle();
  if (error) throw new Error(`REFUND_ORDER_LOOKUP_FAILED: ${error.message}`);
  if (!order) throw new Error(`REFUND_ORDER_NOT_FOUND: no order "${orderId}".`);
  const mode = orderPaymentMode(order as { payment_mode?: string | null });
  if (mode !== "sandbox" && mode !== "live") {
    throw new Error(
      `REFUND_MODE_UNKNOWN: order "${orderId}" has no recorded payment environment. Refund it through the provider dashboard and record it manually rather than guessing sandbox or live.`,
    );
  }
  return mode;
}

export { hitpayApiRefundsEnabled, REFUND_DASHBOARD_ONLY_MESSAGE };

export interface RefundOrderInput {
  orderId: string;
  amount?: number;
  idempotencyKey: string;
  reason?: string;
  restock?: boolean;
  rail?: never; // Negative control: rail passed by caller must be rejected
  [key: string]: unknown;
}

export interface RefundOrderResult {
  status: "refunded" | "UNVERIFIED" | "processing" | "failed";
  providerRef: string | null;
  railId: RefundRailId;
  amount: number;
  alreadyApplied: boolean;
}

/**
 * Server-side Admin Authorization Gate (FR-044, S-R05)
 * Refuses non-admin callers server-side.
 */
export const REFUND_ROLES = ["admin", "store_manager"] as const;

export async function assertRefundAdmin(supabase: any, userId: string): Promise<void> {
  if (!userId) throw new Error("FORBIDDEN_NOT_ADMIN: Missing authenticated actor.");
  // Owner decision 2026-09-30: admin AND store_manager may issue refunds.
  for (const role of REFUND_ROLES) {
    const { data, error } = await supabase.rpc("has_role", {
      _user_id: userId,
      _role: role,
    });
    if (error || (data !== true && data !== false)) {
      throw new Error("AUTH_CHECK_FAILED: Refund role check could not be verified.");
    }
    if (data === true) return;
  }
  throw new Error("FORBIDDEN_NOT_ADMIN: Only administrators or store managers can execute refunds.");
}

/**
 * Core refund execution logic.
 * Resolves rail from the order's payment row, checks idempotency ledger
 * (with key-to-payload binding), enforces the cumulative refund cap across
 * partial refunds, dispatches to adapter, persists providerRef, and settles:
 * full cumulative refunds delegate effects to updatePaymentStatus, while
 * partial refunds leave payment status and inventory untouched and write a
 * durable admin_partial_refund audit row instead.
 */
export async function executeRefundOrder(
  input: RefundOrderInput,
  context: { supabase: any; userId: string },
): Promise<RefundOrderResult> {
  const { supabase, userId } = context;

  // 1. Enforce Admin Authorization server-side (S-R05)
  await assertRefundAdmin(supabase, userId);

  // 2. Reject caller-supplied rail (S-R04 negative control)
  if ("rail" in input && (input as any).rail !== undefined) {
    throw new Error(
      "INVALID_ARGUMENT: Caller cannot specify 'rail'. Rail is resolved strictly from the order's payment row.",
    );
  }

  if (!input.idempotencyKey || !input.idempotencyKey.trim()) {
    throw new Error("INVALID_ARGUMENT: idempotencyKey is required for refund execution.");
  }

  // 3. Check idempotency ledger (FR-046). A read failure here means the ledger
  // is unreachable — refuse rather than call the provider unprotected.
  const { data: existing, error: ledgerReadErr } = await (supabaseAdmin as any)
    .from("refund_requests")
    .select("*")
    .eq("idempotency_key", input.idempotencyKey)
    .maybeSingle();

  if (ledgerReadErr) {
    throw new Error(
      `REFUND_LEDGER_UNAVAILABLE: cannot read the refund ledger (${ledgerReadErr.message}). Refusing to call the provider without exactly-once protection.`,
    );
  }

  // 3b. Cumulative refund ledger: all non-failed refund attempts for this
  // order. A single settled row must NOT block later partial refunds; the
  // cap is enforced on the cumulative refunded total instead (see step 5).
  const { data: pastRefunds, error: pastErr } = await (supabaseAdmin as any)
    .from("refund_requests")
    .select("id, idempotency_key, amount_cents, status")
    .eq("order_id", input.orderId)
    .in("status", ["refunded", "processing", "UNVERIFIED"]);

  if (pastErr) {
    throw new Error(`REFUND_LEDGER_UNAVAILABLE: ${pastErr.message}`);
  }

  // 4. Resolve a captured payment, not a newer failed/pending attempt.
  // Spec 017 FR-017-01 (D-030): `payments.status` is the `payment_status` enum
  // = pending | succeeded | failed | refunded | pending_review. The old filter
  // also listed "paid" and "partially_refunded", which are NOT labels of that
  // enum, so PostgREST rejected the whole query and every refund died with
  // ORDER_PAYMENT_NOT_FOUND. Partial refunds leave the row `succeeded`; the
  // cumulative cap below comes from refund_requests, not this status.
  const { data: paymentRow, error: pErr } = await (supabaseAdmin.from("payments") as any)
    .select("*")
    .eq("order_id", input.orderId)
    .in("status", [...CAPTURED_PAYMENT_STATUSES])
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (pErr) {
    // A query error is NOT "no payment" — never hide it behind that message.
    throw new Error(`ORDER_PAYMENT_READ_FAILED: ${pErr.message}`);
  }
  if (!paymentRow) {
    throw new Error(`ORDER_PAYMENT_NOT_FOUND: No captured payment found for order "${input.orderId}".`);
  }

  // 5. Validate amount
  const totalCaptured = paymentRow.amount_cents ?? 0;
  const refundAmount = input.amount !== undefined ? input.amount : totalCaptured;

  // A `failed` ledger row is, by construction, an attempt that NEVER reached
  // the provider (failOwnedClaim / post-claim re-read failure; a provider
  // exception is recorded as UNVERIFIED, never failed). Returning it as
  // "alreadyApplied" made the order permanently unrefundable through the
  // admin button, whose key is the fixed `refund:<order>:full` (live
  // 2026-10-08: order 26ba7c6d after a missing-credentials attempt). Such a
  // key may be re-claimed — atomically, so two retries cannot both proceed.
  // The actual re-claim happens at the claim point (step 7), after every
  // pre-provider validation, so a validation error never strands the row.
  const retryFailedKey = Boolean(existing && existing.status === "failed" && !existing.provider_ref);
  if (retryFailedKey && (existing.order_id !== input.orderId || existing.amount_cents !== refundAmount)) {
    throw new Error(
      "IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD: The idempotency key has already been used with different order or amount parameters.",
    );
  }

  if (existing && !retryFailedKey) {
    // Idempotency key parameter binding: a replay must describe the exact
    // same (order, amount) that was previously executed. A key reused with
    // different parameters is rejected, never silently absorbed.
    if (existing.order_id !== input.orderId || existing.amount_cents !== refundAmount ||
        (existing.restock_requested != null && existing.restock_requested !== (input.restock === true))) {
      throw new Error(
        "IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD: The idempotency key has already been used with different order or amount parameters.",
      );
    }
    if (existing.status === "refunded") {
      await settleRecordedRefund(input.idempotencyKey);
    }
    return {
      status: existing.status as any,
      providerRef: existing.provider_ref,
      railId: existing.rail_id as RefundRailId,
      amount: existing.amount_cents,
      alreadyApplied: true,
    };
  }

  // Concurrency guard (pre-claim fail-fast): another refund for this order
  // is still in flight. (A row carrying this request's own key already
  // returned above, so any processing row here belongs to a different key.)
  // This check is intentionally repeated AFTER the atomic claim below: the
  // pre-claim read can race a parallel distinct-key request, so the
  // post-claim re-query is authoritative and the provider is never called
  // until it passes.
  const inFlight = (pastRefunds ?? []).find(
    (r: any) => (r.status === "processing" || r.status === "UNVERIFIED") && r.idempotency_key !== input.idempotencyKey,
  );
  if (inFlight) {
    throw new Error(
      "REFUND_ALREADY_IN_FLIGHT: Another refund for this order is processing or UNVERIFIED. Reconciliation is required before a new refund.",
    );
  }

  const totalRefundedSoFar = (pastRefunds ?? [])
    .filter((r: any) => r.status === "refunded")
    .reduce((sum: number, r: any) => sum + (r.amount_cents || 0), 0);

  if (refundAmount <= 0) {
    throw new Error("INVALID_AMOUNT: Refund amount must be greater than zero.");
  }
  if (refundAmount > totalCaptured) {
    throw new Error(
      `EXCEEDS_CAPTURED_AMOUNT / INVALID_AMOUNT: Refund amount (${refundAmount}) exceeds total captured amount (${totalCaptured}).`,
    );
  }
  if (totalRefundedSoFar + refundAmount > totalCaptured) {
    throw new Error(
      `EXCEEDS_CAPTURED_AMOUNT / INVALID_AMOUNT: Cumulative refund amount (${totalRefundedSoFar + refundAmount}) exceeds total captured amount (${totalCaptured}). Available to refund: ${Math.max(0, totalCaptured - totalRefundedSoFar)} cents.`,
    );
  }
  let isFullyRefunded = totalRefundedSoFar + refundAmount >= totalCaptured;

  // 6. Resolve rail from payment row
  let railId: RefundRailId;
  // Live rows carry `provider`; legacy/test rows carry `payment_method`.
  const method = String(paymentRow.payment_method || paymentRow.provider || "").toLowerCase();
  if (method === "duitnow" || method === "manual_duitnow" || method === "manual") {
    railId = "manual-duitnow";
  } else if (
    paymentRow.hitpay_payment_id ||
    paymentRow.provider_ref ||
    method === "hitpay" ||
    method === "card"
  ) {
    railId = "hitpay-online";
  } else {
    railId = "hitpay-online";
  }

  // Dashboard-only: refuse the HitPay API rail BEFORE claiming the ledger key
  // or contacting the provider.
  if (railId === "hitpay-online" && !hitpayApiRefundsEnabled()) {
    throw new Error(REFUND_DASHBOARD_ONLY_MESSAGE);
  }

  // A submitted DuitNow receipt proves the purchase, not that a bank refund
  // was sent. This API has no operator-bank-reference workflow; fail before
  // claiming the refund ledger rather than parking a fictitious provider call.
  if (railId === "manual-duitnow" && !(paymentRow as any).payment_ref?.trim()) {
    throw new Error("MANUAL_REFUND_REQUIRES_BANK_TRANSFER: reconcile the completed bank refund with an administrator before recording settlement");
  }

  // 6b. Resolve the payment environment BEFORE claiming the idempotency key,
  // so an unrefundable (unknown-mode) order does not burn the key on a stuck
  // "processing" row.
  const refundMode =
    railId === "hitpay-online" ? await resolveOrderRefundMode(supabaseAdmin, input.orderId) : null;

  // 7. Claim the idempotency key BEFORE contacting the provider. The UNIQUE
  // constraint is the exactly-once guarantee; a failed insert means another
  // request already owns this refund, so we must not call the provider.
  // R1: the claim is the serialization point. The cumulative cap is
  // re-evaluated AFTER the claim (authoritative post-claim re-query below),
  // so two parallel distinct-key requests cannot both observe a stale total
  // and both call the provider.
  // A failed key is re-claimed with a compare-and-set (failed → processing):
  // exactly one concurrent retry can win; the loser makes no provider call.
  async function reclaimFailedKey(): Promise<{ error: { message: string } | null }> {
    const { data, error } = await (supabaseAdmin as any)
      .from("refund_requests")
      .update({
        status: "processing",
        restock_requested: input.restock === true,
        reason: input.reason ?? existing?.reason ?? null,
        response_payload: { retry_of_failed_attempt: existing?.response_payload ?? null },
        updated_at: new Date().toISOString(),
      })
      .eq("idempotency_key", input.idempotencyKey)
      .eq("status", "failed")
      .is("provider_ref", null)
      .select("id");
    if (error) return { error };
    if (!data || data.length !== 1) return { error: { message: "failed attempt was already re-claimed" } };
    return { error: null };
  }
  const { error: claimErr } = retryFailedKey
    ? await reclaimFailedKey()
    : await (supabaseAdmin as any).from("refund_requests").insert({
        payment_id: paymentRow.id,
        restock_requested: input.restock === true,
        order_id: input.orderId,
        idempotency_key: input.idempotencyKey,
        rail_id: railId,
        amount_cents: refundAmount,
        reason: input.reason ?? null,
        status: "processing",
        created_at: new Date().toISOString(),
      });

  if (claimErr) {
    throw new Error(
      `REFUND_ALREADY_IN_FLIGHT: could not claim refund key "${input.idempotencyKey}" (${claimErr.message}). No provider call was made.`,
    );
  }

  // 7b. Authoritative post-claim cap re-check (R1 concurrency serialization).
  // Re-read the ledger AFTER owning our processing row, counting settled
  // refunds plus OTHER in-flight rows. On violation the owned row is marked
  // failed (key stays burned for audit) and the provider is never called.
  const { data: postRefunds, error: postErr } = await (supabaseAdmin as any)
    .from("refund_requests")
    .select("id, idempotency_key, amount_cents, status, created_at")
    .eq("order_id", input.orderId)
    .in("status", ["refunded", "processing", "UNVERIFIED"]);

  if (postErr) {
    await (supabaseAdmin as any)
      .from("refund_requests")
      .update({
        status: "failed",
        response_payload: { error: `post-claim ledger re-read failed: ${postErr.message}` },
        updated_at: new Date().toISOString(),
      })
      .eq("idempotency_key", input.idempotencyKey);
    throw new Error(
      `REFUND_LEDGER_UNAVAILABLE: post-claim ledger re-read failed (${postErr.message}). No provider call was made.`,
    );
  }

  const postRefundedTotal = (postRefunds ?? [])
    .filter((r: any) => r.status === "refunded")
    .reduce((sum: number, r: any) => sum + (r.amount_cents || 0), 0);
  const othersProcessing = (postRefunds ?? []).filter(
    (r: any) => r.status === "processing" && r.idempotency_key !== input.idempotencyKey,
  );
  const othersProcessingTotal = othersProcessing.reduce(
    (sum: number, r: any) => sum + (r.amount_cents || 0),
    0,
  );

  async function failOwnedClaim(reason: string): Promise<void> {
    try {
      await (supabaseAdmin as any)
        .from("refund_requests")
        .update({
          status: "failed",
          response_payload: { error: reason },
          updated_at: new Date().toISOString(),
        })
        .eq("idempotency_key", input.idempotencyKey);
    } catch {
      // Cleanup is best-effort; the original cap violation remains the error.
    }
  }

  // Unknown outcomes reserve their whole requested amount. They cannot lose
  // an earliest-claim race: the provider may already have moved the money.
  if ((postRefunds ?? []).some(
    (r: any) => r.status === "UNVERIFIED" && r.idempotency_key !== input.idempotencyKey,
  )) {
    const reason =
      "REFUND_ALREADY_IN_FLIGHT: Another refund for this order is UNVERIFIED. Reconciliation is required before a new refund.";
    await failOwnedClaim(reason);
    throw new Error(reason);
  }

  // Pure overdraft: settled refunds plus this request already exceed capture,
  // regardless of any concurrent in-flight rows.
  if (postRefundedTotal + refundAmount > totalCaptured) {
    const reason =
      `EXCEEDS_CAPTURED_AMOUNT / INVALID_AMOUNT: Cumulative refund amount (${postRefundedTotal + refundAmount}) exceeds total captured amount (${totalCaptured}). Available to refund: ${Math.max(0, totalCaptured - postRefundedTotal)} cents.`;
    await failOwnedClaim(reason);
    throw new Error(reason);
  }

  // Concurrent over-cap: settled + other in-flight + this request exceeds
  // capture. Earliest processing claim wins so one request can still succeed;
  // later claims fail closed without calling the provider.
  if (postRefundedTotal + othersProcessingTotal + refundAmount > totalCaptured) {
    const processingForOrder = (postRefunds ?? [])
      .filter((r: any) => r.status === "processing")
      .slice()
      .sort((a: any, b: any) => {
        const ca = String(a.created_at ?? "");
        const cb = String(b.created_at ?? "");
        if (ca && cb && ca !== cb) return ca < cb ? -1 : 1;
        return String(a.id ?? "") < String(b.id ?? "") ? -1 : String(a.id ?? "") > String(b.id ?? "") ? 1 : 0;
      });
    const earliest = processingForOrder[0];
    const ownIsEarliest =
      !earliest || earliest.idempotency_key === input.idempotencyKey;
    if (!ownIsEarliest) {
      const reason =
        `EXCEEDS_CAPTURED_AMOUNT / INVALID_AMOUNT: Cumulative refund amount (${postRefundedTotal + othersProcessingTotal + refundAmount}) exceeds total captured amount (${totalCaptured}) including ${othersProcessing.length} in-flight refund(s). Available to refund: ${Math.max(0, totalCaptured - postRefundedTotal - othersProcessingTotal)} cents.`;
      await failOwnedClaim(reason);
      throw new Error(reason);
    }
    // Own claim is earliest: proceed; the later in-flight rows will fail
    // their own post-claim checks and never reach the provider.
  } else if (othersProcessing.length > 0) {
    // Within cap but another refund is in flight: preserve strict
    // serialization (R0 REFUND_ALREADY_IN_FLIGHT). Fail the owned claim so no
    // orphan processing row blocks future retries, and never call the provider.
    const reason =
      "REFUND_ALREADY_IN_FLIGHT: Another refund for this order is currently processing. Retry shortly.";
    await failOwnedClaim(reason);
    throw new Error(reason);
  }

  // Fresh authoritative totals for settlement decisions below.
  isFullyRefunded = postRefundedTotal + refundAmount >= totalCaptured;

  // 8. Dispatch to rail adapter, bound to the order's own payment environment
  // C2-05: the key comes from the one resolver, pinned to the ORDER's environment (Vault, then env).
  // It never comes from the ambient mode, so a live payment id cannot meet a sandbox key.
  const adapter =
    railId === "hitpay-online" && refundMode
      ? getRefundAdapter(railId, {
          mode: refundMode,
          apiKey: (await resolveHitpayRuntime({ mode: refundMode })).apiKey,
        })
      : getRefundAdapter(railId);
  let adapterResult: { providerRef: string; amount: number };
  try {
    adapterResult = await adapter.refund(paymentRow as PaymentRow, refundAmount, input.idempotencyKey);
  } catch (err: any) {
    // An exception is not proof the provider rejected the refund. Keep the
    // amount reserved and the key burned until the outcome is reconciled.
    const { error: persistErr } = await (supabaseAdmin as any)
      .from("refund_requests")
      .update({
        status: "UNVERIFIED",
        response_payload: { error: err instanceof Error ? err.message : String(err) },
        updated_at: new Date().toISOString(),
      })
      .eq("idempotency_key", input.idempotencyKey);
    if (persistErr) {
      throw new Error(
        `REFUND_LEDGER_PERSIST_FAILED: provider outcome is unknown and the UNVERIFIED write failed (${persistErr.message}). The processing claim remains reserved; reconciliation required.`,
      );
    }
    throw err;
  }

  // 9. Status verification: no providerRef means UNVERIFIED, never refunded (FR-047, S-R12).
  // The provider must also confirm the exact requested amount: a missing,
  // non-positive, or mismatched amount is UNVERIFIED, never refunded.
  const hasProviderRef = Boolean(adapterResult.providerRef && adapterResult.providerRef.trim().length > 0);
  const amountVerified =
    typeof adapterResult.amount === "number" &&
    adapterResult.amount > 0 &&
    adapterResult.amount === refundAmount;
  const finalStatus = hasProviderRef && amountVerified ? "refunded" : "UNVERIFIED";

  // 10. Persist provider reference in ledger (R1 fail-closed). A failed
  // processing->refunded/UNVERIFIED write must NEVER be reported as success:
  // the caller would believe money moved while the ledger still says
  // processing. Throw so settlement is skipped and reconciliation can see it.
  const { error: ledgerPersistErr } = await (supabaseAdmin as any)
    .from("refund_requests")
    .update({
      status: finalStatus,
      provider_ref: adapterResult.providerRef || null,
      updated_at: new Date().toISOString(),
    })
    .eq("idempotency_key", input.idempotencyKey);

  if (ledgerPersistErr) {
    throw new Error(
      `REFUND_LEDGER_PERSIST_FAILED: provider ${railId} returned ${finalStatus} with ref "${adapterResult.providerRef || ""}" but the refund ledger update failed (${ledgerPersistErr.message}). Settlement skipped; reconciliation required. Refund is NOT confirmed.`,
    );
  }

  // 11. Settlement policy: only a FULL cumulative refund flips the payment
  // and order to "refunded" (with opt-in restock). A partial refund must NOT
  // touch the payment status and must NOT auto-restock; it is recorded as a
  // durable audit row instead.
  if (finalStatus === "refunded") {
    if (isFullyRefunded) {
      await settleRecordedRefund(input.idempotencyKey);
    } else {
      await settleRecordedRefund(input.idempotencyKey);
      const { logPaymentAudit } = await import("@/lib/payment-audit.server");
      await logPaymentAudit({
        payment_id: paymentRow.id,
        actor_id: userId,
        action: "admin_partial_refund",
        previous_status: paymentRow.status,
        new_status: paymentRow.status,
        reason: `Partial refund of ${refundAmount} cents processed (cumulative: ${postRefundedTotal + refundAmount}/${totalCaptured}). Provider ref: ${adapterResult.providerRef}`,
      });
    }
  }

  return {
    status: finalStatus,
    providerRef: adapterResult.providerRef || null,
    railId,
    amount: refundAmount,
    alreadyApplied: false,
  };
}

async function settleRecordedRefund(key: string): Promise<void> {
  const { data, error } = await (supabaseAdmin as any).rpc("settle_order_refund", { _key: key });
  if (error || data?.settled !== true) {
    throw new Error(`REFUND_SETTLEMENT_RECONCILIATION_REQUIRED: ${error?.message ?? "settlement not confirmed"}. Retry the same refund key; do not issue another refund.`);
  }
}

/**
 * Server Function wrapper for refundOrder (FR-044)
 */
export const refundOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: any) =>
    z
      .object({
        orderId: z.string().uuid(),
        amount: z.number().int().positive().optional(),
        idempotencyKey: z.string().min(3).max(120),
        reason: z.string().max(300).optional(),
        restock: z.boolean().optional(),
      })
      .passthrough()
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    return executeRefundOrder(data as RefundOrderInput, context);
  });
