/**
 * Spec 015 T012 — product authority + capability-aware publish readiness.
 *
 * Two layers:
 *  1. `evaluatePublishReadiness` — a pure function; every kind ready → ok,
 *     every named negative control returns its stable reason code.
 *  2. `src/lib/store/product-authority.server.ts` — the single write path.
 *     The service client is mocked (no network); we assert the staff gate runs
 *     BEFORE any write, publish/unpublish move the three visibility flags in
 *     exactly one UPDATE, and a not-ready product is refused.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  evaluatePublishReadiness,
  type ProductCatalogTruth,
} from "@/lib/store-product-truth";

/* ── Mocked service client ─────────────────────────────────────────────── */

const state = vi.hoisted(() => ({
  writes: [] as Array<{ table: string; op: string; arg: unknown }>,
  results: {} as Record<string, { data?: unknown; error?: unknown; count?: number | null }>,
}));

vi.mock("@/integrations/supabase/client.server", () => {
  const chain = (result: unknown): any => {
    const p: any = Promise.resolve(result);
    for (const method of ["select", "eq", "in", "order", "limit"]) {
      p[method] = () => chain(result);
    }
    p.maybeSingle = () => Promise.resolve(result);
    p.single = () => Promise.resolve(result);
    return p;
  };
  const from = (table: string) => ({
    select: () => chain(state.results[`${table}:select`] ?? { data: [], error: null }),
    insert: (arg: unknown) => {
      state.writes.push({ table, op: "insert", arg });
      return chain(state.results[`${table}:insert`] ?? { data: null, error: null });
    },
    update: (arg: unknown) => {
      state.writes.push({ table, op: "update", arg });
      return chain(state.results[`${table}:update`] ?? { data: null, error: null });
    },
    upsert: (arg: unknown) => {
      state.writes.push({ table, op: "upsert", arg });
      return chain(state.results[`${table}:upsert`] ?? { data: null, error: null });
    },
    delete: (arg: unknown) => {
      state.writes.push({ table, op: "delete", arg });
      return chain({ data: null, error: null });
    },
  });
  const rpc = (fn: string, args: unknown) => {
    state.writes.push({ table: `rpc:${fn}`, op: "rpc", arg: args });
    return Promise.resolve(state.results[`rpc:${fn}`] ?? { data: { ok: true }, error: null });
  };
  return { supabaseAdmin: { from, rpc } };
});

function productWrites() {
  return state.writes.filter((w) => w.table === "products" && w.op === "update");
}

function rpcWrites(fn: string) {
  return state.writes.filter((w) => w.table === `rpc:${fn}` && w.op === "rpc");
}

const ctx = { supabase: {} as never, userId: "staff-uid" };

beforeEach(() => {
  state.writes.length = 0;
  for (const key of Object.keys(state.results)) delete state.results[key];
  state.results["user_roles:select"] = { data: [{ role: "admin" }], error: null };
  state.results["store_audit_log:insert"] = { data: null, error: null };
});

/* ── Readiness ─────────────────────────────────────────────────────────── */

const image = { url: "https://cdn.example.com/a.jpg", alt: "Product front" };

describe("evaluatePublishReadiness — each kind ready", () => {
  it("physical: priced + stocked variant, image with alt", () => {
    const r = evaluatePublishReadiness({
      title: "Obsidian Jersey",
      slug: "obsidian-jersey",
      description: "A heavyweight training layer for disciplined warm-ups.",
      price_cents: 25980,
      product_kind: "physical",
      product_images: [image],
      product_variants: [{ size: "M", color: "Black", stock: 5, price_cents: 25980 }],
    });
    expect(r).toEqual({ ok: true, reasons: [] });
  });

  it("digital_download: current asset attached", () => {
    const r = evaluatePublishReadiness({
      title: "Training Guide",
      slug: "training-guide",
      description: "A 40-page guide to disciplined conditioning.",
      price_cents: 1500,
      product_kind: "digital_download",
      product_images: [image],
      product_digital_assets: [{ storage_path: "guide.pdf", is_current: true }],
    });
    expect(r.ok).toBe(true);
  });

  it("external_link: valid https URL", () => {
    const r = evaluatePublishReadiness({
      title: "Partner Gear",
      slug: "partner-gear",
      description: "Shop the official partner collection today.",
      product_kind: "external_link",
      external_url: "https://partner.example.com/shop",
      product_images: [image],
    });
    expect(r.ok).toBe(true);
  });

  it("power_up: paid entitlement with a price", () => {
    const r = evaluatePublishReadiness({
      title: "XP Booster",
      slug: "xp-booster",
      description: "Double XP for your next seven sessions.",
      price_cents: 900,
      product_kind: "power_up",
      product_images: [image],
    });
    expect(r.ok).toBe(true);
  });

  it("free physical: price 0 + billing free composes with physical", () => {
    const r = evaluatePublishReadiness({
      title: "Free Keychain",
      slug: "free-keychain",
      description: "A free club keychain, yours with any order.",
      price_cents: 0,
      billing_model: "free",
      product_kind: "physical",
      product_images: [image],
      product_variants: [{ size: "OS", stock: 20, price_cents: 0 }],
    });
    expect(r).toEqual({ ok: true, reasons: [] });
  });
});

describe("evaluatePublishReadiness — negative controls", () => {
  const physical = (over: Partial<ProductCatalogTruth>): ProductCatalogTruth => ({
    title: "Obsidian Jersey",
    slug: "obsidian-jersey",
    description: "A heavyweight training layer for disciplined warm-ups.",
    price_cents: 25980,
    product_kind: "physical",
    product_images: [image],
    product_variants: [{ size: "M", stock: 5, price_cents: 25980 }],
    ...over,
  });

  it("physical with zero variants → no_variants", () => {
    const r = evaluatePublishReadiness(physical({ product_variants: [] }));
    expect(r.ok).toBe(false);
    expect(r.reasons).toContain("no_variants");
  });

  it("an image without alt text → missing_alt", () => {
    const r = evaluatePublishReadiness(
      physical({ product_images: [{ url: "https://cdn.example.com/a.jpg", alt: "" }] }),
    );
    expect(r.reasons).toContain("missing_alt");
  });

  it("paid digital with no asset → missing_asset", () => {
    const r = evaluatePublishReadiness({
      title: "Training Guide",
      slug: "training-guide",
      description: "A 40-page guide to disciplined conditioning.",
      price_cents: 1500,
      product_kind: "digital_download",
      product_images: [image],
      product_digital_assets: [],
    });
    expect(r.ok).toBe(false);
    expect(r.reasons).toContain("missing_asset");
  });

  it("free line with price > 0 → free_price_not_zero", () => {
    const r = evaluatePublishReadiness(
      physical({ billing_model: "free", price_cents: 1000 }),
    );
    expect(r.reasons).toContain("free_price_not_zero");
  });

  it("external link without https → not_https / bad_external_url", () => {
    const notHttps = evaluatePublishReadiness({
      title: "Partner Gear",
      slug: "partner-gear",
      description: "Shop the official partner collection today.",
      product_kind: "external_link",
      external_url: "http://partner.example.com/shop",
      product_images: [image],
    });
    expect(notHttps.reasons).toContain("not_https");

    const missing = evaluatePublishReadiness({
      title: "Partner Gear",
      slug: "partner-gear",
      description: "Shop the official partner collection today.",
      product_kind: "external_link",
      product_images: [image],
    });
    expect(missing.reasons).toContain("bad_external_url");
  });
});

/* ── Authority module ──────────────────────────────────────────────────── */

describe("product authority — staff gate and visibility flags", () => {
  it("non-staff is refused with 403 before any write", async () => {
    state.results["user_roles:select"] = { data: [{ role: "user" }], error: null };
    const { publishProduct } = await import("@/lib/store/product-authority.server");

    await expect(publishProduct({ productId: "p1" }, ctx)).rejects.toMatchObject({
      status: 403,
    });
    expect(state.writes).toHaveLength(0);
  });

  it("publishProduct sets is_active/status/catalog_visible via the atomic RPC", async () => {
    state.results["products:select"] = {
      data: {
        id: "p1",
        title: "Obsidian Jersey",
        slug: "obsidian-jersey",
        description: "A heavyweight training layer for disciplined warm-ups.",
        price_cents: 25980,
        product_kind: "physical",
        product_images: [{ url: image.url, alt: image.alt }],
        product_variants: [{ size: "M", stock: 5, price_cents: 25980 }],
      },
      error: null,
    };
    const { publishProduct } = await import("@/lib/store/product-authority.server");

    await publishProduct({ productId: "p1" }, ctx);

    const calls = rpcWrites("publish_product_atomic");
    expect(calls).toHaveLength(1);
    expect(calls[0].arg).toEqual({ _product_id: "p1", _actor: "staff-uid" });
    // The visibility flags are no longer written by a direct products update.
    // Spec 019 T204 publish effects DO update products afterwards (SEO fill into
    // metadata/faq/pillars, metadata.launched_at), so assert on the flags, not
    // on the absence of any write.
    const VISIBILITY = ["is_active", "status", "catalog_visible"];
    const visibilityWrites = productWrites().filter((w) =>
      VISIBILITY.some((k) => Object.prototype.hasOwnProperty.call(((w as { arg?: unknown }).arg as object | null) ?? {}, k)),
    );
    expect(visibilityWrites).toHaveLength(0);
    // Negative control: the filter itself must see a direct visibility write.
    const probe = [{ table: "products", op: "update", arg: { is_active: true } }].filter((w) =>
      VISIBILITY.some((k) => Object.prototype.hasOwnProperty.call(w.arg, k)),
    );
    expect(probe).toHaveLength(1);
  });

  it("publishProduct refuses a not-ready product without writing", async () => {
    state.results["products:select"] = {
      data: {
        id: "p1",
        title: "Obsidian Jersey",
        slug: "obsidian-jersey",
        description: "A heavyweight training layer for disciplined warm-ups.",
        price_cents: 25980,
        product_kind: "physical",
        product_images: [{ url: image.url, alt: image.alt }],
        product_variants: [],
      },
      error: null,
    };
    const { publishProduct } = await import("@/lib/store/product-authority.server");

    await expect(publishProduct({ productId: "p1" }, ctx)).rejects.toMatchObject({
      code: "PUBLISH_NOT_READY",
      reasons: expect.arrayContaining(["no_variants"]),
    });
    expect(productWrites()).toHaveLength(0);
  });

  it("publishProduct and due-schedule reject ready QA fixtures before any write", async () => {
    state.results["products:select"] = {
      data: {
        id: "qa-p1",
        title: "[QA] Ready Test Item",
        slug: "qa-free-dua-card",
        description: "Private checkout fixture",
        price_cents: 25980,
        product_kind: "physical",
        product_images: [{ url: image.url, alt: image.alt }],
        product_variants: [{ size: "M", stock: 5, price_cents: 25980 }],
      },
      error: null,
    };
    const { publishProduct, assertDuePublishReady } = await import("@/lib/store/product-authority.server");
    await expect(publishProduct({ productId: "qa-p1" }, ctx)).rejects.toMatchObject({
      code: "PUBLISH_NOT_READY",
      reasons: ["qa_fixture_private"],
    });
    await expect(assertDuePublishReady("qa-p1", ctx)).rejects.toMatchObject({
      code: "PUBLISH_NOT_READY",
      reasons: ["qa_fixture_private"],
    });
    expect(state.writes).toHaveLength(0);
  });

  it("unpublishProduct clears all three flags via the atomic RPC", async () => {
    state.results["products:select"] = {
      data: { id: "p1", is_active: true, status: "published", catalog_visible: true },
      error: null,
    };
    const { unpublishProduct } = await import("@/lib/store/product-authority.server");

    await unpublishProduct({ productId: "p1" }, ctx);

    const calls = rpcWrites("unpublish_product_atomic");
    expect(calls).toHaveLength(1);
    expect(calls[0].arg).toEqual({ _product_id: "p1", _actor: "staff-uid" });
    expect(productWrites()).toHaveLength(0);
  });

  it("every mutation writes a store_audit_log row", async () => {
    state.results["products:select"] = {
      data: {
        id: "p1",
        title: "Obsidian Jersey",
        slug: "obsidian-jersey",
        description: "A heavyweight training layer for disciplined warm-ups.",
        price_cents: 25980,
        product_kind: "physical",
        product_images: [{ url: image.url, alt: image.alt }],
        product_variants: [{ size: "M", stock: 5, price_cents: 25980 }],
      },
      error: null,
    };
    state.results["products:update"] = { data: { id: "p1" }, error: null };
    const { publishProduct } = await import("@/lib/store/product-authority.server");

    await publishProduct({ productId: "p1" }, ctx);

    expect(
      state.writes.some((w) => w.table === "store_audit_log" && w.op === "insert"),
    ).toBe(true);
  });
});

/* -- Spec 015 T044 / FR-B05 � media standard in the readiness gate --------- */

function readyBase(): ProductCatalogTruth {
  return {
    title: "Obsidian Energy Bar",
    slug: "obsidian-energy",
    description: "A slow-release training fuel made for disciplined sessions.",
    price_cents: 1290,
    product_kind: "physical",
    product_images: [{ url: "https://cdn.example.com/hero.webp", alt: "Obsidian bar front" }],
    product_variants: [{ size: "60g", stock: 10, price_cents: 1290 }],
  };
}

describe("T044 media standard � bad_image_format", () => {
  it("accepts deliverable formats (webp/avif/jpg/png)", () => {
    for (const url of [
      "https://cdn.example.com/hero.webp",
      "https://cdn.example.com/hero.avif",
      "https://cdn.example.com/hero.JPG?x=1",
      "https://cdn.example.com/a/b.png#frag",
    ]) {
      const r = evaluatePublishReadiness({ ...readyBase(), product_images: [{ url, alt: "Hero" }] });
      expect(r.reasons, url).not.toContain("bad_image_format");
    }
    expect(evaluatePublishReadiness(readyBase()).ok).toBe(true);
  });

  it("refuses non-photo formats with bad_image_format", () => {
    for (const url of [
      "https://cdn.example.com/logo.svg",
      "https://cdn.example.com/scan.bmp",
      "https://cdn.example.com/photo.tiff",
    ]) {
      const r = evaluatePublishReadiness({ ...readyBase(), product_images: [{ url, alt: "Hero" }] });
      expect(r.reasons, url).toContain("bad_image_format");
      expect(r.ok).toBe(false);
    }
  });

  it("does not judge extensionless CDN/transform URLs", () => {
    const r = evaluatePublishReadiness({
      ...readyBase(),
      product_images: [{ url: "https://cdn.example.com/render/image/authenticated/x", alt: "Hero" }],
    });
    expect(r.reasons).not.toContain("bad_image_format");
  });

  it("keeps missing_alt alongside the new code (both reported, not masked)", () => {
    const r = evaluatePublishReadiness({
      ...readyBase(),
      product_images: [{ url: "https://cdn.example.com/logo.svg", alt: "" }],
    });
    expect(r.reasons).toContain("missing_alt");
    expect(r.reasons).toContain("bad_image_format");
  });

  it("pins the standard surfacing in MCP + admin panel + doc", () => {
    const mcp = readFileSync(resolve(process.cwd(), "src/lib/mcp/tools/attach-product-media-with-confirmation.ts"), "utf8");
    expect(mcp).toContain("docs/store/product-media-standard.md");
    const dialog = readFileSync(resolve(process.cwd(), "src/routes/admin.store.products/-product-dialog.tsx"), "utf8");
    expect(dialog).toContain("docs/store/product-media-standard.md");
    const doc = readFileSync(resolve(process.cwd(), "docs/store/product-media-standard.md"), "utf8");
    expect(doc).toContain("1600");
    expect(doc).toContain("1200");
    expect(doc).toContain("1.5");
    expect(doc).toContain("bad_image_format");
  });
});