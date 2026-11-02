export type StoreAnalyticsOrder = {
  id?: string | null;
  status: string;
  total_cents: number | null;
  created_at: string;
  payment_mode?: string | null;
  guest_email?: string | null;
  user_id?: string | null;
};

export type StoreAnalyticsRefund = {
  order_id: string;
  amount_cents: number | null;
  status: string;
  provider_ref: string | null;
};

export type StoreAnalyticsPayment = {
  id: string;
  order_id: string;
  status: string;
  amount_cents: number | null;
  created_at: string;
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
};

type StoreAnalyticsQuery = PromiseLike<StoreAnalyticsQueryResult<unknown>> & {
  select: (columns: string) => StoreAnalyticsQuery;
  in: (column: string, values: string[]) => StoreAnalyticsQuery;
  order: (column: string, options: { ascending: boolean }) => StoreAnalyticsQuery;
  range: (from: number, to: number) => StoreAnalyticsQuery;
};

type StoreAnalyticsClient = {
  from: (table: "refund_requests" | "payments") => StoreAnalyticsQuery;
};

const QUALIFIED_STATUSES = new Set(["paid", "packed", "shipped", "delivered"]);
const CAPTURED_PAYMENT_STATUSES = new Set(["succeeded", "refunded"]);
const CONFIRMED_REFUND_STATUS = "refunded";
const ORDER_ID_BATCH_SIZE = 200;

function isLiveOrder(order: StoreAnalyticsOrder): boolean {
  return order.payment_mode !== "free" && order.payment_mode !== "sandbox";
}

function isRevenueOrder(order: StoreAnalyticsOrder): boolean {
  return QUALIFIED_STATUSES.has(order.status) && isLiveOrder(order);
}

function isValidCents(amount: number | null): amount is number {
  return Number.isSafeInteger(amount) && (amount ?? 0) > 0;
}

function sumOrders(orders: StoreAnalyticsOrder[]): number {
  return orders.reduce((sum, order) => sum + (order.total_cents ?? 0), 0);
}

async function readBatchedRows<T>(
  orderIds: string[],
  makeQuery: (batch: string[], from: number, to: number) => StoreAnalyticsQuery,
): Promise<StoreAnalyticsRead<T>> {
  const uniqueOrderIds = [...new Set(orderIds)];
  if (uniqueOrderIds.length === 0) return { data: [], error: null };

  const orderIdBatches: string[][] = [];
  for (let i = 0; i < uniqueOrderIds.length; i += ORDER_ID_BATCH_SIZE) {
    // Keep PostgREST GET URLs bounded; encoded UUID IN lists can exceed the
    // Cloudflare Worker URL limit when the batch grows too large.
    orderIdBatches.push(uniqueOrderIds.slice(i, i + ORDER_ID_BATCH_SIZE));
  }

  const batchResults = await Promise.all(
    orderIdBatches.map(async (batch) => {
      const rows: T[] = [];
      const pageSize = 1000;
      for (let from = 0; ; from += pageSize) {
        const result = (await makeQuery(batch, from, from + pageSize - 1)) as {
          data: T[] | null;
          error: { message: string } | null;
        };
        if (result.error) return { data: null, error: result.error };

        const page = result.data ?? [];
        rows.push(...page);
        if (page.length < pageSize) break;
      }
      return { data: rows, error: null };
    }),
  );

  const failedRead = batchResults.find((result) => result.error);
  if (failedRead?.error) return { data: null, error: failedRead.error };
  return { data: batchResults.flatMap((result) => result.data ?? []), error: null };
}

/** Read all refund rows for the bounded order cohort with stable pagination. */
export function readStoreAnalyticsRefundRows(
  supabase: StoreAnalyticsClient,
  orderIds: string[],
): Promise<StoreAnalyticsRead<StoreAnalyticsRefund>> {
  return readBatchedRows<StoreAnalyticsRefund>(orderIds, (batch, from, to) =>
    supabase
      .from("refund_requests")
      .select("id, order_id, status, amount_cents, provider_ref")
      .in("order_id", batch)
      .order("id", { ascending: true })
      .range(from, to),
  );
}

/** Read captured payments used to reconstruct refunded-order gross sales. */
export function readStoreAnalyticsPaymentRows(
  supabase: StoreAnalyticsClient,
  orderIds: string[],
): Promise<StoreAnalyticsRead<StoreAnalyticsPayment>> {
  return readBatchedRows<StoreAnalyticsPayment>(orderIds, (batch, from, to) =>
    supabase
      .from("payments")
      .select("id, order_id, status, amount_cents, created_at")
      .in("order_id", batch)
      .in("status", ["succeeded", "refunded"])
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(from, to),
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
 * existing order-total GMV/AOV basis. A fully refunded order leaves that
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

  for (const refund of refundRows) {
    if (!ordersById.has(refund.order_id)) continue;
    const status = refund.status.trim().toLowerCase();
    if (status === CONFIRMED_REFUND_STATUS) {
      if (!isValidCents(refund.amount_cents) || !refund.provider_ref?.trim()) {
        invalidConfirmedRefundRows++;
        continue;
      }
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
      payments.length > 0 &&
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

  return `Refund analytics are unknown: ${result.ordersWithoutReconciledRefund} order(s) have a refunded payment/order state without a matching captured amount and confirmed refund total, ${result.refundOrdersWithoutCapture} order(s) have confirmed refund rows without a captured payment, ${result.multipleCapturedPayments} order(s) have multiple succeeded/refunded payment rows, ${result.paidCaptureAmountMismatches} active paid order(s) have a missing, invalid, or mismatched captured amount versus order total, ${result.refundsExceedGrossBasis} active order(s) have confirmed refunds above the GMV basis, ${result.invalidConfirmedRefundRows} confirmed refund row(s) lack a provider reference or valid amount, and ${result.unverifiedRefundRows} refund row(s) have an unverified or unsupported status. Reconcile these records before reporting GMV; order status and order totals are not used to infer refunded amounts.`;
}
