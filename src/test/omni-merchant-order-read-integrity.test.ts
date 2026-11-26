// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readMerchantOrdersFiltered } from "@/lib/store/merchant-orders-query.server";
import {
  latestOrderPayment,
  selectMerchantOrderPage,
  type MerchantOrderCandidate,
} from "@/lib/store/merchant-order-page";
import {
  compareOrderReadPosition,
  isOrderReadTimestamp,
  orderReadTimestampMicros,
} from "@/lib/store/order-read-timestamp";

const mocks = vi.hoisted(() => ({ from: vi.fn(), staff: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: mocks.from } }));
vi.mock("@/lib/staff-guard.server", () => ({ assertStaff: mocks.staff }));

const uuid = (n: number) => `11111111-1111-4111-8111-${String(n).padStart(12, "0")}`;
const ACTOR = uuid(900);
const A = uuid(3),
  B = uuid(2),
  C = uuid(1);
const TIME = "2026-11-24T10:00:00.123456Z";
type Fixture = { data: unknown; count: number | null; error?: unknown };
type RawRow = Record<string, unknown>;
type FixtureItem = {
  id: string;
  order_id: string;
  variant_id: string;
  product_title: string;
  variant_label: string | null;
  quantity: number;
  unit_price_cents: number;
};
type FixturePayment = { id: string; provider: string; status: string; created_at: string };
type FixtureOrder = MerchantOrderCandidate &
  RawRow & {
    order_items: FixtureItem[];
    payments: FixturePayment[];
    order_entitlements: { id: string; kind: string; state: string }[] | null;
    free_claims: { id: string; order_id: string; variant_id: string }[];
  };

function order(id = A, patch: Partial<FixtureOrder> = {}): FixtureOrder {
  const seed = Number(id.slice(-3));
  return {
    id,
    created_at: TIME,
    status: "paid",
    payment_mode: "live",
    total_cents: 2500,
    currency: "MYR",
    user_id: null,
    commerce_quote: null,
    shipping_name: "Buyer",
    guest_email: "buyer@example.com",
    shipping_phone: null,
    shipping_city: "Kuala Lumpur",
    shipping_postcode: null,
    shipping_country: "MY",
    carrier: null,
    tracking_number: null,
    tracking_url: null,
    order_items: [
      {
        id: uuid(100 + seed),
        order_id: id,
        variant_id: uuid(700),
        product_title: "Jersey",
        variant_label: null,
        quantity: 1,
        unit_price_cents: 2500,
      },
    ],
    payments: [{ id: uuid(200 + seed), provider: "hitpay", status: "succeeded", created_at: TIME }],
    order_entitlements: null,
    free_claims: [],
    ...patch,
  };
}

function fixture(data: unknown[], count = data.length): Fixture {
  return { data, count, error: null };
}

function queryDouble(result: Fixture) {
  const query = {
    then: (resolve: (value: Fixture) => unknown, reject: (error: unknown) => unknown) =>
      Promise.resolve(result).then(resolve, reject),
    select: vi.fn(),
    eq: vi.fn(),
    gte: vi.fn(),
    lt: vi.fn(),
    order: vi.fn(),
    limit: vi.fn(),
    in: vi.fn(),
  };
  for (const method of ["select", "eq", "gte", "lt", "order", "limit", "in"] as const)
    query[method].mockReturnValue(query);
  return query;
}

function database(rows: RawRow[], rechecked = rows) {
  const tables: Record<string, Fixture[]> = {
    orders: [fixture(structuredClone(rows)), fixture(structuredClone(rechecked))],
  };
  for (const table of ["order_items", "payments", "order_entitlements", "free_claims"]) {
    const children = rows.flatMap((row) => {
      const embedded = Array.isArray(row[table]) ? row[table] : row[table] ? [row[table]] : [];
      return embedded.map((child: RawRow) => ({ ...structuredClone(child), order_id: row.id }));
    });
    tables[table] = [fixture(children)];
  }
  const calls: Record<string, ReturnType<typeof queryDouble>[]> = {};
  mocks.from.mockImplementation((table: string) => {
    const result = tables[table]?.shift();
    if (!result) throw new Error(`Unexpected table ${table}`);
    const query = queryDouble(result);
    (calls[table] ??= []).push(query);
    return query;
  });
  return { tables, calls };
}

async function read(input: RawRow = {}, expectedSnapshot?: string) {
  const page = await readMerchantOrdersFiltered(ACTOR, input, {
    integrity: "mcp",
    expectedSnapshot,
  });
  if (!("snapshot_fingerprint" in page)) throw new Error("Strict metadata missing");
  return page;
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.staff.mockResolvedValue(["admin"]);
});

describe("exact operational order chronology", () => {
  it("preserves microseconds and compares offset-equivalent instants", () => {
    expect(orderReadTimestampMicros("2026-11-24T18:00:00.123456+08:00")).toBe(
      orderReadTimestampMicros(TIME),
    );
    expect(
      orderReadTimestampMicros(TIME)! - orderReadTimestampMicros("2026-11-24T10:00:00.123455Z")!,
    ).toBe(1n);
    expect(
      compareOrderReadPosition(
        { id: A, created_at: TIME },
        { id: B, created_at: "2026-11-24T18:00:00.123456+08:00" },
      ),
    ).toBe(1);
  });

  it.each([
    "2026-02-30T00:00:00Z",
    "2026-02-29T00:00:00Z",
    "2026-11-24",
    "2026-11-24T10:00:00",
    "2026-11-24T24:00:00Z",
    "2026-11-24T10:00:00.1234567Z",
    "2026-11-24T10:00:00+14:01",
  ])("rejects invalid chronology %s", (value) => {
    expect(isOrderReadTimestamp(value)).toBe(false);
    expect(() => latestOrderPayment([{ id: A, created_at: value }])).toThrow("chronology");
  });

  it("chooses the actual later payment before the ID tie-breaker", () => {
    const earlier = { id: A, created_at: "2026-11-24T10:00:00.123455Z", status: "failed" };
    const later = { id: B, created_at: TIME, status: "succeeded" };
    expect(latestOrderPayment([earlier, later])).toEqual(later);
    expect(latestOrderPayment([{ ...earlier, created_at: TIME }, later])).toMatchObject({ id: A });
  });

  it("orders by the instant, then unique ID, through the actual merchant selector", () => {
    const a = order(A, { created_at: "2026-11-25T00:00:00.123455+08:00" });
    const b = order(B, { created_at: "2026-11-24T16:00:00.123456Z" });
    const selected = selectMerchantOrderPage([a, b], {
      category: "all",
      paymentMode: "all",
      action: "all",
      offset: 0,
      limit: 1,
    });
    expect(selected.ids).toEqual([B]);
  });
});

describe("strict merchant order evidence and cursor dataset", () => {
  it("preserves default source classification and separates free claims from entitlement orders", async () => {
    const product = order(A);
    const free = order(B, {
      total_cents: 0,
      payment_mode: "free",
      payments: [],
      free_claims: [{ id: uuid(402), order_id: B, variant_id: uuid(700) }],
      order_items: [{ ...order(B).order_items[0], unit_price_cents: 0 }],
    });
    const flex = {
      ...order(C, { order_items: [] }),
      order_entitlements: { id: uuid(501), kind: "flex_entry", state: "fulfilled" },
    };
    database([product, free, flex]);
    const page = await read();
    expect(page.total).toBe(2);
    expect(page.scanned_orders).toBe(3);
    expect(page.rows.map((row) => [row.id, row.order_family])).toEqual([
      [A, "product_order"],
      [B, "free_claim"],
    ]);
    expect(page.snapshot_fingerprint).toMatch(/^[0-9a-f]{64}$/);
    expect(page.integrity_basis).toBe("bounded_rechecked_operational_read_not_atomic_snapshot");
  });

  it("does not infer a free claim from a mismatched FK variant or merely zero order value", async () => {
    const item = { ...order(A).order_items[0], unit_price_cents: 0 };
    const bad = order(A, { total_cents: 0, payment_mode: "free", payments: [], order_items: [item], free_claims: [{id: uuid(401), order_id: A, variant_id: uuid(701)}] });
    const freeStamp = order(B, { total_cents: 0, payment_mode: "free", payments: [], order_items: [{ ...order(B).order_items[0], unit_price_cents: 0 }] });
    database([bad, freeStamp]);
    expect((await read({category:"free_claim"})).total).toBe(0);
    database([bad, freeStamp]);
    expect((await read({category:"review"})).rows.map(row=>row.order_family)).toEqual(["review","review"]);
    const db=database([bad]);
    (db.tables.free_claims[0].data as RawRow[])[0].variant_id=uuid(700);
    await expect(read({category:"all"})).rejects.toMatchObject({code:"read_incomplete"});
  });
  it("keeps exact membership and Flex family facets and refuses guessed live modes", async () => {
    const membership = { ...order(A, {order_items: []}), order_entitlements: {id:uuid(501),kind:"membership",state:"fulfilled"} };
    const flex = { ...order(B, {order_items: []}), order_entitlements: {id:uuid(502),kind:"flex_entry",state:"fulfilled"} };
    const unknown = order(C,{payment_mode:"LIVE"});
    database([membership,flex,unknown]);
    expect((await read({category:"membership"})).rows.map(row=>row.id)).toEqual([A]);
    database([membership,flex,unknown]);
    expect((await read({category:"flex_league"})).rows.map(row=>row.id)).toEqual([B]);
    database([membership,flex,unknown]);
    expect((await read({category:"all",paymentMode:"unknown"})).rows.map(row=>row.id)).toEqual([C]);
  });
  it("scopes store-manager all, counts, and fingerprints to store evidence and rejects unrelated facets before DB reads", async () => {
    const product = order(A);
    const membership = { ...order(B, {order_items: []}), order_entitlements: {id:uuid(501),kind:"membership",state:"fulfilled"} };
    const mixed = { ...order(C), order_entitlements: {id:uuid(502),kind:"league_entry",state:"fulfilled"} };
    mocks.staff.mockResolvedValue(["store_manager"]);
    for (const category of ["membership", "competition", "flex_league", "team_league", "mixed", "unclassified"]) {
      await expect(read({ category })).rejects.toMatchObject({ code: "forbidden" });
    }
    expect(mocks.from).not.toHaveBeenCalled();
    // Only the scoped order is verified via the direct relation queries.
    const db = database([product, membership, mixed]);
    for (const table of ["order_items", "payments", "order_entitlements", "free_claims"]) {
      const child = db.tables[table][0];
      const data = (child.data as RawRow[]).filter(row => row.order_id === A);
      db.tables[table][0] = fixture(data);
    }
    const page = await read({ category: "all" });
    expect(page.rows.map(row => row.id)).toEqual([A]);
    expect(page.total).toBe(1);
    expect(page.status_counts.all).toBe(1);
    expect(page.scanned_orders).toBe(1);
  });
  it("keeps a complete dataset fingerprint stable across offsets", async () => {
    database([order(A), order(B)]);
    const first = await read({ limit: 1 });
    database([order(A), order(B)]);
    const second = await read({ offset: 1, limit: 1 }, first.snapshot_fingerprint);
    expect(first.rows.map((row) => row.id)).toEqual([A]);
    expect(second.rows.map((row) => row.id)).toEqual([B]);
    expect(second.snapshot_fingerprint).toBe(first.snapshot_fingerprint);
    expect(second.total).toBe(2);
  });

  it("uses the existing payment-environment filter, keeping unknown distinct", async () => {
    database([order(A), order(B, { payment_mode: "sandbox" }), order(C, { payment_mode: null })]);
    const page = await read({ category: "all", paymentMode: "unknown" });
    expect(page.rows.map((row) => row.id)).toEqual([C]);
    expect(page.total).toBe(1);
  });

  it("rejects same-count reorder and replacement between pages", async () => {
    database([order(A), order(B)]);
    const first = await read({ limit: 1 });
    for (const changed of [
      [order(B, { created_at: "2026-11-24T10:00:00.123457Z" }), order(A)],
      [order(A), order(C)],
    ]) {
      database(changed);
      await expect(read({ offset: 1, limit: 1 }, first.snapshot_fingerprint)).rejects.toMatchObject(
        { code: "read_stale" },
      );
    }
  });

  it("rejects filters changed under the same dataset fingerprint", async () => {
    database([order(A)]);
    const first = await read();
    database([order(A)]);
    await expect(read({ category: "all" }, first.snapshot_fingerprint)).rejects.toMatchObject({
      code: "read_stale",
    });
  });

  it("rejects a parent changed between verification and hydration even with the same identity/count", async () => {
    database([order(A)], [order(A, { shipping_name: "Changed" })]);
    await expect(read()).rejects.toMatchObject({ code: "read_stale" });
  });

  it("does not accept a capped order scan or missing exact count", async () => {
    for (const count of [2, null]) {
      const db = database([order(A)]);
      db.tables.orders[0].count = count;
      await expect(read()).rejects.toMatchObject({ code: "read_incomplete" });
    }
    const overLimit = database([order(A)]);
    overLimit.tables.orders[0] = fixture(Array.from({ length: 1001 }, () => order(A)));
    await expect(read()).rejects.toMatchObject({ code: "read_incomplete" });
  });

  it.each(["order_items", "payments", "order_entitlements", "free_claims"])(
    "refuses failed, missing, and capped %s reads",
    async (table) => {
      for (const broken of [
        { data: null, count: null, error: { message: "PRIVATE_DB_DIAGNOSTIC" } },
        { data: null, count: 0, error: null },
        { data: [], count: 1, error: null },
      ]) {
        const db = database([order(A)]);
        db.tables[table][0] = broken;
        const error = await read().catch((error) => error);
        expect(["read_failed", "read_incomplete"]).toContain(error.code);
        expect(String(error)).not.toContain("PRIVATE_DB_DIAGNOSTIC");
      }
    },
  );

  it("rejects a hidden payment even when the embedded relation says empty", async () => {
    const db = database([order(A, { payments: [] })]);
    db.tables.payments[0] = fixture([{ ...order(A).payments[0], order_id: A }]);
    await expect(read()).rejects.toMatchObject({ code: "read_incomplete" });
  });

  it("rejects changed payment content and quantity even if identities and counts match", async () => {
    for (const table of ["payments", "order_items"]) {
      const db = database([order(A)]);
      const rows = db.tables[table][0].data as RawRow[];
      if (table === "payments") rows[0].status = "failed";
      else rows[0].quantity = 2;
      await expect(read()).rejects.toMatchObject({ code: "read_incomplete" });
    }
  });

  it("rejects duplicate and cross-order child rows", async () => {
    const duplicated = database([order(A)]);
    const payment = (duplicated.tables.payments[0].data as RawRow[])[0];
    duplicated.tables.payments[0] = fixture([payment, payment]);
    await expect(read()).rejects.toMatchObject({ code: "read_incomplete" });
    const crossOrder = database([order(A)]);
    (crossOrder.tables.order_items[0].data as RawRow[])[0].order_id = B;
    await expect(read()).rejects.toMatchObject({ code: "read_incomplete" });
  });

  it("distinguishes a real empty dataset and actual absent payments from read failures", async () => {
    database([]);
    expect(await read()).toMatchObject({ total: 0, scanned_orders: 0, rows: [] });
    database([order(A, { payments: [] })]);
    const page = await read();
    expect(page.rows[0].payments).toEqual([]);
  });

  it("validates parent identity, money, and calendar dates before showing facts", async () => {
    for (const patch of [
      { id: "not-an-id" },
      { total_cents: NaN },
      { created_at: "2026-02-30T00:00:00Z" },
    ]) {
      database([order(A, patch)]);
      await expect(read()).rejects.toMatchObject({ code: "read_incomplete" });
    }
  });

  it("reauthorizes before every source read", async () => {
    mocks.staff.mockRejectedValue(new Error("Forbidden"));
    await expect(read()).rejects.toThrow("Forbidden");
    expect(mocks.from).not.toHaveBeenCalled();
  });
});
