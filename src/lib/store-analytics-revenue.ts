import { normalizeCentsToMyr } from "@/lib/store-currencies";

export type StoreAnalyticsOrder = {
  id?: string | null;
  status: string;
  total_cents: number | null;
  created_at: string;
  payment_mode?: string | null;
  currency?: string | null;
  base_currency?: string | null;
  fx_rate_snapshot?: number | null;
  guest_email?: string | null;
  user_id?: string | null;
};

export type StoreAnalyticsRefund = {
  id?: string | null;
  order_id: string;
  amount_cents: number | null;
  status: string;
  provider_ref: string | null;
  idempotency_key?: string | null;
};

export type StoreAnalyticsPayment = {
  currency?: string | null;
  id: string;
  order_id: string;
  status: string;
  amount_cents: number | null;
  created_at: string;
};

export type StoreAnalyticsOrderItem = {
  id: string;
  order_id: string;
  product_title: string | null;
  quantity: number | null;
  unit_price_cents: number | null;
};

export type StoreAnalyticsGrossOrder = {
  order: StoreAnalyticsOrder;
  amountCents: number;
};

export type StoreAnalyticsRevenue = {
  currentRevenueOrders: StoreAnalyticsOrder[];
  prevRevenueOrders: StoreAnalyticsOrder[];
  currentGrossOrders: StoreAnalyticsGrossOrder[];
  currentGmv: number;
  prevGmv: number;
  currentPaidGmv: number;
  prevPaidGmv: number;
  currentRefundCents: number;
  prevRefundCents: number;
  currentNetGmv: number;
  prevNetGmv: number;
  ordersWithoutReconciledRefund: number;
  refundOrdersWithoutCapture: number;
  multipleCapturedPayments: number;
  paidCaptureAmountMismatches: number;
  refundsExceedGrossBasis: number;
  invalidConfirmedRefundRows: number;
  unverifiedRefundRows: number;
};

export type StoreAnalyticsRead<T> = {
  data: T[] | null;
  error: { message: string } | null;
};

type StoreAnalyticsQueryResult<T> = {
  data: T[] | null;
  error: { message: string } | null;
  count: number | null;
};

type StoreAnalyticsPageResult<T> = {
  data: T[] | null;
  error: { message: string; code?: string; status?: number } | null;
  count: number | null;
  status?: number;
};

/** A bounded owner-side adapter; row shapes are validated before use below. */
export type StoreAnalyticsBatchPageReader = (
  orderIds: string[],
  from: number,
  to: number,
) => PromiseLike<unknown>;

const QUALIFIED_STATUSES = new Set(["paid", "packed", "shipped", "delivered"]);
const CAPTURED_PAYMENT_STATUSES = new Set(["succeeded", "refunded"]);
const CONFIRMED_REFUND_STATUS = "refunded";
const ORDER_ID_BATCH_SIZE = 200;
const PAGE_SIZE = 1000;
const MAX_CONCURRENT_BATCHES = 5;

/** Only the immutable, exact transaction stamp establishes live mode. */
export function isLiveOrder(order: StoreAnalyticsOrder): boolean {
  return order.payment_mode === "live";
}

/** Scalar legacy Admin/MCP analytics display RM, not currency conversions.
 * Do not silently sum unknown, foreign-currency or unclassified captured money.
 * The existing atomic merchant report retains its separate per-currency contract.
 */
export function getStoreAnalyticsMoneyScopeError(
  orders: StoreAnalyticsOrder[], refunds: StoreAnalyticsRefund[], payments: StoreAnalyticsPayment[],
): string | null {
  const byId = new Map(orders.filter(o => o.id).map(o => [o.id!, o]));
  const financialIds = new Set<string>();
  for (const p of payments) {
    if (CAPTURED_PAYMENT_STATUSES.has(p.status)) financialIds.add(p.order_id);
  }
  for (const r of refunds) {
    if (r.status !== "failed") financialIds.add(r.order_id);
  }
  for (const o of orders) {
    if (o.payment_mode === "sandbox" || o.payment_mode === "free") continue;
    const financial = QUALIFIED_STATUSES.has(o.status) || o.status === "refunded" ||
      o.status === "refund_requested" || financialIds.has(o.id ?? "");
    if (!financial) continue;
    if (!isLiveOrder(o)) return "Financial analytics unavailable: order payment mode is unverified.";
    if (o.currency !== "MYR") {
      const hasValidFx =
        typeof o.fx_rate_snapshot === "number" &&
        Number.isFinite(o.fx_rate_snapshot) &&
        o.fx_rate_snapshot > 0;
      if (!hasValidFx) {
        return "Financial analytics unavailable: the RM report requires an explicit MYR currency; use a currency-specific reconciliation.";
      }
    }
  }
  for (const p of payments) {
    const o = byId.get(p.order_id);
    if (o && isLiveOrder(o) && CAPTURED_PAYMENT_STATUSES.has(p.status) && p.currency !== o.currency) {
      return "Financial analytics unavailable: captured payment currency does not match order currency.";
    }
  }
  const ids = new Set<string>(), keys = new Set<string>();
  for (const r of refunds) {
    const o = byId.get(r.order_id);
    if (!o || !isLiveOrder(o) || r.status !== CONFIRMED_REFUND_STATUS) continue;
    const id = r.id, key = r.idempotency_key;
    if (!id || !id.trim() || ids.has(id) || !key || !key.trim() || keys.has(key)) {
      return "Financial analytics unavailable: confirmed refund receipt identity is missing or duplicated.";
    }
    ids.add(id); keys.add(key);
  }
  return null;
}

function isRevenueOrder(order: StoreAnalyticsOrder): boolean {
  return QUALIFIED_STATUSES.has(order.status) && isLiveOrder(order);
}

function isValidCents(amount: number | null): amount is number {
  return Number.isSafeInteger(amount) && (amount ?? 0) > 0;
}

function orderTotalMyrCents(order: StoreAnalyticsOrder): number {
  const raw = order.total_cents ?? 0;
  if (!raw) return 0;
  return normalizeCentsToMyr(raw, order.currency, order.fx_rate_snapshot) ?? raw;
}

function sumOrders(orders: StoreAnalyticsOrder[]): number {
  return orders.reduce((sum, order) => sum + orderTotalMyrCents(order), 0);
}

/** Read a complete query in stable, bounded PostgREST pages. */
export async function readStoreAnalyticsPages<T>(
  makeQuery: (from: number, to: number) => PromiseLike<StoreAnalyticsPageResult<T>>,
  getRowId: (row: T) => string | null | undefined,
): Promise<StoreAnalyticsRead<T>> {
  const rows: T[] = [];
  const seenIds = new Set<string>();
  let expectedCount: number | null = null;
  for (let from = 0; ; ) {
    const result = await makeQuery(from, from + PAGE_SIZE - 1);
    if (result.error) return { data: null, error: result.error };
    if (result.data === null) {
      return {
        data: null,
        error: { message: "Paginated query returned no data without an error." },
      };
    }
    if (result.count === null) {
      return {
        data: null,
        error: { message: "Paginated query did not return its exact row count." },
      };
    }
    if (result.data.length > PAGE_SIZE) {
      return {
        data: null,
        error: { message: "Paginated query returned more rows than the requested range." },
      };
    }
    if (!Number.isSafeInteger(result.count) || result.count < 0) {
      return { data: null, error: { message: "Paginated query returned an invalid exact count." } };
    }
    if (expectedCount !== null && result.count !== expectedCount) {
      return { data: null, error: { message: "Paginated query count changed between pages." } };
    }
    expectedCount = result.count;
    if (result.data.length === 0) {
      if (expectedCount !== null && rows.length !== expectedCount) {
        return {
          data: null,
          error: { message: "Paginated query ended before its exact row count." },
        };
      }
      break;
    }

    const duplicateOrMissingId = registerUniqueRowIds(result.data, seenIds, getRowId);
    if (duplicateOrMissingId) {
      return { data: null, error: { message: `Paginated query ${duplicateOrMissingId}.` } };
    }
    rows.push(...result.data);
    if (!Number.isSafeInteger(from + result.data.length)) {
      return { data: null, error: { message: "Paginated query offset exceeded the safe range." } };
    }
    from += result.data.length;
    if (expectedCount !== null) {
      if (rows.length > expectedCount) {
        return { data: null, error: { message: "Paginated query exceeded its exact row count." } };
      }
      if (rows.length === expectedCount) break;
    }
  }
  return { data: rows, error: null };
}

function registerUniqueRowIds<T>(
  page: T[],
  seenIds: Set<string>,
  getRowId: (row: T) => string | null | undefined,
): string | null {
  const pageIds = new Set<string>();
  for (const row of page) {
    const id = getRowId(row)?.trim().toLowerCase();
    if (!id) return "returned a row without an ID";
    if (seenIds.has(id) || pageIds.has(id)) return "returned a duplicate row ID";
    pageIds.add(id);
  }
  for (const id of pageIds) seenIds.add(id);
  return null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNullableFiniteNumber(value: unknown): value is number | null {
  return value === null || (typeof value === "number" && Number.isFinite(value));
}

function isStoreAnalyticsRefundRow(value: unknown): value is StoreAnalyticsRefund {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.order_id === "string" &&
    isNullableFiniteNumber(value.amount_cents) &&
    typeof value.status === "string" &&
    (value.provider_ref === null || typeof value.provider_ref === "string")
  );
}

function isStoreAnalyticsPaymentRow(value: unknown): value is StoreAnalyticsPayment {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.order_id === "string" &&
    typeof value.status === "string" &&
    isNullableFiniteNumber(value.amount_cents) &&
    typeof value.created_at === "string" &&
    Number.isFinite(Date.parse(value.created_at))
  );
}

function isStoreAnalyticsOrderItemRow(value: unknown): value is StoreAnalyticsOrderItem {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.order_id === "string" &&
    (value.product_title === null || typeof value.product_title === "string") &&
    isNullableFiniteNumber(value.quantity) &&
    isNullableFiniteNumber(value.unit_price_cents)
  );
}

function parseBatchedQueryResult<T>(
  value: unknown,
  isRow: (row: unknown) => row is T,
): StoreAnalyticsQueryResult<T> {
  if (!isRecord(value)) {
    return {
      data: null,
      error: { message: "Batched query returned a malformed response." },
      count: null,
    };
  }

  if (value.error !== null) {
    const message =
      isRecord(value.error) && typeof value.error.message === "string"
        ? value.error.message
        : "Batched query failed with a malformed error.";
    return { data: null, error: { message }, count: null };
  }

  const count = typeof value.count === "number" || value.count === null ? value.count : null;
  if (value.data === null) return { data: null, error: null, count };
  if (!Array.isArray(value.data)) {
    return { data: null, error: { message: "Batched query returned malformed rows." }, count };
  }

  const rows: T[] = [];
  for (const row of value.data) {
    if (!isRow(row)) {
      return {
        data: null,
        error: { message: "Batched query returned an invalid row shape." },
        count,
      };
    }
    rows.push(row);
  }
  return { data: rows, error: null, count };
}

async function readBatchedRows<T>(
  orderIds: string[],
  makeQuery: StoreAnalyticsBatchPageReader,
  isRow: (row: unknown) => row is T,
  getRowId: (row: T) => string | null | undefined,
): Promise<StoreAnalyticsRead<T>> {
  const uniqueOrderIds = [...new Set(orderIds)];
  if (uniqueOrderIds.length === 0) return { data: [], error: null };

  const orderIdBatches: string[][] = [];
  for (let i = 0; i < uniqueOrderIds.length; i += ORDER_ID_BATCH_SIZE) {
    // Keep PostgREST GET URLs bounded; encoded UUID IN lists can exceed the
    // Cloudflare Worker URL limit when the batch grows too large.
    orderIdBatches.push(uniqueOrderIds.slice(i, i + ORDER_ID_BATCH_SIZE));
  }

  const readBatch = async (batch: string[]): Promise<StoreAnalyticsRead<T>> => {
    const rows: T[] = [];
    const seenIds = new Set<string>();
    let expectedCount: number | null = null;
    for (let from = 0; ; ) {
      const result = parseBatchedQueryResult(
        await makeQuery(batch, from, from + PAGE_SIZE - 1),
        isRow,
      );
      if (result.error) return { data: null, error: result.error };
      if (result.data === null) {
        return {
          data: null,
          error: { message: "Batched query returned no data without an error." },
        };
      }
      if (result.count === null) {
        return {
          data: null,
          error: { message: "Batched query did not return its exact row count." },
        };
      }
      if (result.data.length > PAGE_SIZE) {
        return {
          data: null,
          error: { message: "Batched query returned more rows than the requested range." },
        };
      }
      if (!Number.isSafeInteger(result.count) || result.count < 0) {
        return { data: null, error: { message: "Batched query returned an invalid exact count." } };
      }
      if (expectedCount !== null && result.count !== expectedCount) {
        return { data: null, error: { message: "Batched query count changed between pages." } };
      }
      expectedCount = result.count;
      if (result.data.length === 0) {
        if (expectedCount !== null && rows.length !== expectedCount) {
          return {
            data: null,
            error: { message: "Batched query ended before its exact row count." },
          };
        }
        break;
      }

      const page = result.data;
      const duplicateOrMissingId = registerUniqueRowIds(page, seenIds, getRowId);
      if (duplicateOrMissingId) {
        return { data: null, error: { message: `Batched query ${duplicateOrMissingId}.` } };
      }
      rows.push(...page);
      if (!Number.isSafeInteger(from + page.length)) {
        return { data: null, error: { message: "Batched query offset exceeded the safe range." } };
      }
      from += page.length;
      if (expectedCount !== null) {
        if (rows.length > expectedCount) {
          return { data: null, error: { message: "Batched query exceeded its exact row count." } };
        }
        if (rows.length === expectedCount) break;
      }
    }
    return { data: rows, error: null };
  };
  const batchResults: StoreAnalyticsRead<T>[] = [];
  for (let i = 0; i < orderIdBatches.length; i += MAX_CONCURRENT_BATCHES) {
    const pageResults = await Promise.all(
      orderIdBatches.slice(i, i + MAX_CONCURRENT_BATCHES).map(readBatch),
    );
    const failedRead = pageResults.find((result) => result.error);
    if (failedRead?.error) return { data: null, error: failedRead.error };
    batchResults.push(...pageResults);
  }

  const rows = batchResults.flatMap((result) => result.data ?? []);
  const seenIds = new Set<string>();
  const duplicateOrMissingId = registerUniqueRowIds(rows, seenIds, getRowId);
  if (duplicateOrMissingId) {
    return { data: null, error: { message: `Batched queries ${duplicateOrMissingId}.` } };
  }
  return { data: rows, error: null };
}

/** Read every paid order item without clipping the cohort or a PostgREST page. */
export function readStoreAnalyticsOrderItemRows(
  orderIds: string[],
  readPage: StoreAnalyticsBatchPageReader,
): Promise<StoreAnalyticsRead<StoreAnalyticsOrderItem>> {
  return readBatchedRows<StoreAnalyticsOrderItem>(
    orderIds,
    readPage,
    isStoreAnalyticsOrderItemRow,
    (row) => row.id,
  );
}

/** Read all refund rows for the bounded order cohort with stable pagination. */
export function readStoreAnalyticsRefundRows(
  orderIds: string[],
  readPage: StoreAnalyticsBatchPageReader,
): Promise<StoreAnalyticsRead<StoreAnalyticsRefund>> {
  return readBatchedRows<StoreAnalyticsRefund>(
    orderIds,
    readPage,
    isStoreAnalyticsRefundRow,
    (row) => row.id,
  );
}

/** Read captured payments used to reconstruct refunded-order gross sales. */
export function readStoreAnalyticsPaymentRows(
  orderIds: string[],
  readPage: StoreAnalyticsBatchPageReader,
): Promise<StoreAnalyticsRead<StoreAnalyticsPayment>> {
  return readBatchedRows<StoreAnalyticsPayment>(
    orderIds,
    readPage,
    isStoreAnalyticsPaymentRow,
    (row) => row.id,
  );
}

function capturedPaymentsByOrder(
  paymentRows: StoreAnalyticsPayment[],
): Map<string, StoreAnalyticsPayment[]> {
  const paymentsByOrder = new Map<string, StoreAnalyticsPayment[]>();
  for (const payment of paymentRows) {
    if (!CAPTURED_PAYMENT_STATUSES.has(payment.status) || !payment.order_id) continue;
    const payments = paymentsByOrder.get(payment.order_id) ?? [];
    payments.push(payment);
    paymentsByOrder.set(payment.order_id, payments);
  }
  return paymentsByOrder;
}

function latestCapturedPayment(
  payments: StoreAnalyticsPayment[],
): StoreAnalyticsPayment | undefined {
  return payments.reduce<StoreAnalyticsPayment | undefined>((latest, payment) => {
    if (
      !latest ||
      payment.created_at > latest.created_at ||
      (payment.created_at === latest.created_at && payment.id > latest.id)
    ) {
      return payment;
    }
    return latest;
  }, undefined);
}

/**
 * Keep cohort membership on order.created_at. Active paid orders retain the
 * existing order-total GMV/AOV basis only when one verified captured payment
 * has the same amount; missing or inconsistent capture evidence is unknown.
 * A fully refunded order leaves that
 * active-paid cohort, so its original gross is restored only from the latest
 * captured payment and only when the confirmed refund ledger reconciles to it.
 * Confirmed partial/full refunds reduce net once; in-flight and failed rows do
 * not reduce net, while ambiguous or malformed settlement evidence fails closed.
 */
export function calculateStoreAnalyticsRevenue(
  currentOrders: StoreAnalyticsOrder[],
  prevOrders: StoreAnalyticsOrder[],
  refundRows: StoreAnalyticsRefund[],
  paymentRows: StoreAnalyticsPayment[],
): StoreAnalyticsRevenue {
  const currentRevenueOrders = currentOrders.filter(isRevenueOrder);
  const prevRevenueOrders = prevOrders.filter(isRevenueOrder);
  const currentPaidGmv = sumOrders(currentRevenueOrders);
  const prevPaidGmv = sumOrders(prevRevenueOrders);
  const orders = [...currentOrders, ...prevOrders].filter(
    (order) => isLiveOrder(order) && (isRevenueOrder(order) || order.status === "refunded"),
  );
  const ordersById = new Map(orders.filter((order) => order.id).map((order) => [order.id!, order]));
  const capturedPayments = capturedPaymentsByOrder(paymentRows);
  const capturesByOrder = new Map<string, StoreAnalyticsPayment>();
  for (const [orderId, payments] of capturedPayments) {
    const latestPayment = latestCapturedPayment(payments);
    if (latestPayment) capturesByOrder.set(orderId, latestPayment);
  }
  const refundCentsByOrder = new Map<string, number>();
  const hasConfirmedRefundByOrder = new Set<string>();
  const processingRefundOrderIds = new Set<string>();
  let invalidConfirmedRefundRows = 0;
  let unverifiedRefundRows = 0;
  const seenRefundIds = new Set<string>();
  const seenRefundKeys = new Set<string>();

  for (const refund of refundRows) {
    if (!ordersById.has(refund.order_id)) continue;
    const status = refund.status.trim().toLowerCase();
    if (status === CONFIRMED_REFUND_STATUS) {
      if (!isValidCents(refund.amount_cents) || !refund.provider_ref?.trim() ||
          (refund.id != null && seenRefundIds.has(refund.id)) ||
          (refund.idempotency_key != null && seenRefundKeys.has(refund.idempotency_key))) {
        invalidConfirmedRefundRows++;
        continue;
      }
      if (refund.id != null) seenRefundIds.add(refund.id);
      if (refund.idempotency_key != null) seenRefundKeys.add(refund.idempotency_key);
      hasConfirmedRefundByOrder.add(refund.order_id);
      refundCentsByOrder.set(
        refund.order_id,
        (refundCentsByOrder.get(refund.order_id) ?? 0) + refund.amount_cents,
      );
    } else if (status === "unverified" || !["processing", "failed"].includes(status)) {
      // UNVERIFIED means the provider may have moved the money. Unknown future
      // states are equally unsafe to treat as a settled zero.
      unverifiedRefundRows++;
    } else if (status === "processing") {
      processingRefundOrderIds.add(refund.order_id);
    }
  }

  let ordersWithoutReconciledRefund = 0;
  let refundOrdersWithoutCapture = 0;
  let multipleCapturedPayments = 0;
  let paidCaptureAmountMismatches = 0;
  let refundsExceedGrossBasis = 0;
  for (const order of orders) {
    if (!order.id) continue;
    const refundCents = refundCentsByOrder.get(order.id) ?? 0;
    const hasRefundEvidence = hasConfirmedRefundByOrder.has(order.id);
    const payments = capturedPayments.get(order.id) ?? [];
    const payment = capturesByOrder.get(order.id);

    if (payments.length > 1) multipleCapturedPayments++;
    if (
      isRevenueOrder(order) &&
      (!isValidCents(order.total_cents) ||
        !payment ||
        !isValidCents(payment.amount_cents) ||
        payment.amount_cents !== order.total_cents)
    ) {
      paidCaptureAmountMismatches++;
    }

    if (order.status === "refunded" && processingRefundOrderIds.has(order.id)) {
      ordersWithoutReconciledRefund++;
      continue;
    }

    if (order.status === "refunded") {
      if (
        !payment ||
        payment.status !== "refunded" ||
        !isValidCents(payment.amount_cents) ||
        refundCents !== payment.amount_cents
      ) {
        ordersWithoutReconciledRefund++;
      }
      continue;
    }

    if (payment?.status === "refunded") {
      // Settlement should atomically mark both the payment and order refunded.
      ordersWithoutReconciledRefund++;
      continue;
    }

    if (hasRefundEvidence && (!payment || !isValidCents(payment.amount_cents))) {
      refundOrdersWithoutCapture++;
      continue;
    }

    if (payment && refundCents >= (payment.amount_cents ?? 0) && refundCents > 0) {
      // A full refund must also be reflected in order.status/payment.status.
      ordersWithoutReconciledRefund++;
    }
  }

  const sumRefunds = (cohort: StoreAnalyticsOrder[]) =>
    cohort.reduce((sum, order) => sum + (refundCentsByOrder.get(order.id ?? "") ?? 0), 0);

  const currentRefundCents = sumRefunds([
    ...currentRevenueOrders,
    ...currentOrders.filter((order) => order.status === "refunded" && isLiveOrder(order)),
  ]);
  const prevRefundCents = sumRefunds([
    ...prevRevenueOrders,
    ...prevOrders.filter((order) => order.status === "refunded" && isLiveOrder(order)),
  ]);
  for (const order of [...currentRevenueOrders, ...prevRevenueOrders]) {
    if ((refundCentsByOrder.get(order.id ?? "") ?? 0) > (order.total_cents ?? 0)) {
      refundsExceedGrossBasis++;
    }
  }
  const currentGrossOrders: StoreAnalyticsGrossOrder[] = currentRevenueOrders.map((order) => ({
    order,
    amountCents: order.total_cents ?? 0,
  }));
  for (const order of currentOrders) {
    if (order.status !== "refunded" || !isLiveOrder(order) || !order.id) continue;
    const payment = capturesByOrder.get(order.id);
    if (payment && payment.status === "refunded" && isValidCents(payment.amount_cents)) {
      currentGrossOrders.push({ order, amountCents: payment.amount_cents });
    }
  }
  const prevGrossOrders: StoreAnalyticsGrossOrder[] = prevRevenueOrders.map((order) => ({
    order,
    amountCents: order.total_cents ?? 0,
  }));
  for (const order of prevOrders) {
    if (order.status !== "refunded" || !isLiveOrder(order) || !order.id) continue;
    const payment = capturesByOrder.get(order.id);
    if (payment && payment.status === "refunded" && isValidCents(payment.amount_cents)) {
      prevGrossOrders.push({ order, amountCents: payment.amount_cents });
    }
  }

  const currentGmv = currentGrossOrders.reduce((sum, row) => sum + row.amountCents, 0);
  const prevGmv = prevGrossOrders.reduce((sum, row) => sum + row.amountCents, 0);

  return {
    currentRevenueOrders,
    prevRevenueOrders,
    currentGrossOrders,
    currentGmv,
    prevGmv,
    currentPaidGmv,
    prevPaidGmv,
    currentRefundCents,
    prevRefundCents,
    currentNetGmv: currentGmv - currentRefundCents,
    prevNetGmv: prevGmv - prevRefundCents,
    ordersWithoutReconciledRefund,
    refundOrdersWithoutCapture,
    multipleCapturedPayments,
    paidCaptureAmountMismatches,
    refundsExceedGrossBasis,
    invalidConfirmedRefundRows,
    unverifiedRefundRows,
  };
}

export function getStoreAnalyticsRefundUnknownMessage(
  result: StoreAnalyticsRevenue,
): string | null {
  if (
    result.ordersWithoutReconciledRefund === 0 &&
    result.refundOrdersWithoutCapture === 0 &&
    result.multipleCapturedPayments === 0 &&
    result.paidCaptureAmountMismatches === 0 &&
    result.refundsExceedGrossBasis === 0 &&
    result.invalidConfirmedRefundRows === 0 &&
    result.unverifiedRefundRows === 0
  ) {
    return null;
  }

  return `Refund analytics are unknown: ${result.ordersWithoutReconciledRefund} order(s) have a refunded payment/order state without a matching captured amount and confirmed refund total, ${result.refundOrdersWithoutCapture} order(s) have confirmed refund rows without a captured payment, ${result.multipleCapturedPayments} order(s) have multiple succeeded/refunded payment rows, ${result.paidCaptureAmountMismatches} active paid order(s) have a missing, invalid, or mismatched captured amount versus order total, ${result.refundsExceedGrossBasis} active order(s) have confirmed refunds above the GMV basis, ${result.invalidConfirmedRefundRows} confirmed refund row(s) lack a unique receipt, provider reference or valid amount, and ${result.unverifiedRefundRows} refund row(s) have an unverified or unsupported status. Reconcile these records before reporting GMV; order status and order totals are not used to infer refunded amounts.`;
}
