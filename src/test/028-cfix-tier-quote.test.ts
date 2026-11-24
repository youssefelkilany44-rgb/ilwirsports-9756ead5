import { describe, expect, it, vi } from "vitest";
import { resolveCommerceQuote } from "@/lib/commerce-quote.server";
vi.mock("@/lib/notify-admins.server", () => ({ notifyAdmins: vi.fn().mockResolvedValue(undefined) }));

type Tier = "free" | "plus" | "pro" | "elite";
type Product = Record<string, unknown>;

const product = (metadata: unknown): Product => ({
  id: "p1", slug: "tier-item", price_cents: 10000, currency: "MYR",
  product_kind: "physical", preorder: false, is_active: true,
  status: "published", catalog_visible: true, metadata,
});

// Enforce the actual nested projection so a missing metadata SELECT is a real failure.
function dbFor(options: {
  metadata?: unknown;
  tier?: Tier | null;
  membershipError?: boolean;
  variantError?: boolean;
  giftMetadata?: unknown;
  withGift?: boolean;
}) {
  const projections: string[] = [];
  const rows = [
    { id: "v1", product_id: "p1", price_cents: 10000, stock: 10, reserved: 0,
      products: product(options.metadata) },
    { id: "vg", product_id: "pg", price_cents: 1000, stock: 10, reserved: 0,
      products: { ...product(options.giftMetadata), id: "pg", slug: "gift" } },
  ];
  const values: Record<string, unknown> = {
    commerce_welcome_blocking_orders_v1: { count: 1, error: null },
    commerce_welcome_claims: { data: null, error: null },
    store_volume_tiers: { data: [], error: null },
    product_bundles: { data: [], error: null },
    store_gwp_offers: { data: options.withGift ? {
      id: "gift-offer", reward_type: "product", threshold_cents: 1, currency: "MYR",
      gift_product_id: "pg", gift_variant_id: "vg", gift_variant_rotation: null,
    } : null, error: null },
    shipping_rates: { data: { region: "MY", rate_cents: 0, free_above_cents: 0, currency: "MYR" }, error: null },
  };
  const from = vi.fn((table: string) => {
    let fields = "";
    const filters: Array<[string, unknown]> = [];
    const q: Record<string, any> = {};
    q.select = (selected: string) => { fields = selected; projections.push(`${table}:${selected}`); return q; };
    q.eq = (key: string, value: unknown) => { filters.push([key, value]); return q; };
    q.in = (key: string, value: unknown) => { filters.push([key, value]); return q; };
    q.order = () => q;
    q.limit = () => q;
    const result = () => {
      if (table !== "product_variants") return values[table];
      if (options.variantError) return { data: null, error: { message: "read failed" } };
      const fieldsMatch = fields.match(/products:product_id\(([^)]*)\)/);
      const selected = fieldsMatch?.[1].split(",").map((s) => s.trim()) ?? [];
      const matching = rows.filter((row) => filters.every(([key, value]) =>
        key === "id" ? (value as string[]).includes(row.id) :
        key === "product_id" ? row.product_id === value : true));
      return { data: matching.map((row) => ({ ...row,
        products: Object.fromEntries(Object.entries(row.products).filter(([key]) => selected.includes(key))),
      })), error: null };
    };
    q.maybeSingle = async () => result();
    q.then = (yes: (value: unknown) => unknown, no: (reason: unknown) => unknown) =>
      Promise.resolve(result()).then(yes, no);
    return q;
  });
  const rpc = vi.fn(async (name: string) => {
    if(name==="commerce_free_reward_quote_v1") return {data:{status:"none",amount_cents:0},error:null};
    if (name !== "get_active_membership_tier") throw new Error(`Unexpected RPC ${name}`);
    return options.membershipError
      ? { data: null, error: { message: "membership unavailable" } }
      : { data: options.tier ?? null, error: null };
  });
  return { from, rpc, projections };
}

const request = { items: [{ variant_id: "v1", quantity: 1 }] };
const quote = (db: ReturnType<typeof dbFor>, signedIn: boolean) =>
  resolveCommerceQuote(db, request, signedIn ? "account-1" : null);

describe("028 member-exclusive quote authority", () => {
  it.each([null, undefined, {}, { tier_restriction: "none" }])(
    "keeps an unrestricted legacy product accessible to a guest: %j", async (metadata) => {
      const db = dbFor({ metadata });
      await expect(quote(db, false)).resolves.toMatchObject({ grand_total_cents: 10000 });
      expect(db.projections[0]).toMatch(/products:product_id\([^)]*\bmetadata\b/);
    },
  );

  it.each([
    ["plus_only", null, false], ["plus_only", "free", true],
    ["pro_only", "plus", true], ["elite_only", "pro", true],
  ] as const)("denies %s to insufficient tier %s", async (restriction, tier, signedIn) => {
    await expect(quote(dbFor({ metadata: { tier_restriction: restriction }, tier }), signedIn))
      .rejects.toThrow("QUOTE_MEMBERSHIP_REQUIRED");
  });

  it.each([
    ["plus_only", "plus"], ["plus_only", "elite"], ["pro_only", "pro"],
    ["pro_only", "elite"], ["elite_only", "elite"],
  ] as const)("allows %s for eligible %s without changing pricing", async (restriction, tier) => {
    const restricted = await quote(dbFor({ metadata: { tier_restriction: restriction }, tier }), true);
    const unrestricted = await quote(dbFor({ metadata: {}, tier }), true);
    expect(restricted.grand_total_cents).toBe(unrestricted.grand_total_cents);
    expect(restricted.lines).toEqual(unrestricted.lines);
  });

  it.each(["other", null, 1, {}, ["plus_only"]])(
    "fails closed for malformed explicit restriction %j", async (restriction) => {
      await expect(quote(dbFor({ metadata: { tier_restriction: restriction }, tier: "elite" }), true))
        .rejects.toThrow("QUOTE_PRODUCT_RESTRICTION_UNAVAILABLE");
    },
  );

  it.each(["invalid metadata", 1, []])("fails closed on malformed metadata container %j", async (metadata) => {
    await expect(quote(dbFor({ metadata, tier: "elite" }), true))
      .rejects.toThrow("QUOTE_PRODUCT_RESTRICTION_UNAVAILABLE");
  });

  it("fails closed on required catalog and membership reads", async () => {
    await expect(quote(dbFor({ variantError: true }), false)).rejects.toThrow("QUOTE_READ_FAILED");
    await expect(quote(dbFor({ metadata: { tier_restriction: "plus_only" }, membershipError: true }), true))
      .rejects.toThrow("QUOTE_MEMBERSHIP_UNAVAILABLE");
  });

  it("does not add an ineligible or malformed member-exclusive gift to a guest order", async () => {
    for (const giftMetadata of [{ tier_restriction: "plus_only" }, { tier_restriction: "unknown" }]) {
      const db = dbFor({ metadata: {}, giftMetadata, withGift: true });
      const result = await quote(db, false);
      expect(result.lines.map((line) => line.product_id)).toEqual(["p1"]);
      expect(db.projections.some((p) => /products:product_id\([^)]*\bmetadata\b/.test(p) && p.includes("id, stock"))).toBe(true);
    }
  });

  it("retains an eligible member-exclusive gift", async () => {
    const result = await quote(dbFor({ metadata: {}, giftMetadata: { tier_restriction: "pro_only" }, withGift: true, tier: "elite" }), true);
    expect(result.lines.map((line) => line.product_id)).toEqual(["p1", "pg"]);
  });
});
