// 021 converge T068 / FR-030 — the photo-row actions (add, remove, set_alt, reorder, make_primary) run on the same
// preview/confirm protocol as the media fields. Behaviour, not source text: the authority, storage and Supabase are
// mocked, and the tool handler is called directly.
//   - preview writes nothing and does not re-host an image;
//   - confirm goes through the authority (one database-owned transaction with one audit row);
//   - the tool itself never inserts, updates, deletes or audits a product image.
// Database-side proof (one row, replay, last-live guard, rollback) is in 021-t068-product-images-durable-audit.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ToolContext } from "@lovable.dev/mcp-js";
import storeManageProductMedia from "@/lib/mcp/tools/store-manage-product-media";

const h = vi.hoisted(() => ({
  previewProductImages: vi.fn(),
  confirmProductImages: vi.fn(),
  rehost: vi.fn(),
  writes: [] as Array<{ table: string; op: string }>,
  images: [] as Array<{ id: string; url: string; alt: string | null; position: number }>,
}));

vi.mock("@/lib/store/product-authority.server", () => ({
  previewProductImages: h.previewProductImages,
  confirmProductImages: h.confirmProductImages,
  confirmMutation: vi.fn(),
  previewMutation: vi.fn(),
  StaffAccessError: class StaffAccessError extends Error {},
}));

vi.mock("@/lib/brand-image-asset.server", () => ({
  brandImageAssetForStore: h.rehost,
}));

vi.mock("@/lib/mcp/tools/_staff", () => ({
  STORE_ROLES: ["admin", "super_admin", "store_manager"],
  requireStaff: vi.fn(async () => ({ ok: true, userId: "staff-1" })),
  guardStaffError: vi.fn(() => ({ isError: true })),
}));

vi.mock("@/lib/mcp/tools/_admin", () => {
  const record = (table: string, op: string) => h.writes.push({ table, op });
  const chain = (table: string) => {
    const c: any = {
      select: () => c,
      eq: () => c,
      order: () => c,
      maybeSingle: async () => ({ data: table === "products" ? PRODUCT : null, error: null }),
      insert: () => (record(table, "insert"), Promise.resolve({ error: null })),
      update: () => ({ eq: () => ({ eq: () => (record(table, "update"), Promise.resolve({ error: null })) }) }),
      delete: () => ({ eq: () => ({ eq: () => (record(table, "delete"), Promise.resolve({ error: null })) }) }),
      then: (resolve: (v: unknown) => unknown) =>
        Promise.resolve({ data: table === "product_images" ? h.images : null, error: null }).then(resolve),
    };
    return c;
  };
  return {
    errorResult: (message: string, code: string) => ({ isError: true, structuredContent: { error: { code, message } } }),
    jsonResult: (value: unknown) => ({ structuredContent: value }),
    supabaseForUser: () => ({}),
    supabaseServiceRole: () => ({ from: (table: string) => chain(table) }),
  };
});

const PRODUCT_ID = "00000000-0000-4000-8000-000000000010";
const IMG_A = "00000000-0000-4000-8000-0000000000a1";
const IMG_B = "00000000-0000-4000-8000-0000000000b2";
const PRODUCT = { id: PRODUCT_ID, title: "Jersey", slug: "jersey", is_active: true };
const HASH = "hash-from-authority-0001";
const ctx = { isAuthenticated: () => true, getToken: () => "t", getUserId: () => "staff-1" } as unknown as ToolContext;

type Result = { isError?: boolean; structuredContent?: Record<string, any> };
const run = (args: Record<string, unknown>) =>
  storeManageProductMedia.handler({ product_id: PRODUCT_ID, confirm: false, ...args } as never, ctx) as Promise<Result>;

beforeEach(() => {
  h.previewProductImages.mockReset();
  h.confirmProductImages.mockReset();
  h.rehost.mockReset();
  h.writes.length = 0;
  h.images = [
    { id: IMG_A, url: "https://ilwirsports.app/a.jpg", alt: "a", position: 0 },
    { id: IMG_B, url: "https://ilwirsports.app/b.jpg", alt: "b", position: 1 },
  ];
});

describe("021 T068 preview writes nothing and never re-hosts an image", () => {
  it("add previews with the requested URL only", async () => {
    h.previewProductImages.mockResolvedValue({ mode: "preview", diff: {}, diffHash: HASH });
    const r = await run({ action: "add", image_url: "https://example.com/new.jpg" });
    expect(h.previewProductImages).toHaveBeenCalledWith(
      { productId: PRODUCT_ID, action: "add", change: { image_url: "https://example.com/new.jpg", alt: null } },
      expect.anything(),
    );
    expect(h.rehost).not.toHaveBeenCalled();
    expect(h.writes).toEqual([]);
    expect(r.structuredContent?.diff_hash).toBe(HASH);
    expect(r.structuredContent?.confirmation_required).toBe(true);
  });

  it.each([
    ["remove", { image_id: IMG_A }, { image_id: IMG_A }],
    ["set_alt", { image_id: IMG_A, alt: "front" }, { image_id: IMG_A, alt: "front" }],
    ["reorder", { image_ids: [IMG_B, IMG_A] }, { order: [IMG_B, IMG_A] }],
    ["make_primary", { image_id: IMG_B }, { image_id: IMG_B }],
  ])("%s previews through the authority and writes no row", async (action, args, change) => {
    h.previewProductImages.mockResolvedValue({ mode: "preview", diff: {}, diffHash: HASH });
    await run({ action, ...args });
    expect(h.previewProductImages).toHaveBeenCalledWith({ productId: PRODUCT_ID, action, change }, expect.anything());
    expect(h.writes).toEqual([]);
  });
});

describe("021 T068 confirm goes through the authority, never the tool", () => {
  it("add confirms with a materialize step, so the re-host happens only after the hash is verified", async () => {
    h.confirmProductImages.mockResolvedValue({ mode: "applied", changed: true, audit_id: "a1" });
    h.rehost.mockResolvedValue({ plainUrl: "https://ilwirsports.app/stored.jpg" });
    await run({ action: "add", image_url: "https://example.com/new.jpg", confirm: true, diff_hash: HASH });
    expect(h.confirmProductImages).toHaveBeenCalledTimes(1);
    const arg = h.confirmProductImages.mock.calls[0][0];
    expect(arg).toMatchObject({ productId: PRODUCT_ID, action: "add", diffHash: HASH });
    expect(typeof arg.materialize).toBe("function");
    // The tool hands the authority a materialize step; the re-host runs only when the authority calls it.
    await expect(arg.materialize()).resolves.toEqual({ url: "https://ilwirsports.app/stored.jpg" });
    expect(h.rehost).toHaveBeenCalledWith("https://example.com/new.jpg");
  });

  it.each(["remove", "set_alt", "reorder", "make_primary"])("%s confirms through the authority with no direct write", async (action) => {
    h.confirmProductImages.mockResolvedValue({ mode: "applied", changed: true, audit_id: "a1" });
    const args = action === "remove" || action === "make_primary" ? { image_id: IMG_A }
      : action === "set_alt" ? { image_id: IMG_A, alt: "front" } : { image_ids: [IMG_B, IMG_A] };
    const r = await run({ action, ...args, confirm: true, diff_hash: HASH });
    expect(h.confirmProductImages).toHaveBeenCalledTimes(1);
    expect(h.confirmProductImages.mock.calls[0][0]).toMatchObject({ action, diffHash: HASH });
    expect(h.writes).toEqual([]);
    expect(r.isError).toBeUndefined();
  });

  it("confirm without diff_hash is refused and calls nothing", async () => {
    const r = await run({ action: "remove", image_id: IMG_A, confirm: true });
    expect(r.structuredContent?.error?.code).toBe("diff_hash_required");
    expect(h.confirmProductImages).not.toHaveBeenCalled();
  });

  it("a changed product is refused as stale_preview", async () => {
    h.confirmProductImages.mockRejectedValue(new Error("stale_preview"));
    const r = await run({ action: "set_alt", image_id: IMG_A, alt: "front", confirm: true, diff_hash: HASH });
    expect(r.structuredContent?.error?.code).toBe("stale_preview");
  });

  it("the last live photo is refused with the stable last_live_image code", async () => {
    h.previewProductImages.mockRejectedValue(new Error("last_live_image"));
    const r = await run({ action: "remove", image_id: IMG_A });
    expect(r.structuredContent?.error?.code).toBe("last_live_image");
  });
});
