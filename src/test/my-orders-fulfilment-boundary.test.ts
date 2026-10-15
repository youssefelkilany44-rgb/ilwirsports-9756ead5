import { beforeEach, describe, expect, it, vi } from "vitest";
import { mayMentionShipping, orderHasDownloadLine } from "@/lib/store/order-fulfilment";

const state = vi.hoisted(() => ({
  orders: [] as any[], items: [] as any[], reads: [] as any[],
  callerError: null as any, itemError: null as any, shipmentError: false,
}));

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const chain: any = {
      middleware: () => chain, inputValidator: () => chain,
      handler: (fn: any) => (input: any) => {
        if (!input.context?.userId) throw new Error("Unauthorized");
        return fn(input);
      },
    };
    return chain;
  },
}));
vi.mock("@tanstack/react-start/server", () => ({ getRequest: () => null }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: (table: string) => query("admin", table) },
}));

function columns(select: string): string[] {
  let depth = 0;
  return select.split("").map((char) => {
    if (char === "(") depth++;
    if (char === ")") depth--;
    return char === "," && depth === 0 ? "|" : char;
  }).join("").split("|").map((column) => column.trim());
}

function query(client: string, table: string) {
  if (!["orders", "order_items"].includes(table)) throw new Error(`Unexpected table ${table}`);
  const read = { client, table, select: "", filters: [] as any[] };
  state.reads.push(read);
  const result = () => {
    const error = client === "caller" && read.select.includes("commerce_quote")
      ? state.callerError : table === "order_items" ? state.itemError
      : state.shipmentError && read.select.includes("carrier") ? { message: "legacy columns absent" } : null;
    const rows = (table === "orders" ? state.orders : state.items)
      .filter((row) => read.filters.every(([key, value, kind]) => kind === "in" ? value.includes(row[key]) : row[key] === value))
      .map((row) => Object.fromEntries(columns(read.select).map((column) => {
        if (column.startsWith("order_items(")) {
          const keys = columns(column.slice(12, -1));
          return ["order_items", (row.order_items ?? []).map((item: any) =>
            Object.fromEntries(keys.map((key) => [key, item[key]])))];
        }
        if (column.startsWith("variant:")) {
          const product = row.variant?.products;
          return ["variant", product ? { products: Object.fromEntries(
            ["product_kind", "delivery_method"].filter((key) => column.includes(key)).map((key) => [key, product[key]]),
          ) } : null];
        }
        return [column, row[column]];
      })));
    return { data: rows, error };
  };
  const builder: any = {
    select: (value: string) => { read.select = value; return builder; },
    eq: (key: string, value: any) => { read.filters.push([key, value, "eq"]); return builder; },
    in: (key: string, value: any) => { read.filters.push([key, value, "in"]); return builder; },
    order: () => builder,
    maybeSingle: async () => { const res = result(); return { ...res, data: res.data[0] ?? null }; },
    then: (resolve: any, reject: any) => Promise.resolve(result()).then(resolve, reject),
  };
  return builder;
}

import { getMyOrders } from "@/lib/orders.functions";
const caller = { from: (table: string) => query("caller", table) };
const invoke = () => (getMyOrders as any)({ context: { supabase: caller, userId: "owner" } });
const download = { product_kind: "digital_download", delivery_method: "download" };
const physical = { product_kind: "physical", delivery_method: "shipping" };
function order(id: string, quote: any = null, userId = "owner") {
  return { id, user_id: userId, status: "paid", total_cents: 0, commerce_quote: quote,
    order_items: [{ id: `${id}-item`, quantity: 1, product_title: "Fixture", variant_id: "private-variant" }] };
}
function item(orderId: string, product: any) {
  return { order_id: orderId, variant_id: "variant", variant: { products: product } };
}

beforeEach(() => {
  state.orders = []; state.items = []; state.reads = [];
  state.callerError = null; state.itemError = null; state.shipmentError = false;
});

describe("getMyOrders real handler and fulfilment helper through projected, filtered boundaries", () => {
  it("keeps the immutable quote ahead of changed catalogue truth and omits raw quote", async () => {
    state.orders = [order("snapshot", { quote_hash: "private-hash", lines: [{ ...download, unit_price_cents: 1900 }] })];
    state.items = [item("snapshot", physical)];
    const [row] = await invoke();
    expect(row.quote_lines).toEqual([download]);
    expect(orderHasDownloadLine(row.quote_lines)).toBe(true);
    expect(row).not.toHaveProperty("commerce_quote");
    expect(JSON.stringify(row)).not.toContain("private-hash");
    expect(state.reads.filter((read) => read.client === "admin")).toEqual([]);
    expect(row.order_items[0]).not.toHaveProperty("variant_id");
  });

  it("recovers a null-quote free digital claim into the card's exact two keys", async () => {
    state.orders = [order("free")];
    state.items = [item("free", { ...download, secret: "catalogue-secret" })];
    const [row] = await invoke();
    expect(row.quote_lines).toEqual([download]);
    expect(mayMentionShipping(row.quote_lines)).toBe(false);
    expect(orderHasDownloadLine(row.quote_lines)).toBe(true);
    expect(row).not.toHaveProperty("commerce_quote");
  });

  it.each([[[physical], false], [[download, physical], true]])("preserves physical/mixed fallback truth %j", async (products, hasDownload) => {
    state.orders = [order("fallback", { lines: "unusable" })];
    state.items = products.map((product) => item("fallback", product));
    const [row] = await invoke();
    expect(row.quote_lines).toEqual(products);
    expect(mayMentionShipping(row.quote_lines)).toBe(true);
    expect(orderHasDownloadLine(row.quote_lines)).toBe(hasDownload);
  });

  it.each([false, true])("keeps the genuine legacy parcel default when items are absent/unreadable (%s)", async (unreadable) => {
    state.orders = [order("legacy")];
    if (unreadable) state.itemError = { message: "denied" };
    state.shipmentError = true;
    const [row] = await invoke();
    expect(row.quote_lines).toBeNull();
    expect(mayMentionShipping(row.quote_lines)).toBe(true);
    expect(orderHasDownloadLine(row.quote_lines)).toBe(false);
    expect(row).not.toHaveProperty("commerce_quote");
  });

  it("keeps an intentionally empty snapshot without consulting catalogue", async () => {
    state.orders = [order("empty", { lines: [] })];
    state.items = [item("empty", physical)];
    expect((await invoke())[0].quote_lines).toEqual([]);
    expect(state.reads.filter((read) => read.client === "admin")).toEqual([]);
  });

  it("does not return or consult another user's order", async () => {
    state.orders = [order("mine"), order("other", null, "other-user")];
    state.items = [item("mine", download), item("other", physical)];
    expect((await invoke()).map((row: any) => row.id)).toEqual(["mine"]);
    expect(state.reads.filter((read) => read.client === "admin").every((read) =>
      read.filters.some(([, value]: any) => value === "mine"))).toBe(true);
    expect(state.reads[0].filters).toContainEqual(["user_id", "owner", "eq"]);
  });

  it("does not consult privileged fulfilment after caller read denial", async () => {
    state.orders = [order("free")]; state.callerError = { message: "caller denied" };
    await expect(invoke()).rejects.toThrow("caller denied");
    expect(state.reads.filter((read) => read.client === "admin")).toEqual([]);
  });

  it("does not reach any table after middleware denial", () => {
    expect(() => (getMyOrders as any)({ context: { supabase: caller } })).toThrow("Unauthorized");
    expect(state.reads).toEqual([]);
  });
});
