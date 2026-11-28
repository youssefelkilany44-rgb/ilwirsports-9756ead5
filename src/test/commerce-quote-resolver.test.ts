import { beforeEach, expect, it, vi } from "vitest";
import { resolveProductCapabilities } from "@/lib/product-capabilities";
import { resolveCommerceQuote, persistCommerceQuote } from "@/lib/commerce-quote.server";
import { OBSIDIAN_INPUT_PRESET } from "@/lib/product-personalization";

const membership = vi.hoisted(() => vi.fn());
const notifyAdmins = vi.hoisted(() => vi.fn());
vi.mock("@/lib/membership.functions", () => ({ resolveActiveMembershipTier: membership }));
vi.mock("@/lib/notify-admins.server", () => ({ notifyAdmins }));
beforeEach(() => {
  membership.mockResolvedValue({ ok: true, tier: "pro" });
  notifyAdmins.mockClear();
});

type VariantRow = {
  id: string;
  product_id?: string;
  price_cents: number;
  stock: number;
  reserved: number;
  package_id?: string;
  products: Record<string, unknown>;
};

/**
 * Projection-aware fake: a nested `products` object is filtered to exactly the
 * fields the production SELECT string asked for, so a column the real query
 * omits is genuinely absent from the row the resolver sees. This is what makes
 * the capability-parity tests meaningful — a locally copied predicate cannot
 * pass them.
 */
function projectNested(row: VariantRow, fields: string, omitProductField: string | null): VariantRow {
  const match = fields.match(/products:product_id\(([^)]*)\)/);
  if (!match) return row;
  const selected = match[1].split(/,\s*/).map((field) => field.trim());
  const products = Object.fromEntries(
    Object.entries(row.products).filter(
      ([key]) => key !== omitProductField && (selected.includes(key) || key === "id" || key === "price_cents" || key === "currency"),
    ),
  );
  return { ...row, products };
}

function client(overrides: Record<string, any> = {}, omitProductField: string | null = null) {
  const projections: Array<{ table: string; fields: string }> = [];
  const results: Record<string, any> = {
    product_variants: { data: [{ id: "v1", product_id: "p1", price_cents: 7900, stock: 10, reserved: 0, products: {
      id: "p1", slug: "test-product", currency: "MYR", product_kind: "physical", preorder: false,
      is_active: true, status: "published", catalog_visible: true,
    } }], error: null },
    commerce_welcome_blocking_orders_v1: { count: 1, error: null }, commerce_welcome_claims: { data: null, error: null },
    store_volume_tiers: { data: [{ id: "volume", product_id: "p1", min_qty: 3, discount_pct: 10 }], error: null },
    product_bundles: { data: [], error: null }, store_gwp_offers: { data: null, error: null },
    shipping_rates: { data: { region: "MY", rate_cents: 1000, free_above_cents: 25000, currency: "MYR" }, error: null },
    ...overrides,
  };
  const from = vi.fn((table: string) => {
    if (!(table in results)) throw new Error(`Unexpected table ${table}`);
    const query: any = { fields: "", filters: [] as Array<[string, unknown]> };
    query.select = (fields: string) => {
      query.fields = fields;
      projections.push({ table, fields });
      return query;
    };
    query.eq = (column: string, value: unknown) => {
      query.filters.push([column, value]);
      return query;
    };
    query.in = (column: string, values: unknown[]) => {
      query.filters.push([column, values]);
      return query;
    };
    const resolve = () => {
      const result = results[table];
      if (table !== "product_variants" || !Array.isArray(result?.data)) return result;
      const rows = (result.data as VariantRow[]).filter((row) =>
        query.filters.every(([column, value]: [string, unknown]) =>
          column === "id" ? (value as string[]).includes(row.id)
          : column === "product_id" ? row.product_id === value
          : true,
        ),
      );
      return { ...result, data: rows.map((row) => projectNested(row, query.fields, omitProductField)) };
    };
    for (const method of ["order", "limit"]) query[method] = () => query;
    query.maybeSingle = async () => {
      const resolved = resolve();
      return { data: Array.isArray(resolved?.data) ? (resolved.data[0] ?? null) : resolved?.data, error: resolved?.error ?? null };
    };
    query.then = (onFulfilled: any, onRejected: any) => Promise.resolve(resolve()).then(onFulfilled, onRejected);
    return query;
  });
  return { from, rpc: vi.fn().mockImplementation(async (name: string) => { if(name==="commerce_free_reward_quote_v1") return {data:{status:"none",amount_cents:0},error:null}; throw new Error("Unexpected RPC "+name); }), projections };
}
const request = { items: [{ variant_id: "v1", quantity: 3 }], shipping_country: "MY" };

it("resolves returning Pro prices from database rows rather than client prices", async () => {
  const quote = await resolveCommerceQuote(client(), request, "user-1");
  expect(quote.grand_total_cents).toBe(21263); expect(quote.membership_snapshot.welcome_eligible).toBe(false);
});

const overrideVariant = (overrides: Record<string, unknown>) => ({
  data: [{
    id: "v1", product_id: "p1", price_cents: 7900, stock: 10, reserved: 0,
    products: {
      id: "p1", slug: "override-product", currency: "MYR", product_kind: "physical", preorder: false,
      is_active: true, status: "published", catalog_visible: true,
      fulfillment_type: "physical", inventory_policy: "finite",
      delivery_method: "none", billing_model: "one_time", payment_policy: "external_provider",
      ...overrides,
    },
  }],
  error: null,
});

it("C-I1: the authoritative quote reads the capability atoms a valid no-shipping override needs", async () => {
  const db = client({ product_variants: overrideVariant({}) });
  const quote = await resolveCommerceQuote(db, request, "user-1");
  expect(quote.lines[0].delivery_method).toBe("none");
  expect(quote.shipping_cents).toBe(0);
  expect(quote.payable_shipping_cents).toBe(0);
});

it("C-I1: the quote refuses a malformed declared atom before pricing, shipping or payment", async () => {
  const db = client({ product_variants: overrideVariant({ delivery_method: "teleport" }) });
  await expect(resolveCommerceQuote(db, request, "user-1")).rejects.toThrow("QUOTE_ITEMS_UNAVAILABLE");
  expect(db.from).not.toHaveBeenCalledWith("shipping_rates");
});

it("C-I1: the gift line reads the same capability atoms as the paid line", async () => {
  const db = client({
    store_gwp_offers: {
      data: { id: "offer-1", reward_type: "product", threshold_cents: 1, currency: "MYR",
        gift_product_id: "gift-p", gift_variant_id: "gift-v", gift_variant_rotation: null },
      error: null,
    },
    product_variants: { data: [
      { id: "v1", product_id: "p1", price_cents: 7900, stock: 10, reserved: 0,
        products: { id: "p1", slug: "paid", currency: "MYR", product_kind: "physical", preorder: false,
          is_active: true, status: "published", catalog_visible: true } },
      { id: "gift-v", product_id: "gift-p", price_cents: 0, stock: 5, reserved: 0,
        products: { id: "gift-p", slug: "gift", currency: "MYR", product_kind: "physical", preorder: false,
          is_active: true, status: "published", catalog_visible: true,
          fulfillment_type: "physical", inventory_policy: "finite",
          delivery_method: "none", billing_model: "one_time", payment_policy: "external_provider" } },
    ], error: null },
  });
  const quote = await resolveCommerceQuote(db, request, "user-1");
  const gift = quote.lines.find((line) => line.gift_offer_id === "offer-1");
  expect(gift?.delivery_method).toBe("none");
});

it("NEGATIVE CONTROL: dropping one atom from the real projection loses the override", async () => {
  const db = client({ product_variants: overrideVariant({}) }, "delivery_method");
  const quote = await resolveCommerceQuote(db, request, "user-1");
  expect(quote.lines[0].delivery_method).toBe("shipping");
  expect(quote.shipping_cents).toBeGreaterThan(0);
});

it.each(["product_variants", "commerce_welcome_blocking_orders_v1", "commerce_welcome_claims", "store_volume_tiers", "product_bundles", "store_gwp_offers", "shipping_rates"])("fails closed on %s read errors", async (table) => {
  await expect(resolveCommerceQuote(client({ [table]: { data: null, count: null, error: { message: "denied" } } }), request, "user-1")).rejects.toThrow("QUOTE_READ_FAILED");
});
it("does not treat failed membership lookup as free membership", async () => {
  membership.mockResolvedValue({ ok: false, reason: "database offline" });
  try {
    await resolveCommerceQuote(client(), request, "user-1");
    throw new Error("expected quote resolution to refuse pricing");
  } catch (error) {
    expect(error).toMatchObject({
      message: "QUOTE_MEMBERSHIP_UNAVAILABLE",
      code: "QUOTE_MEMBERSHIP_UNAVAILABLE",
      reason: "database offline",
    });
  }
});
it("skips an unscoped legacy volume campaign instead of failing every quote (T015)", async () => {
  // The old behaviour threw QUOTE_UNSCOPED_PRODUCT_RULE store-wide. Now the bad
  // rule is skipped (no discount), the customer is still priced, and the owner
  // is alerted once.
  const quote = await resolveCommerceQuote(
    client({ store_volume_tiers: { data: [{ id: "bad", product_id: null }], error: null } }),
    request,
    null,
  );
  expect(quote.lines).toHaveLength(1);
  expect(quote.product_discounts).toHaveLength(0);
  expect(notifyAdmins).toHaveBeenCalledTimes(1);
});
it("does not grant welcome again while another order holds its claim", async () => {
  const quote = await resolveCommerceQuote(client({ commerce_welcome_blocking_orders_v1: { count: 0, error: null }, commerce_welcome_claims: { data: { order_id: "other" }, error: null } }), request, "user-1");
  expect(quote.membership_snapshot.welcome_eligible).toBe(false);
});
it("refuses a persistence RPC failure or mismatched read-back hash", async () => {
  const quote = await resolveCommerceQuote(client(), request, "user-1");
  const db = client(); db.rpc.mockResolvedValueOnce({ error: { message: "denied" } })
    .mockResolvedValueOnce({ data: { quote_hash: "wrong" }, error: null })
    .mockResolvedValueOnce({ data: quote, error: null });
  await expect(persistCommerceQuote(db, "order", quote)).rejects.toThrow("QUOTE_PERSISTENCE_FAILED");
  await expect(persistCommerceQuote(db, "order", quote)).rejects.toThrow("QUOTE_PERSISTENCE_FAILED");
  await expect(persistCommerceQuote(db, "order", quote)).resolves.toBeUndefined();
});

it("keeps two printed lines for one SKU while gating their combined stock", async () => {
  const variantId = "11111111-1111-1111-1111-111111111111";
  const revision = "33333333-3333-3333-3333-333333333333";
  const config = { ...OBSIDIAN_INPUT_PRESET, revision };
  const makeClient = (stock: number) => client({ product_variants: { data: [{
    id: variantId, price_cents: 7900, stock, reserved: 0, package_id: "package-1",
    products: {
      id: "p1", slug: "ilwir-obsidian-energy", currency: "MYR", product_kind: "physical",
      preorder: false, is_active: true, status: "published", catalog_visible: true,
      customer_input_schema: config,
    },
  }], error: null } });
  const items = [
    { variant_id: variantId, quantity: 2, customization: { config_revision: revision,
      values: { personalization_mode: "name_number", printed_name: "yusuf", player_number: "07" } } },
    { variant_id: variantId, quantity: 1, customization: { config_revision: revision,
      values: { personalization_mode: "name_number", printed_name: "ALI", player_number: "10" } } },
  ];
  const quote = await resolveCommerceQuote(makeClient(3), { items }, "user-1");
  expect(quote.quote_version).toBe("2026-09-27.2");
  expect(quote.lines).toHaveLength(2);
  expect(quote.lines.map((line) => line.customization?.values.printed_name).sort()).toEqual(["ALI", "YUSUF"]);
  expect(quote.product_discounts[0]?.amount_cents).toBe(2370);
  const modeValues: Record<string, string>[] = [
    { personalization_mode: "standard" },
    { personalization_mode: "number_only", player_number: "07" },
    { personalization_mode: "name_number", printed_name: "YUSUF", player_number: "07" },
  ];
  const modeQuotes = await Promise.all(modeValues.map((values) =>
    resolveCommerceQuote(makeClient(3), { items: [{ variant_id: variantId, quantity: 1,
      customization: { config_revision: revision, values } }] }, "user-1")));
  expect(modeQuotes.map((priced) => priced.lines[0].unit_price_cents)).toEqual([7900, 7900, 7900]);
  expect(new Set(modeQuotes.map((priced) => priced.grand_total_cents)).size).toBe(1);
  await expect(resolveCommerceQuote(makeClient(2), { items }, "user-1"))
    .rejects.toThrow("QUOTE_INSUFFICIENT_STOCK");
  await expect(resolveCommerceQuote(makeClient(3), { items: [{ ...items[0], customization: {
    ...items[0].customization, config_revision: "44444444-4444-4444-4444-444444444444",
  } }] }, "user-1")).rejects.toThrow(`QUOTE_LINE_CONFIG_STALE:${variantId}`);
  await expect(resolveCommerceQuote(makeClient(3), {
    items: [{ variant_id: variantId, quantity: 1 }],
  }, "user-1")).rejects.toThrow(`QUOTE_LINE_NEEDS_CONFIGURATION:${variantId}`);
});

it("names every legacy unprinted line with a structured code and never prices the bag", async () => {
  const printed = "11111111-1111-1111-1111-111111111111";
  const plain = "55555555-5555-5555-5555-555555555555";
  const revision = "33333333-3333-3333-3333-333333333333";
  const product = (id: string, schema: unknown) => ({
    id, slug: id, currency: "MYR", product_kind: "physical", preorder: false, is_active: true,
    status: "published", catalog_visible: true, customer_input_schema: schema,
  });
  const db = client({ product_variants: { data: [
    { id: printed, price_cents: 7900, stock: 5, reserved: 0, package_id: "pk", products: product("jersey", { ...OBSIDIAN_INPUT_PRESET, revision }) },
    { id: plain, price_cents: 2900, stock: 5, reserved: 0, products: product("socks", null) },
  ], error: null } });
  const failure = await resolveCommerceQuote(db, { items: [
    { variant_id: plain, quantity: 1 },
    { variant_id: printed, quantity: 1 },
  ] }, null).then(() => null, (error: Error) => error);
  expect(failure?.message).toBe(`QUOTE_LINE_NEEDS_CONFIGURATION:${printed}`);
  expect(db.from).not.toHaveBeenCalledWith("store_volume_tiers");
});

it("skips an unusable gift offer instead of failing the quote (T015)", async () => {
  const db = client({ store_gwp_offers: { data: {
    id: "offer-1", reward_type: "product", threshold_cents: 1,
    currency: "MYR", gift_product_id: "gift-product", gift_variant_id: "gift-variant",
  }, error: null } });
  const originalFrom = db.from;
  let variantReads = 0;
  db.from = vi.fn((table: string) => {
    if (table === "product_variants" && ++variantReads === 2) {
      const result = { data: [{
        id: "gift-variant", stock: 10, reserved: 0,
        products: { id: "gift-product", currency: "MYR", product_kind: "physical",
          preorder: false, is_active: true, status: "published",
          customer_input_schema: { ...OBSIDIAN_INPUT_PRESET, revision: "33333333-3333-3333-3333-333333333333" } },
      }], error: null };
      const query: any = { then: (resolve: any) => Promise.resolve(result).then(resolve) };
      for (const method of ["select", "eq", "order"]) query[method] = () => query;
      return query;
    }
    return originalFrom(table);
  });
  // The gift variant is configured (never auto-added), so the gift is skipped:
  // the customer is still quoted the correct paid total, and admins are alerted.
  const quote = await resolveCommerceQuote(db, request, "user-1");
  expect(quote.lines).toHaveLength(1);
  expect(quote.lines.some((line) => line.gift_offer_id)).toBe(false);
  expect(notifyAdmins).toHaveBeenCalledTimes(1);
});

it("uses the shared blocking-order view for an existing first-purchase benefit without a second entitlement", async () => {
  membership.mockResolvedValue({ok:true,tier:"free"});
  const db=client({commerce_welcome_blocking_orders_v1:{count:0,error:null}});
  const quote=await resolveCommerceQuote(db,request,"user-1");
  expect(quote.membership_snapshot.welcome_eligible).toBe(true);
  expect(quote.order_discounts).toEqual([{rule_id:"welcome:first-purchase",source:"welcome",amount_cents:2133}]);
  expect(db.projections.some(p=>p.table==="commerce_welcome_blocking_orders_v1")).toBe(true);
  expect(db.from).not.toHaveBeenCalledWith("orders");
});
it("refuses to price when the new eligibility view cannot be verified",async()=>{
  const db=client({commerce_welcome_blocking_orders_v1:{count:null,error:null}});
  await expect(resolveCommerceQuote(db,request,"user-1")).rejects.toThrow("QUOTE_ELIGIBILITY_UNAVAILABLE");
});

it("uses an owned free reward from the authoritative RPC, not the old welcome fallback",async()=>{
 const db=client({commerce_welcome_blocking_orders_v1:{count:0,error:null},store_volume_tiers:{data:[],error:null}});
 const grant_id="00000000-0000-4000-8000-000000000001";
 const policy_revision="00000000-0000-4000-8000-000000000002";
 const code="IFR-00000000000040008000000000000001";
 db.rpc.mockResolvedValue({data:{status:"available",grant_id,policy_revision,effective_policy_revision:policy_revision,code,source_claim_id:grant_id,source_product_id:grant_id,currency:"MYR",percent:10,amount_cents:2370,expires_at:"2026-12-25T00:00:00+00:00"},error:null});
 const quote=await resolveCommerceQuote(db,{...request,reward_code:code},"user-1");
 expect(quote.free_reward).toEqual({grant_id,policy_revision,effective_policy_revision:policy_revision,code,percent:10});
 expect(quote.order_discounts).toEqual([{rule_id:"welcome:free-claim:"+grant_id,source:"welcome",amount_cents:2370}]);
 expect(db.rpc).toHaveBeenCalledWith("commerce_free_reward_quote_v1",expect.objectContaining({p_user:"user-1",p_currency:"MYR"}));
 await expect(resolveCommerceQuote(db,{...request,reward_code:"IFR-11111111111111111111111111111111"},"user-1")).rejects.toThrow("QUOTE_FREE_REWARD_INELIGIBLE");
 await expect(resolveCommerceQuote(db,{...request,reward_code:"ifR-not-a-real-code"},"user-1")).rejects.toThrow("QUOTE_FREE_REWARD_INELIGIBLE");
 expect((await resolveCommerceQuote(db,{...request,reward_code:code.toLowerCase()},"user-1")).free_reward?.code).toBe(code);
});
it("fails closed on unavailable reward verification",async()=>{
 const db=client();db.rpc.mockResolvedValue({data:null,error:{message:"unavailable"}});
 await expect(resolveCommerceQuote(db,request,"user-1")).rejects.toThrow("QUOTE_FREE_REWARD_UNAVAILABLE");
});

it("R110 loads independent offer rules together rather than waiting for the volume rule response",async()=>{
 const db=client();
 const original=db.from.getMockImplementation()!;
 let release!:()=>void;
 const waiting=new Promise<void>(resolve=>{release=resolve;});
 db.from.mockImplementation((table:string)=>{
   const q=original(table);
   if(table==="store_volume_tiers"){
     const then=q.then;
     q.then=(yes:any,no:any)=>waiting.then(()=>then(yes,no));
   }
   return q;
 });
 const pending=resolveCommerceQuote(db,request,"user-1");
 try{
   await vi.waitFor(()=>expect(db.from).toHaveBeenCalledWith("product_bundles"),{timeout:500});
   expect(db.from).toHaveBeenCalledWith("store_gwp_offers");
 }finally{release();await pending;}
 const result=await pending;
 expect(result.grand_total_cents).toBe(21263);
});
