/**
 * Spec 019 T107 — product contract, single publish authority, scheduled
 * publish via the authority, free power-up claim.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import {
  CONTRACT_KINDS,
  SUBSCRIPTION_REFUSAL,
  contractToProductFields,
  parseProductCreateInput,
} from "@/lib/store/product-contract";

/* ── T102: mock the create-tool collaborators so the handler is exercised ── */

const harness = vi.hoisted(() => ({ draftCalls: [] as Array<Record<string, unknown>> }));

vi.mock("@/lib/mcp/tools/_staff", () => ({
  requireStaff: async () => ({ ok: true, userId: "staff-1" }),
  guardStaffError: () => ({ isError: true }),
  STORE_ROLES: ["admin"],
}));
vi.mock("@/lib/mcp/tools/_admin", () => {
  const chain: any = {};
  chain.from = () => chain;
  for (const m of [
    "select", "insert", "update", "upsert", "delete", "eq", "neq", "in",
    "like", "ilike", "order", "limit", "gte", "lte", "single", "maybeSingle",
  ]) chain[m] = () => chain;
  chain.then = (resolve: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(resolve);
  return {
    errorResult: (message: string, code: string) => ({ isError: true, code, message }),
    jsonResult: (structuredContent: unknown) => ({ structuredContent }),
    supabaseServiceRole: () => chain,
  };
});
vi.mock("@/lib/mcp/tools/_admin-audit", () => ({ logAdminMutation: async () => {} }));
vi.mock("@/lib/store/product-authority.server", () => ({
  createProductDraft: vi.fn(async (fields: Record<string, unknown>) => {
    harness.draftCalls.push(fields);
    return { id: "prod-1", slug: fields.slug ?? "x", ...fields };
  }),
  setVariants: vi.fn(async () => ({})),
}));

const KIND_EXTRAS: Record<(typeof CONTRACT_KINDS)[number], Record<string, unknown>> = {
  physical: {},
  digital_download: {},
  external_link: { external_url: "https://partner.example.com/item" },
  power_up: { power_up: { multiplier: 2, duration_hours: 24 } },
};

function fieldsOf(result: ReturnType<typeof parseProductCreateInput>): string[] {
  return result.ok ? [] : result.errors.map((e) => e.field);
}

describe("T101 product contract — every kind × billing pair", () => {
  for (const kind of CONTRACT_KINDS) {
    it(`${kind} × free parses with price 0`, () => {
      const result = parseProductCreateInput({ title: "Item", product_kind: kind, billing_model: "free", ...KIND_EXTRAS[kind] });
      expect(result.ok).toBe(true);
      if (result.ok) expect(result.value.price_cents).toBe(0);
    });

    it(`${kind} × one_time parses with an explicit price`, () => {
      const result = parseProductCreateInput({ title: "Item", product_kind: kind, billing_model: "one_time", price_cents: 4900, ...KIND_EXTRAS[kind] });
      expect(result.ok).toBe(true);
    });

    it(`${kind} × one_time without a price is refused on price_cents`, () => {
      const result = parseProductCreateInput({ title: "Item", product_kind: kind, billing_model: "one_time", ...KIND_EXTRAS[kind] });
      expect(fieldsOf(result)).toContain("price_cents");
    });

    it(`${kind} × subscription is refused with the memberships message`, () => {
      const result = parseProductCreateInput({ title: "Item", product_kind: kind, billing_model: "subscription", price_cents: 1000, ...KIND_EXTRAS[kind] });
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.errors).toContainEqual({ field: "billing_model", message: SUBSCRIPTION_REFUSAL });
      }
    });
  }

  it("uses the exact subscription refusal text from tasks.md", () => {
    expect(SUBSCRIPTION_REFUSAL).toBe("Subscriptions are not products — manage memberships in /admin/memberships.");
  });

  it("free refuses a non-zero price and any compare-at price", () => {
    const result = parseProductCreateInput({ title: "Free", billing_model: "free", price_cents: 100, compare_at_price_cents: 500 });
    expect(fieldsOf(result)).toEqual(expect.arrayContaining(["price_cents", "compare_at_price_cents"]));
  });

  it("defaults kind to physical and billing to one_time", () => {
    const result = parseProductCreateInput({ title: "Tee", price_cents: 5000 });
    expect(result.ok && result.value.product_kind).toBe("physical");
    expect(result.ok && result.value.billing_model).toBe("one_time");
  });

  it("external_link requires an https external_url", () => {
    expect(fieldsOf(parseProductCreateInput({ title: "Link", product_kind: "external_link", price_cents: 100 }))).toContain("external_url");
    expect(
      fieldsOf(parseProductCreateInput({ title: "Link", product_kind: "external_link", price_cents: 100, external_url: "http://x.example.com" })),
    ).toContain("external_url");
    expect(
      fieldsOf(parseProductCreateInput({ title: "Link", product_kind: "external_link", price_cents: 100, external_url: "javascript:alert(1)" })),
    ).toContain("external_url");
  });

  it("power_up enforces multiplier 1.1–5 and duration_hours 1–720", () => {
    const base = { title: "Boost", product_kind: "power_up", price_cents: 500 };
    expect(fieldsOf(parseProductCreateInput(base))).toContain("power_up");
    expect(fieldsOf(parseProductCreateInput({ ...base, power_up: { multiplier: 1.05, duration_hours: 24 } }))).toContain("power_up.multiplier");
    expect(fieldsOf(parseProductCreateInput({ ...base, power_up: { multiplier: 5.5, duration_hours: 24 } }))).toContain("power_up.multiplier");
    expect(fieldsOf(parseProductCreateInput({ ...base, power_up: { multiplier: 2, duration_hours: 0 } }))).toContain("power_up.duration_hours");
    expect(fieldsOf(parseProductCreateInput({ ...base, power_up: { multiplier: 2, duration_hours: 721 } }))).toContain("power_up.duration_hours");
    expect(parseProductCreateInput({ ...base, power_up: { multiplier: 1.1, duration_hours: 1 } }).ok).toBe(true);
    expect(parseProductCreateInput({ ...base, power_up: { multiplier: 5, duration_hours: 720 } }).ok).toBe(true);
  });

  it("refuses an unknown kind on product_kind", () => {
    expect(fieldsOf(parseProductCreateInput({ title: "X", product_kind: "membership", price_cents: 1 }))).toContain("product_kind");
  });

  it("is not a loose passthrough: fields foreign to the kind are refused by name", () => {
    expect(fieldsOf(parseProductCreateInput({ title: "Tee", price_cents: 1, external_url: "https://a.example.com" }))).toContain("external_url");
    expect(fieldsOf(parseProductCreateInput({ title: "Tee", price_cents: 1, is_active: true }))).toContain("is_active");
    expect(fieldsOf(parseProductCreateInput({ title: "Tee", price_cents: 1, metadata: { anything: 1 } }))).toContain("metadata");
  });

  it("maps every contract field to a persisted column", () => {
    const link = parseProductCreateInput({ title: "Link", product_kind: "external_link", billing_model: "free", external_url: "https://a.example.com/x" });
    expect(link.ok && contractToProductFields(link.value)).toMatchObject({
      product_kind: "external_link",
      billing_model: "free",
      price_cents: 0,
      external_url: "https://a.example.com/x",
    });
    const boost = parseProductCreateInput({ title: "Boost", product_kind: "power_up", price_cents: 900, power_up: { multiplier: 2, duration_hours: 48 } });
    expect(boost.ok && contractToProductFields(boost.value)).toMatchObject({
      product_kind: "power_up",
      billing_model: "one_time",
      price_cents: 900,
      metadata: { power_up: { multiplier: 2, duration_hours: 48 } },
    });
  });
});

/* ── T102: both create tools parse with T101 and drop nothing ────────────── */

const KIND_EXTRAS_JSON: Record<string, Record<string, unknown>> = {
  physical: {},
  digital_download: {},
  external_link: { external_url: "https://partner.example.com/item" },
  power_up: { metadata: { power_up: { multiplier: 2, duration_hours: 24 } } },
};

async function draftTool() {
  return (await import("@/lib/mcp/tools/store-create-product-draft")).default as any;
}
async function fromJsonTool() {
  return (await import("@/lib/mcp/tools/store-create-product-from-json")).default as any;
}

describe("T102 create tools forward every contract field", () => {
  beforeEach(() => {
    harness.draftCalls.length = 0;
  });

  for (const kind of CONTRACT_KINDS) {
    for (const billing_model of ["free", "one_time"] as const) {
      const price_cents = billing_model === "free" ? 0 : 4900;
      const extras = KIND_EXTRAS_JSON[kind];

      it(`store_create_product_draft forwards ${kind} × ${billing_model}`, async () => {
        const tool = await draftTool();
        const res = await tool.handler(
          { title: "Item", slug: `item-${kind}`, product_kind: kind, billing_model, price_cents, ...extras },
          {},
        );
        expect(res.isError).toBeUndefined();
        const fields = harness.draftCalls.at(-1)!;
        expect(fields).toMatchObject({ product_kind: kind, billing_model, price_cents });
        if (kind === "external_link") expect(fields.external_url).toBe("https://partner.example.com/item");
        if (kind === "power_up") expect(fields.metadata).toEqual({ power_up: { multiplier: 2, duration_hours: 24 } });
      });

      it(`store_create_product_from_json forwards ${kind} × ${billing_model}`, async () => {
        const tool = await fromJsonTool();
        const res = await tool.handler(
          {
            product: { title: "Item", price_cents, currency: "MYR", kind, billing_model, images: [], variants: [], ...extras },
            dry_run: false,
          },
          {},
        );
        expect(res.isError).toBeUndefined();
        const fields = harness.draftCalls.at(-1)!;
        expect(fields).toMatchObject({ product_kind: kind, billing_model, price_cents, currency: "MYR" });
        if (kind === "external_link") expect(fields.external_url).toBe("https://partner.example.com/item");
        if (kind === "power_up") expect(fields.metadata).toEqual({ power_up: { multiplier: 2, duration_hours: 24 } });
      });
    }
  }

  it("from_json refuses an external_link with no external_url and writes nothing", async () => {
    const tool = await fromJsonTool();
    const res = await tool.handler(
      { product: { title: "Link", price_cents: 100, currency: "MYR", kind: "external_link", images: [], variants: [] }, dry_run: false },
      {},
    );
    expect(res.isError).toBe(true);
    expect(res.code).toBe("invalid_product");
    expect(harness.draftCalls).toHaveLength(0);
  });

  it("both tool descriptions list the per-kind required fields", async () => {
    for (const tool of [await draftTool(), await fromJsonTool()]) {
      expect(tool.description).toContain("external_link:");
      expect(tool.description).toContain("power_up.multiplier");
      expect(tool.description).toContain("Subscriptions are refused");
    }
  });
});
