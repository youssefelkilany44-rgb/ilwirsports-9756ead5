import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Live 2026-10-20: `admin_diagnose_product` reported `feed_inclusion: warn —
 * Not present in feed output.` for ILWIR Obsidian Energy while the feed carried
 * its 30 variants. Feed `itemGroupId` is `<productUuid>:<packageCode>` for
 * packaged products, so an equality check with the bare product uuid never
 * matches. The same tool also called a pre-order product "Out of stock" although
 * the feed publishes it as `preorder`.
 */

const PRODUCT_ID = "fcab8016-5601-4470-92fe-851983087dfb";
const OTHER_ID = "11111111-1111-4111-8111-111111111111";

const mocks = vi.hoisted(() => ({
  product: null as Record<string, unknown> | null,
  loadFeedItems: vi.fn(),
}));

vi.mock("@/lib/mcp/tools/_staff", () => ({
  requireStaff: vi.fn(async () => ({ ok: true })),
  guardStaffError: vi.fn(),
  STORE_ROLES: ["admin"],
}));

vi.mock("@/lib/mcp/tools/_admin", () => ({
  supabaseServiceRole: () => ({
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: mocks.product, error: null }),
        }),
      }),
    }),
  }),
  requireAdmin: vi.fn(async () => ({ ok: true })),
  guardError: vi.fn(),
  errorResult: (text: string, code: string) => ({ error: { text, code } }),
  jsonResult: (payload: unknown) => ({ payload }),
}));

vi.mock("@/lib/store-feed.server", () => ({
  loadFeedItems: mocks.loadFeedItems,
}));

const product = {
  id: PRODUCT_ID,
  title: "ILWIR Obsidian Energy",
  slug: "ilwir-obsidian-energy",
  is_active: true,
  status: "published",
  price_cents: 7900,
  currency: "MYR",
  preorder: true,
  product_variants: [{ stock: 0 }],
  product_images: [{ id: "img-1" }],
  metadata: { seo_title: "t", seo_description: "d" },
  faq: [],
};

async function diagnose(productId: string) {
  const mod: any = await import("@/lib/mcp/tools/admin-diagnose-product");
  const result: any = await mod.default.handler({ product_id: productId }, {} as any);
  return result.payload.checks as Array<{ key: string; status: string; note?: string }>;
}

function check(checks: Array<{ key: string; status: string; note?: string }>, key: string) {
  return checks.find((c) => c.key === key);
}

describe("admin_diagnose_product reports feed and pre-order state truthfully", () => {
  beforeEach(() => {
    vi.resetModules();
    mocks.product = { ...product };
    mocks.loadFeedItems.mockResolvedValue({
      items: [
        { id: `${PRODUCT_ID}:v1`, itemGroupId: `${PRODUCT_ID}:signal-jersey` },
        { id: `${PRODUCT_ID}:v2`, itemGroupId: `${PRODUCT_ID}:signal-jersey` },
      ],
      skipped: [],
      error: false,
    });
  });

  it("passes feed_inclusion when the feed carries a packaged product's variants", async () => {
    const checks = await diagnose(PRODUCT_ID);

    expect(check(checks, "feed_inclusion")).toMatchObject({ status: "pass" });
    expect(check(checks, "feed_inclusion")?.note).toBeUndefined();
  });

  it("negative control: a product the feed does not carry still warns", async () => {
    mocks.product = { ...product, id: OTHER_ID };

    const checks = await diagnose(OTHER_ID);

    expect(check(checks, "feed_inclusion")).toMatchObject({ status: "warn" });
  });

  it("treats a pre-order product as available, not 'Out of stock'", async () => {
    const checks = await diagnose(PRODUCT_ID);

    expect(check(checks, "availability")).toMatchObject({ status: "pass" });
    expect(check(checks, "availability")?.note).toBeUndefined();
  });

  it("negative control: a non-pre-order product with zero stock still warns Out of stock", async () => {
    mocks.product = { ...product, preorder: false };

    const checks = await diagnose(PRODUCT_ID);

    expect(check(checks, "availability")).toMatchObject({ status: "warn", note: "Out of stock" });
  });
});
