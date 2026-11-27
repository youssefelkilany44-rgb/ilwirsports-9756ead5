import { describe, expect, it } from "vitest";
import {
  calculateStoreAnalyticsRevenue,
  getStoreAnalyticsRefundUnknownMessage,
  getStoreAnalyticsMoneyScopeError,
  isLiveOrder,
  readStoreAnalyticsPages,
  readStoreAnalyticsRefundRows,
  type StoreAnalyticsBatchPageReader,
  type StoreAnalyticsOrder,
  type StoreAnalyticsPayment,
  type StoreAnalyticsRefund,
} from "@/lib/store-analytics-revenue";

type ReadResult = {
  data: StoreAnalyticsRefund[] | null;
  error: { message: string; code?: string; status?: number } | null;
  count: number | null;
};
function makeRefundReadPage(
  read: (orderIds: string[], from: number, to: number) => ReadResult,
): StoreAnalyticsBatchPageReader {
  return (orderIds, from, to) => Promise.resolve(read(orderIds, from, to));
}

function refundRow(order_id: string, id: string): StoreAnalyticsRefund {
  return {
    order_id,
    id,
    status: "processing",
    amount_cents: null,
    provider_ref: null,
  };
}

function paidOrder(overrides: Partial<StoreAnalyticsOrder> = {}): StoreAnalyticsOrder {
  return {
    id: "order-1",
    status: "paid",
    total_cents: 10_000,
    created_at: "2026-11-01T12:00:00.000Z",
    payment_mode: "live",
    currency: "MYR",
    ...overrides,
  };
}

function capture(overrides: Partial<StoreAnalyticsPayment> = {}): StoreAnalyticsPayment {
  return {
    id: "payment-1",
    order_id: "order-1",
    status: "succeeded",
    currency: "MYR",
    amount_cents: 10_000,
    created_at: "2026-11-01T12:01:00.000Z",
    ...overrides,
  };
}

describe("store analytics revenue source reads", () => {
  it("continues order pages by returned row count when the server cap is below the requested range", async () => {
    const orders = Array.from({ length: 8 }, (_, index) => paidOrder({ id: `order-${index}` }));
    const requestedOffsets: number[] = [];

    const result = await readStoreAnalyticsPages<StoreAnalyticsOrder>(
      (from, to) => {
        requestedOffsets.push(from);
        return Promise.resolve({
          data: orders.slice(from, Math.min(to + 1, from + 3)),
          error: null,
          count: orders.length,
        });
      },
      (row) => row.id,
    );

    expect(result).toEqual({ data: orders, error: null });
    expect(requestedOffsets).toEqual([0, 3, 6]);
  });

  it("fails closed if the orders range returns the same row again", async () => {
    const repeatedOrder = paidOrder({ id: "repeated-order" });

    const result = await readStoreAnalyticsPages<StoreAnalyticsOrder>(
      () => Promise.resolve({ data: [repeatedOrder], error: null, count: 2 }),
      (row) => row.id,
    );

    expect(result.data).toBeNull();
    expect(result.error?.message).toMatch(/duplicate.*id|repeated.*row/i);
  });

  it("fails closed when an exact count is missing or changes between pages", async () => {
    const firstOrder = paidOrder({ id: "first-order" });
    const secondOrder = paidOrder({ id: "second-order" });
    const missingCount = await readStoreAnalyticsPages<StoreAnalyticsOrder>(
      () => Promise.resolve({ data: [firstOrder], error: null, count: null }),
      (row) => row.id,
    );

    expect(missingCount.data).toBeNull();
    expect(missingCount.error?.message).toMatch(/exact row count/i);

    const changedCount = await readStoreAnalyticsPages<StoreAnalyticsOrder>(
      (from) =>
        Promise.resolve({
          data: from === 0 ? [firstOrder] : [secondOrder],
          error: null,
          count: from === 0 ? 2 : 3,
        }),
      (row) => row.id,
    );

    expect(changedCount.data).toBeNull();
    expect(changedCount.error?.message).toMatch(/count changed/i);
  });

  it("stops before an exact-count end 416 but preserves a genuine in-range 416 error", async () => {
    const orders = Array.from({ length: 5 }, (_, index) => paidOrder({ id: `order-${index}` }));
    const endRangeRequests: number[] = [];
    const complete = await readStoreAnalyticsPages<StoreAnalyticsOrder>(
      (from, to) => {
        endRangeRequests.push(from);
        if (from >= orders.length) {
          return Promise.resolve({
            data: null,
            error: { message: "HTTP Range error", code: "PGRST103", status: 416 },
            count: null,
            status: 416,
          });
        }
        return Promise.resolve({
          data: orders.slice(from, Math.min(to + 1, from + 3)),
          error: null,
          count: orders.length,
        });
      },
      (row) => row.id,
    );

    expect(complete).toEqual({ data: orders, error: null });
    expect(endRangeRequests).toEqual([0, 3]);

    const invalidRangeRequests: number[] = [];
    const invalidRange = await readStoreAnalyticsPages<StoreAnalyticsOrder>(
      (from, to) => {
        invalidRangeRequests.push(from);
        if (from === 3) {
          return Promise.resolve({
            data: null,
            error: { message: "HTTP Range error", code: "PGRST103", status: 416 },
            count: null,
            status: 416,
          });
        }
        return Promise.resolve({
          data: orders.slice(from, Math.min(to + 1, from + 3)),
          error: null,
          count: orders.length,
        });
      },
      (row) => row.id,
    );

    expect(invalidRange.data).toBeNull();
    expect(invalidRange.error?.message).toBe("HTTP Range error");
    expect(invalidRangeRequests).toEqual([0, 3]);
  });

  it("continues batched ledger pages by returned row count under a three-row server cap", async () => {
    const expectedRows = Array.from({ length: 8 }, (_, index) =>
      refundRow("order-one", `refund-${index}`),
    );
    const requestedOffsets: number[] = [];
    const readPage = makeRefundReadPage((_orderIds, from, to) => {
      requestedOffsets.push(from);
      return {
        data: expectedRows.slice(from, Math.min(to + 1, from + 3)),
        error: null,
        count: expectedRows.length,
      };
    });

    const result = await readStoreAnalyticsRefundRows(["order-one"], readPage);

    expect(result).toEqual({ data: expectedRows, error: null });
    expect(requestedOffsets).toEqual([0, 3, 6]);
  });

  it("rejects malformed rows returned through the bounded page adapter", async () => {
    const result = await readStoreAnalyticsRefundRows(["order-one"], async () => ({
      data: [
        {
          id: "refund-one",
          order_id: "order-one",
          amount_cents: "1500",
          status: "refunded",
          provider_ref: null,
        },
      ],
      error: null,
      count: 1,
    }));

    expect(result.data).toBeNull();
    expect(result.error?.message).toMatch(/invalid row shape/i);
  });

  it("fails closed if a batched ledger range returns the same row again", async () => {
    const repeatedRefund = refundRow("order-one", "repeated-refund");
    const requestedOffsets: number[] = [];
    const readPage = makeRefundReadPage((_orderIds, from) => {
      requestedOffsets.push(from);
      return { data: [repeatedRefund], error: null, count: 2 };
    });

    const result = await readStoreAnalyticsRefundRows(["order-one"], readPage);

    expect(result.data).toBeNull();
    expect(result.error?.message).toMatch(/duplicate.*id|repeated.*row/i);
    expect(requestedOffsets).toEqual([0, 1]);
  });

  it("reads 401 IDs in bounded batches, paginates, and merges every row in stable batch order", async () => {
    const orderIds = Array.from(
      { length: 401 },
      (_, index) => `00000000-0000-4000-8000-${index.toString(16).padStart(12, "0")}`,
    );
    const rowsByBatch = [
      [
        ...orderIds.slice(0, 200).map((id, index) => refundRow(id, `batch-1-${index}`)),
        ...Array.from({ length: 801 }, (_, index) =>
          refundRow(orderIds[0], `batch-1-extra-${index}`),
        ),
      ],
      orderIds.slice(200, 400).map((id, index) => refundRow(id, `batch-2-${index}`)),
      [refundRow(orderIds[400], "batch-3-0")],
    ];
    const calls: Array<{ orderIds: string[]; from: number; to: number }> = [];
    const readPage = makeRefundReadPage((batch, from, to) => {
      calls.push({ orderIds: batch, from, to });
      const batchIndex = orderIds.indexOf(batch[0]) / 200;
      return {
        data: rowsByBatch[batchIndex].slice(from, to + 1),
        error: null,
        count: rowsByBatch[batchIndex].length,
      };
    });

    const result = await readStoreAnalyticsRefundRows(orderIds, readPage);

    const expectedRows = rowsByBatch.flat();
    expect(result.error).toBeNull();
    expect(result.data?.map(({ id, order_id }) => ({ id, order_id }))).toEqual(
      expectedRows.map(({ id, order_id }) => ({ id, order_id })),
    );
    expect(calls.every((call) => call.orderIds.length <= 200)).toBe(true);
    expect(
      calls
        .sort(
          (a, b) =>
            orderIds.indexOf(a.orderIds[0]) - orderIds.indexOf(b.orderIds[0]) || a.from - b.from,
        )
        .map(({ orderIds: batch, from, to }) => [batch.length, from, to]),
    ).toEqual([
      [200, 0, 999],
      [200, 1000, 1999],
      [200, 0, 999],
      [1, 0, 999],
    ]);
  });

  it("returns no partial rows when any bounded batch fails", async () => {
    const orderIds = Array.from(
      { length: 401 },
      (_, index) => `00000000-0000-4000-8000-${index.toString(16).padStart(12, "0")}`,
    );
    const readPage = makeRefundReadPage((batch, from) => {
      if (batch[0] === orderIds[200]) {
        return { data: null, error: { message: "refund read failed" }, count: null };
      }
      return {
        data: from === 0 ? [refundRow(batch[0], "row-0")] : [],
        error: null,
        count: 1,
      };
    });

    const result = await readStoreAnalyticsRefundRows(orderIds, readPage);

    expect(result).toEqual({ data: null, error: { message: "refund read failed" } });
  });
});

describe("store analytics captured payment reconciliation", () => {
  it("marks a fully refunded order unknown when multiple captured payment rows qualify", () => {
    const order = paidOrder({ status: "refunded" });
    const refund: StoreAnalyticsRefund = {
      order_id: order.id!,
      amount_cents: 10_000,
      status: "refunded",
      provider_ref: "provider-refund-1",
    };
    const result = calculateStoreAnalyticsRevenue(
      [order],
      [],
      [refund],
      [
        capture({
          id: "payment-older",
          status: "refunded",
          created_at: "2026-11-01T12:01:00.000Z",
        }),
        capture({
          id: "payment-newer",
          status: "refunded",
          created_at: "2026-11-01T12:02:00.000Z",
        }),
      ],
    );

    const unknownMessage = getStoreAnalyticsRefundUnknownMessage(result);
    expect(unknownMessage).not.toBeNull();
    expect(unknownMessage ?? "").toMatch(/multiple succeeded\/refunded payment rows/i);
  });

  it("marks a paid order unknown when its confirmed captured amount differs from the order total", () => {
    const order = paidOrder({ total_cents: 10_000 });
    const result = calculateStoreAnalyticsRevenue(
      [order],
      [],
      [],
      [capture({ amount_cents: 9_000 })],
    );

    const unknownMessage = getStoreAnalyticsRefundUnknownMessage(result);
    expect(unknownMessage).not.toBeNull();
    expect(unknownMessage ?? "").toMatch(/captured amount.*order total/i);
  });
});

describe("R53 financial scope and receipt identity", () => {
  it("never treats missing, unknown or noncanonical modes as live", () => {
    for (const payment_mode of [null, undefined, "LIVE", "live ", "sandbox", "free", "unknown"]) {
      const row = paidOrder({ payment_mode });
      expect(isLiveOrder(row)).toBe(false);
      expect(calculateStoreAnalyticsRevenue([row], [], [], []).currentGmv).toBe(0);
    }
    expect(getStoreAnalyticsMoneyScopeError([paidOrder({payment_mode:null})],[],[capture()])).toMatch(/mode is unverified/);
    expect(getStoreAnalyticsMoneyScopeError([paidOrder({payment_mode:"sandbox"})],[],[capture()])).toBeNull();
    expect(getStoreAnalyticsMoneyScopeError([paidOrder({status:"pending",payment_mode:null})],[],[])).toBeNull();
  });
  it("refuses unknown currency, foreign currency and mismatched capture currency in scalar RM reports", () => {
    for (const currency of [null, undefined, "USD", "myr"]) {
      expect(getStoreAnalyticsMoneyScopeError([paidOrder({currency})],[],[capture()])).toMatch(/explicit MYR/);
    }
    expect(getStoreAnalyticsMoneyScopeError([paidOrder()],[],[capture({currency:"USD"})])).toMatch(/does not match/);
    expect(getStoreAnalyticsMoneyScopeError([paidOrder()],[],[capture()])).toBeNull();
  });
  it("rejects duplicate or absent refund receipt identity, but distinct partial receipts sharing a provider reference count once each", () => {
    const a = {id:"r1",idempotency_key:"key1",order_id:"order-1",amount_cents:100,status:"refunded",provider_ref:"capture-ref"};
    const b = {...a,id:"r2",idempotency_key:"key2"};
    expect(getStoreAnalyticsMoneyScopeError([paidOrder()],[a,b],[capture()])).toBeNull();
    const result = calculateStoreAnalyticsRevenue([paidOrder()],[],[a,b],[capture()]);
    expect(result.currentRefundCents).toBe(200);
    expect(getStoreAnalyticsRefundUnknownMessage(result)).toBeNull();
    for (const duplicate of [a,{...b,idempotency_key:a.idempotency_key},{...b,idempotency_key:null}]) {
      expect(getStoreAnalyticsMoneyScopeError([paidOrder()],[a,duplicate],[capture()])).toMatch(/receipt identity/);
    }
    const duplicateResult = calculateStoreAnalyticsRevenue([paidOrder()],[],[a,{...b,idempotency_key:a.idempotency_key}],[capture()]);
    expect(duplicateResult.currentRefundCents).toBe(100);
    expect(getStoreAnalyticsRefundUnknownMessage(duplicateResult)).not.toBeNull();
  });
});
