/**
 * Spec037 Agent1 A17: deterministic reconciliation of ONE bounded PostgreSQL
 * MVCC statement. No bank-payout assertion: captured means a provider-backed
 * succeeded/refunded payment ledger row with a unique provider reference.
 * Ambiguous refund, status, capture, mixed order, or relation coverage fails
 * closed without publishing a partial number as revenue.
 */
import {
  calculateStoreAnalyticsRevenue,
  getStoreAnalyticsRefundUnknownMessage,
  type StoreAnalyticsPayment,
  type StoreAnalyticsRefund,
} from "@/lib/store-analytics-revenue";
import { ALLOWED_STORE_CURRENCIES } from "@/lib/store-product-schema";

const MAX_CHILD_ROWS = 100;
const PAYABLE_STATUSES = new Set(["paid", "packed", "shipped", "delivered", "refunded"]);
const KNOWN_ORDER_STATUSES = new Set([
  ...PAYABLE_STATUSES, "pending", "pending_review", "abandoned",
  "cancelled", "failed", "refund_requested",
]);
const CAPTURED_STATUSES = new Set(["succeeded", "refunded"]);
const PAYMENT_STATUSES = new Set(["pending", "pending_review", "failed", ...CAPTURED_STATUSES]);
const CONFIRMED_REFUND = "refunded";
const OTHER_REFUND_STATUSES = new Set(["processing", "failed"]);
const SUPPORTED_CAPTURE_PROVIDERS = new Set(["hitpay"]); // ILWIR actual verified gateway; no guessed Stripe capture authority
const ACCEPTED_CURRENCIES = new Set<string>(ALLOWED_STORE_CURRENCIES);

export type MoneyRow = {
  id: string;
  created_at: string;
  status: string;
  payment_mode: string | null;
  total_cents: number;
  subtotal_cents: number;
  shipping_cents: number;
  currency: string;
  order_items: Array<{
    variant_id?: string | null; product_id?: string | null;
    product_title: string; quantity: number; unit_price_cents: number;
  }>;
  order_item_count: number;
  entitlement_count: number;
  payment_rows: Array<StoreAnalyticsPayment & {
    currency: string; provider: string; provider_ref: string | null;
    provider_ref_global_count: number;
  }>;
  payment_count: number;
  refund_rows: Array<StoreAnalyticsRefund & {
    provider_ref_global_count: number; payment_id?: string | null; rail_id?: string;
  }>;
  refund_count: number;
  refund_cross_order_conflict: boolean;
};

export type VerifiedMoneyRow = MoneyRow & {
  gross_cents: number;
  refund_cents: number;
  net_revenue_cents: number;
};
export type ReconciledMoneyRows =
  | {
      ok: true;
      rows: VerifiedMoneyRow[];
      excluded_mixed_orders: number;
      excluded_entitlement_orders: number;
      excluded_unclassified_orders: number;
      excluded_unpaid_orders: number;
      money_basis: "captured_payment_ledger_confirmed_refunds_not_bank_payout";
    }
  | {
      ok: false;
      code: "report_incomplete" | "report_classification_unavailable" | "report_capture_unverified";
      message: string;
    };
const fail = (
  code: Extract<ReconciledMoneyRows, { ok: false }>["code"],
  message: string,
): ReconciledMoneyRows => ({ ok: false, code, message });

function countMatches(rows: unknown, count: unknown): rows is unknown[] {
  return Array.isArray(rows) && Number.isSafeInteger(count) &&
    (count as number) >= 0 && (count as number) <= MAX_CHILD_ROWS &&
    rows.length === count;
}
function validCents(value: unknown, positive = false): value is number {
  return Number.isSafeInteger(value) &&
    (positive ? (value as number) > 0 : (value as number) >= 0);
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
function currency(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim().toUpperCase();
  return ACCEPTED_CURRENCIES.has(normalized) ? normalized : null;
}
/**
 * Deliberately normalize exactly ASCII SP/TAB/LF/CR in both PostgreSQL's
 * btrim(ref, E' \\t\\n\\r') and JS. Do not use String.trim(): it also
 * normalizes Unicode whitespace which SQL does not, allowing a duplicate
 * outside this report's cohort to escape the SQL global collision check.
 * Provider identifiers are otherwise opaque and compared byte-for-byte.
 */
function canonicalProviderReference(value: string): string {
  return value.replace(/^[ \t\n\r]+|[ \t\n\r]+$/g, "");
}

function hasCapturedPayment(rows: unknown): boolean {
  return Array.isArray(rows) && rows.some(
    (payment) => isRecord(payment) &&
      typeof payment.status === "string" &&
      CAPTURED_STATUSES.has(payment.status.trim().toLowerCase()),
  );
}

export function reconcileStoreMerchandiseSnapshot(raw: unknown): ReconciledMoneyRows {
  if (!Array.isArray(raw)) return fail("report_incomplete", "Atomic Store sales rows are missing.");
  const rows: VerifiedMoneyRow[] = [];
  const payments: StoreAnalyticsPayment[] = [];
  const refunds: StoreAnalyticsRefund[] = [];
  const seenOrders = new Set<string>();
  const seenCapturedProviderRefs = new Set<string>();
  let excluded_mixed_orders = 0;
  let excluded_entitlement_orders = 0;
  let excluded_unclassified_orders = 0;
  let excluded_unpaid_orders = 0;

  for (const source of raw) {
    if (!isRecord(source)) return fail("report_incomplete", "Atomic Store sales row is malformed.");
    const row = source as MoneyRow;
    if (typeof row.id !== "string" || !row.id ||
        typeof row.status !== "string" || !KNOWN_ORDER_STATUSES.has(row.status) ||
        typeof row.created_at !== "string" ||
        !Number.isFinite(Date.parse(row.created_at))) {
      return fail("report_classification_unavailable", "Order identity, status, or timestamp was invalid.");
    }
    if (seenOrders.has(row.id)) return fail("report_incomplete", "Duplicate order in financial snapshot.");
    seenOrders.add(row.id);
    const mode = typeof row.payment_mode === "string"
      ? row.payment_mode.trim().toLowerCase() : "";
    if (mode === "sandbox" || mode === "free") continue;
    if (!Number.isSafeInteger(row.entitlement_count) || row.entitlement_count < 0) {
      return fail("report_classification_unavailable", "Entitlement classification could not be verified.");
    }
    if (!countMatches(row.order_items, row.order_item_count) ||
        !countMatches(row.payment_rows, row.payment_count) ||
        !countMatches(row.refund_rows, row.refund_count)) {
      return fail("report_incomplete", "Order, payment, or refund relation was incomplete.");
    }
    if (row.refund_cross_order_conflict !== false) {
      return fail("report_incomplete", "A capture-linked refund is recorded under a different order, or cross-order refund coverage is missing.");
    }
    if (mode !== "live") {
      if (hasCapturedPayment(row.payment_rows) ||
          row.refund_rows.some((refund) => isRecord(refund) &&
            typeof refund.status === "string" &&
            refund.status.trim().toLowerCase() !== "failed")) {
        return fail("report_capture_unverified", "Captured or unresolved refunded money with an unknown live/sandbox environment needs reconciliation.");
      }
      excluded_unclassified_orders += 1;
      continue;
    }
    const normalizedCurrency = currency(row.currency);
    if (!normalizedCurrency) {
      return fail("report_classification_unavailable", "Unsupported or invalid Store order currency.");
    }
    const validPayments = row.payment_rows.every((payment) =>
      isRecord(payment) && payment.order_id === row.id &&
      typeof payment.id === "string" && payment.id.length > 0 &&
      typeof payment.status === "string" && PAYMENT_STATUSES.has(payment.status) &&
      validCents(payment.amount_cents) &&
      typeof payment.created_at === "string" &&
      Number.isFinite(Date.parse(payment.created_at)) &&
      typeof payment.currency === "string" &&
      typeof payment.provider === "string",
    );
    const validRefunds = row.refund_rows.every((refund) =>
      isRecord(refund) && refund.order_id === row.id &&
      typeof refund.id === "string" && refund.id.length > 0 &&
      typeof refund.status === "string" && validCents(refund.amount_cents),
    );
    if (!validPayments || !validRefunds) {
      return fail("report_incomplete", "Order-bound payment/refund row has invalid evidence.");
    }
    // Even entitlement-only orders must never hide confirmed refund receipts
    // with missing/contradictory payment binding. Failed/processing refunds
    // are not subtracted; unknown statuses require human reconciliation.
    if (row.refund_rows.some((refund) => {
      const state = refund.status.trim().toLowerCase();
      if (state !== CONFIRMED_REFUND && !OTHER_REFUND_STATUSES.has(state)) return true;
      if (state !== CONFIRMED_REFUND) return false;
      return refund.provider_ref_global_count !== 1 ||
        typeof refund.provider_ref !== "string" ||
        !canonicalProviderReference(refund.provider_ref) ||
        !row.payment_rows.some((payment) =>
          payment.id === refund.payment_id && CAPTURED_STATUSES.has(payment.status));
    })) {
      return fail("report_capture_unverified", "Confirmed refund is not bound to a captured payment in its order.");
    }
    if (!PAYABLE_STATUSES.has(row.status)) {
      if (hasCapturedPayment(row.payment_rows) ||
          row.refund_rows.some((refund) =>
            refund.status.trim().toLowerCase() !== "failed")) {
        return fail("report_capture_unverified", "Captured/refunded or unresolved money is attached to a nonpayable or closed order.");
      }
      excluded_unpaid_orders += 1;
      continue;
    }
    if (row.entitlement_count > 0) {
      // Never silently omit an orphan confirmed/pending refund merely because
      // this order contains a competition entitlement. A refund against a
      // failed/unverified capture is a financial reconciliation anomaly.
      if (!hasCapturedPayment(row.payment_rows) &&
          row.refund_rows.some((refund) =>
            refund.status.trim().toLowerCase() !== "failed")) {
        return fail("report_capture_unverified", "Entitlement/mixed order has unresolved refund evidence without a captured payment.");
      }
      if (row.order_item_count > 0) {
        if (hasCapturedPayment(row.payment_rows)) {
          return fail("report_classification_unavailable", "Mixed merchandise/competition capture has no authoritative allocation.");
        }
        excluded_mixed_orders += 1;
      } else {
        excluded_entitlement_orders += 1;
      }
      continue;
    }
    if (!validCents(row.total_cents, true) ||
        !validCents(row.subtotal_cents) || !validCents(row.shipping_cents) ||
        row.order_items.length === 0 ||
        !row.order_items.every((it) => isRecord(it) &&
          typeof it.product_title === "string" &&
          Number.isSafeInteger(it.quantity) && it.quantity > 0 &&
          validCents(it.unit_price_cents) &&
          Number.isSafeInteger(it.quantity * it.unit_price_cents))) {
      return fail("report_classification_unavailable", "Merchandise, money, or quantity was not verified.");
    }
    const captures = row.payment_rows.filter((p) => CAPTURED_STATUSES.has(p.status));
    if (captures.length !== 1) {
      return fail("report_capture_unverified", "Live paid order lacks one unambiguous provider capture.");
    }
    const capture = captures[0];
    const captureCurrency = currency(capture.currency);
    // payments.provider is a constrained lowercase PostgreSQL enum in the
    // production schema. Do not perform locale-dependent case folding here:
    // the SQL global duplicate check uses exact enum identity.
    const provider = capture.provider;
    if (!validCents(capture.amount_cents, true) ||
        capture.amount_cents !== row.total_cents ||
        captureCurrency !== normalizedCurrency ||
        !SUPPORTED_CAPTURE_PROVIDERS.has(provider) ||
        capture.provider_ref_global_count !== 1 ||
        typeof capture.provider_ref !== "string" ||
        !canonicalProviderReference(capture.provider_ref)) {
      return fail("report_capture_unverified", "Provider capture amount/currency/source/reference was not verified.");
    }
    const providerKey = provider + ":" + canonicalProviderReference(capture.provider_ref);
    if (seenCapturedProviderRefs.has(providerKey)) {
      return fail("report_capture_unverified", "A payment provider transaction is assigned to multiple Store orders.");
    }
    seenCapturedProviderRefs.add(providerKey);
    let refundedCents = 0;
    const seenRefundIds = new Set<string>();
    const seenRefundRefs = new Set<string>();
    for (const refund of row.refund_rows) {
      const refundId = refund.id;
      if (typeof refundId !== "string" || !refundId || seenRefundIds.has(refundId)) {
        return fail("report_capture_unverified", "Missing or duplicate refund ledger row identity.");
      }
      seenRefundIds.add(refundId);
      const state = refund.status.trim().toLowerCase();
      if (state === CONFIRMED_REFUND) {
        if (!validCents(refund.amount_cents, true) ||
            refund.provider_ref_global_count !== 1 ||
            refund.payment_id !== capture.id ||
            (provider === "hitpay" && refund.rail_id !== "hitpay-online") ||
            typeof refund.provider_ref !== "string" ||
            !canonicalProviderReference(refund.provider_ref)) {
          return fail("report_capture_unverified", "Confirmed refund lacks a valid amount or provider reference.");
        }
        const ref = canonicalProviderReference(refund.provider_ref);
        if (seenRefundRefs.has(ref)) {
          return fail("report_capture_unverified", "Duplicate confirmed refund provider reference.");
        }
        seenRefundRefs.add(ref);
        refundedCents += refund.amount_cents;
        if (!Number.isSafeInteger(refundedCents) || refundedCents > row.total_cents) {
          return fail("report_capture_unverified", "Refund sum exceeds captured Store money.");
        }
      } else if (!OTHER_REFUND_STATUSES.has(state)) {
        return fail("report_capture_unverified", "Refund settlement status is unverified or unsupported.");
      }
    }
    if ((row.status === "refunded") !== (capture.status === "refunded")) {
      return fail("report_capture_unverified", "Order and payment refund lifecycle statuses disagree.");
    }
    if ((row.status === "refunded" || capture.status === "refunded") &&
        refundedCents !== row.total_cents) {
      return fail("report_capture_unverified", "A fully refunded status lacks an exactly matching confirmed refund amount.");
    }
    if (row.status !== "refunded" && refundedCents === row.total_cents) {
      return fail("report_capture_unverified", "A full confirmed refund has not reached the refunded order/payment status.");
    }
    const net = row.total_cents - refundedCents;
    rows.push({
      ...row,
      currency: normalizedCurrency,
      gross_cents: row.total_cents,
      refund_cents: refundedCents,
      net_revenue_cents: net,
    });
    payments.push(...row.payment_rows);
    refunds.push(...row.refund_rows);
  }

  // Admin Analytics is the existing source of refund-state semantics.
  // This cross-check only approves a matching captured ledger, never an
  // external bank settlement; actual provider-webhook proof is a release gate.
  const audit = calculateStoreAnalyticsRevenue(rows, [], refunds, payments);
  const disagreement = getStoreAnalyticsRefundUnknownMessage(audit);
  if (disagreement) return fail("report_capture_unverified", disagreement);
  return {
    ok: true,
    rows,
    excluded_mixed_orders,
    excluded_entitlement_orders,
    excluded_unclassified_orders,
    excluded_unpaid_orders,
    money_basis: "captured_payment_ledger_confirmed_refunds_not_bank_payout",
  };
}
