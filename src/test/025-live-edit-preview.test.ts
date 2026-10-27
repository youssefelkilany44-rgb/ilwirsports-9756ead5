/**
 * Spec 025 S015 (audit row 3a) — a live product's words are catalog truth.
 *
 * Only price changes needed a preview. Title, description and SEO edits applied
 * on a plain call, so an assistant could rewrite a live product's copy — and the
 * search result and share card that depend on it — with no confirmation step.
 *
 * Owner decision (OWNER_DECISIONS §E, 2026-10-27): require preview and
 * confirmation before changing the title, description, or SEO text of a live
 * product. Drafts keep the plain edit path: nothing customer-facing changes.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  db: null as any,
  before: null as any,
  update: vi.fn(),
  audit: vi.fn(),
}));

vi.mock("@/lib/mcp/tools/_staff", async () => {
  const actual =
    await vi.importActual<typeof import("@/lib/mcp/tools/_staff")>("@/lib/mcp/tools/_staff");
  return {
    ...actual,
    requireStaff: vi.fn(async () => ({ ok: true as const, userId: "staff-1", role: "admin" })),
  };
});

vi.mock("@/lib/mcp/tools/_admin", async () => {
  const actual =
    await vi.importActual<typeof import("@/lib/mcp/tools/_admin")>("@/lib/mcp/tools/_admin");
  return { ...actual, supabaseServiceRole: vi.fn(() => h.db) };
});

vi.mock("@/lib/store/product-authority.server", () => ({ updateProductDraft: h.update }));

vi.mock("@/lib/mcp/tools/_admin-audit", () => ({ logAdminMutation: h.audit }));

import updateLiveProduct from "@/lib/mcp/tools/store-update-live-product";

function mockDb(before: Record<string, unknown>) {
  const query: any = {
    select: vi.fn(() => query),
    eq: vi.fn(() => query),
    in: vi.fn(() => query),
    maybeSingle: vi.fn(async () => ({ data: before, error: null })),
    insert: vi.fn(() => {
      const mutation: any = {
        select: vi.fn(() => mutation),
        single: vi.fn(async () => ({ data: null, error: null })),
        then: (resolve: (v: unknown) => unknown) => Promise.resolve({ error: null }).then(resolve),
      };
      return mutation;
    }),
    update: vi.fn(() => query),
    then: (resolve: (v: unknown) => unknown) => Promise.resolve({ error: null }).then(resolve),
  };
  return { from: vi.fn(() => query) };
}

const liveProduct = {
  id: "00000000-0000-4000-8000-0000000000aa",
  slug: "match-jersey",
  title: "Match Jersey",
  description:
    "A breathable match-day jersey made for Malaysian heat, with a relaxed fit and reinforced seams.",
  price_cents: 12900,
  compare_at_price_cents: null,
  product_kind: "physical",
  is_active: true,
  status: "published",
  thumb_url: "https://cdn.example/thumb.webp",
  metadata: { seo_title: "Match Jersey" },
  product_images: [{ url: "https://cdn.example/1.webp", alt: "jersey" }],
  product_variants: [{ size: "M", color: "Black", stock: 4, price_cents: 12900 }],
};

const ctx = { isAuthenticated: () => true, getToken: () => "t", getUserId: () => "staff-1" } as any;

// The handler's ShapeOutput type marks every optional field as present, so the
// test passes the schema defaults explicitly rather than casting the call.
const run = (input: Record<string, unknown>) =>
  updateLiveProduct.handler(
    {
      dry_run: false,
      reason: undefined,
      confirm_token: undefined,
      trace_id: null,
      ...input,
    } as never,
    ctx,
  );

const structured = (r: unknown) => (r as any).structuredContent ?? {};
const code = (r: unknown) => (r as any).structuredContent?.error?.code;

beforeEach(() => {
  vi.clearAllMocks();
  process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-key";
  h.before = { ...liveProduct };
  h.db = mockDb(h.before);
  h.update.mockResolvedValue({ id: liveProduct.id, title: "New title", price_cents: 12900 });
  h.audit.mockResolvedValue(undefined);
});

afterEach(() => {
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
});

describe("live product text edits need a preview and a token", () => {
  it("returns a preview for a live title edit and writes nothing", async () => {
    const result = await run({ product_id: liveProduct.id, patch: { title: "New title" } });

    expect(h.update).not.toHaveBeenCalled();
    const body = structured(result).live_product_edit;
    expect(body.confirmation_required).toBe(true);
    expect(body.confirm_token).toBeTruthy();
    expect(body.would_change.title).toEqual({ from: "Match Jersey", to: "New title" });
    expect(body.next_action).toMatch(/confirm_token/i);
  });

  it("applies the same edit when the preview token is returned", async () => {
    const preview = await run({ product_id: liveProduct.id, patch: { title: "New title" } });
    const token = structured(preview).live_product_edit.confirm_token;

    const applied = await run({
      product_id: liveProduct.id,
      patch: { title: "New title" },
      confirm_token: token,
    });

    expect(h.update).toHaveBeenCalledTimes(1);
    expect(code(applied)).toBeUndefined();
    expect(structured(applied).live_product_edit.changed_fields).toContain("title");
  });

  it("refuses a token issued for different text", async () => {
    const preview = await run({ product_id: liveProduct.id, patch: { title: "New title" } });
    const token = structured(preview).live_product_edit.confirm_token;

    const result = await run({
      product_id: liveProduct.id,
      patch: { title: "Something else" },
      confirm_token: token,
    });

    expect(h.update).not.toHaveBeenCalled();
    expect(code(result)).toMatch(/^confirm_token_/);
  });

  it("needs a token for SEO text too", async () => {
    const result = await run({ product_id: liveProduct.id, patch: { seo_title: "Jersey 2026" } });

    expect(h.update).not.toHaveBeenCalled();
    expect(structured(result).live_product_edit.confirmation_required).toBe(true);
  });
});

describe("drafts and price-only behaviour are unchanged", () => {
  it("still applies a draft title edit without a token", async () => {
    h.before = { ...liveProduct, is_active: false, status: "draft" };
    h.db = mockDb(h.before);

    const result = await run({ product_id: liveProduct.id, patch: { title: "Draft title" } });

    expect(h.update).toHaveBeenCalledTimes(1);
    expect(code(result)).toBeUndefined();
  });

  it("still refuses a live price change with no reason", async () => {
    const result = await run({ product_id: liveProduct.id, patch: { price_cents: 9900 } });

    expect(h.update).not.toHaveBeenCalled();
    expect(code(result)).toBe("reason_required");
  });
});
