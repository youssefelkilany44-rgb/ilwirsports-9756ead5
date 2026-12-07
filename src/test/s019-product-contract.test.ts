/**
 * Spec 019 T107 — product contract, single publish authority, scheduled
 * publish via the authority, free power-up claim.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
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
  bundle: {},
  preorder: {},
  service_event: {},
  gift_card: {},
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
  bundle: {},
  preorder: {},
  service_event: {},
  gift_card: {},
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

/* ── T105: free-claim power-up activation + guest refusal ────────────────── */

describe("T105 free claim activates boosts and refuses a guest power_up", () => {
  const oldSrc = readFileSync("supabase/migrations/20261003102000_free_claim_rail.sql", "utf8");
  const newSrc = readFileSync("supabase/migrations/20261009200100_s019_power_up_free_claim.sql", "utf8");

  const rawBody = (src: string) => {
    const start = src.indexOf("AS $$");
    return src.slice(start + 5, src.indexOf("$$;", start));
  };
  const bodyLines = (src: string) =>
    rawBody(src)
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l.length > 0 && !l.startsWith("--"));

  it("differs from the 20261003102000 body only by the two additions", () => {
    const before = bodyLines(oldSrc);
    const after = bodyLines(newSrc);
    const guard = after.findIndex((l) => l.startsWith("IF _uid IS NULL AND _product.product_kind = 'power_up'"));
    expect(guard).toBeGreaterThanOrEqual(0);
    after.splice(guard, 3); // IF … RAISE … END IF;
    const boost = after.indexOf("PERFORM public.activate_xp_boosts_for_order(_order_id);");
    expect(boost).toBeGreaterThanOrEqual(0);
    after.splice(boost, 1);
    expect(after).toEqual(before);
  });

  it("activates boosts after the order_items insert, guards before the orders insert", () => {
    const body = rawBody(newSrc);
    expect(body.indexOf("INSERT INTO public.order_items")).toBeLessThan(
      body.indexOf("PERFORM public.activate_xp_boosts_for_order(_order_id);"),
    );
    expect(body.indexOf("RAISE EXCEPTION 'POWER_UP_REQUIRES_ACCOUNT'")).toBeLessThan(
      body.indexOf("INSERT INTO public.orders"),
    );
  });

  it("keeps the same signature, security mode, search_path and grants", () => {
    expect(newSrc).toContain("CREATE OR REPLACE FUNCTION public.claim_free_product(");
    expect(newSrc).toContain("_idempotency_key text");
    expect(newSrc).toContain("SECURITY DEFINER");
    expect(newSrc).toContain("SET search_path = pg_catalog, public");
    expect(newSrc).toContain("TO authenticated, service_role;");
    expect(newSrc).toContain("FROM PUBLIC, anon;");
    expect(newSrc).toContain("SET LOCAL lock_timeout = '8s';");
  });
});

/* ── T107: the legacy publish bypass is gone ─────────────────────────────── */

describe("T107 the legacy publish-with-confirmation tool is not registered", () => {
  const index = readFileSync("src/lib/mcp/index.ts", "utf8");
  const files = readdirSync("src/lib/mcp/tools");

  it("the legacy module is deleted and never imported", () => {
    expect(files).not.toContain("publish-product-with-confirmation.ts");
    expect(index).not.toContain("./tools/publish-product-with-confirmation");
  });

  it("the kept store publish path is still registered", () => {
    expect(files).toContain("store-publish-product-with-confirmation.ts");
    expect(index).toContain("./tools/store-publish-product-with-confirmation");
    expect(index).toContain("storePublishProductWithConfirmationTool");
  });
});

/* ── Store future-proof Phase 1 PR A: full-page create contract fields ────── */

describe("full-page create contract: faq, pillars, quantity_breaks, i18n", () => {
  it("accepts and persists faq + pillars to their columns", () => {
    const parsed = parseProductCreateInput({
      title: "Futsal Grip Socks",
      price_cents: 2500,
      faq: [{ q: "Sizes?", a: "39-45 EU." }],
      pillars: { iman: "Play with intention." },
    });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const fields = contractToProductFields(parsed.value);
    expect(fields.faq).toEqual([{ q: "Sizes?", a: "39-45 EU." }]);
    expect(fields.pillars).toEqual({ iman: "Play with intention." });
  });

  it("quantity_breaks rides metadata with unique qty enforced", () => {
    const ok = parseProductCreateInput({
      title: "Jersey",
      price_cents: 8900,
      quantity_breaks: { tiers: [{ sku: "JER-M", qty: 1 }, { sku: "JER-M-2", qty: 2, badge: "Pair" }] },
    });
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect((contractToProductFields(ok.value).metadata as any).quantity_breaks.tiers).toHaveLength(2);
    }
    const dup = parseProductCreateInput({
      title: "Jersey",
      price_cents: 8900,
      quantity_breaks: { tiers: [{ sku: "A", qty: 2 }, { sku: "B", qty: 2 }] },
    });
    expect(dup.ok).toBe(false);
    if (!dup.ok) expect(formatErrors(dup.errors)).toMatch(/unique/);
    const single = parseProductCreateInput({
      title: "Jersey",
      price_cents: 8900,
      quantity_breaks: { tiers: [{ sku: "A", qty: 1 }] },
    });
    expect(single.ok).toBe(false);
  });

  it("i18n maps accept the 8 UI locales and refuse unknown ones", () => {
    const ok = parseProductCreateInput({
      title: "Jersey",
      price_cents: 8900,
      description_i18n: { en: "Breathable jersey.", ms: "Jersi bernafas." },
      faq_i18n: { ar: [{ q: "المقاسات؟", a: "٣٩-٤٥" }] },
      pillars_i18n: { ur: { iman: "نیت کے ساتھ کھیلیں۔" } },
    });
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      const metadata = contractToProductFields(ok.value).metadata as any;
      expect(metadata.description_i18n.ms).toBe("Jersi bernafas.");
      expect(metadata.faq_i18n.ar[0].q).toBe("المقاسات؟");
    }
    const bad = parseProductCreateInput({
      title: "Jersey",
      price_cents: 8900,
      description_i18n: { xx: "nope" },
    });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(formatErrors(bad.errors)).toMatch(/description_i18n\.xx/);
  });

  it("power_up metadata still merges with the new metadata extras", () => {
    const parsed = parseProductCreateInput({
      title: "XP Boost",
      product_kind: "power_up",
      price_cents: 0,
      billing_model: "free",
      power_up: { multiplier: 2, duration_hours: 24 },
      quantity_breaks: { tiers: [{ sku: "A", qty: 1 }, { sku: "B", qty: 3 }] },
    });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const metadata = contractToProductFields(parsed.value).metadata as any;
    expect(metadata.power_up).toEqual({ multiplier: 2, duration_hours: 24 });
    expect(metadata.quantity_breaks.tiers).toHaveLength(2);
  });

  it("no full-page fields means no metadata key at all", () => {
    const parsed = parseProductCreateInput({ title: "Plain Tee", price_cents: 5000 });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(contractToProductFields(parsed.value)).not.toHaveProperty("metadata");
  });
});

function formatErrors(errors: Array<{ field: string; message: string }>): string {
  return errors.map((e) => `${e.field}: ${e.message}`).join("; ");
}
