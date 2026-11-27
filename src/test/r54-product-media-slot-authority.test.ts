// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  confirmProductMediaSlot,
  getProductMediaSlotReceipt,
  getProductMediaSlots,
  previewProductMediaSlot,
} from "@/lib/store/product-media-slots.server";
import { resolveProductMedia } from "@/lib/store/product-media-resolver";
import { readPublicMediaSlots } from "@/lib/store/product-media-slots-reader.server";
const h = vi.hoisted(() => ({
  staff: vi.fn(),
  from: vi.fn(),
  rpc: vi.fn(),
  media: vi.fn(),
  filters: vi.fn(),
}));
vi.mock("@/lib/staff-guard.server", () => ({ assertStaff: h.staff, STORE_WRITE_ROLES: ["admin"] }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: h.from, rpc: h.rpc },
}));
vi.mock("@/lib/store/media-library.server", () => ({ readVerifiedMediaAsset: h.media }));
const actor = "10000000-0000-4000-8000-000000000001",
  other = "10000000-0000-4000-8000-000000000002";
const productId = "20000000-0000-4000-8000-000000000001",
  requestId = "30000000-0000-4000-8000-000000000001";
const assetId = "40000000-0000-4000-8000-000000000001",
  slotId = "50000000-0000-4000-8000-000000000001";
const sha = "a".repeat(64),
  path = "library/" + sha + ".png",
  url = "https://ilwirsports.app/store/a.png";
const request = {
  productId,
  requestId,
  slot: "social",
  expected: 0,
  assetId,
  galleryImageId: null,
};
const receipt = {
  requestId,
  slot: {
    id: slotId,
    product_id: productId,
    slot_key: "social",
    variant_id: null,
    asset_id: assetId,
    gallery_image_id: null,
    asset_path: path,
    version: 1,
    updated_at: "2026-11-27T00:00:00Z",
  },
};
const stored = {
  actor,
  product_id: productId,
  request: {
    product: productId,
    slot: "social",
    variant: null,
    expected: 0,
    asset: assetId,
    gallery: null,
    source: sha,
  },
  result: receipt,
};
let prior: unknown, rows: Record<string, { data: unknown; error: null; count?: number }>;
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "local-unit-test-only");
  prior = null;
  rows = {
    products: {
      data: { id: productId, title: "Item", slug: "item", status: "published" },
      error: null,
    },
    product_images: { data: [], error: null, count: 0 },
    product_variants: { data: [], error: null, count: 0 },
    store_product_media_slots: { data: [], error: null, count: 0 },
  };
  h.staff.mockResolvedValue(undefined);
  h.media.mockResolvedValue({
    id: assetId,
    mime: "image/png",
    publicUrl: url,
    alt: "Artwork",
    sha256: sha,
  });
  h.from.mockImplementation((table: string) => {
    const q = {
      select: () => q,
      eq: (column: string, value: string) => {
        h.filters(table, column, value);
        return q;
      },
      order: () => q,
      range: async () => rows[table],
      maybeSingle: async () =>
        table === "store_product_media_slot_receipts" ? { data: prior, error: null } : rows[table],
    };
    return q;
  });
  h.rpc.mockResolvedValue({ data: receipt, error: null });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});
describe("product media slot service", () => {
  it("checks actor before any database read", async () => {
    h.staff.mockRejectedValue(new Error("forbidden"));
    await expect(getProductMediaSlots(actor, productId)).rejects.toThrow("forbidden");
    expect(h.from).not.toHaveBeenCalled();
  });
  it("requires a complete owned state", async () => {
    rows.product_images = { data: [], count: 1, error: null };
    await expect(getProductMediaSlots(actor, productId)).rejects.toThrow(
      "Complete media slot state",
    );
    rows.product_images = { data: [{ product_id: other }], count: 1, error: null };
    await expect(getProductMediaSlots(actor, productId)).rejects.toThrow("scope mismatch");
  });
  it("requires the exact actor-bound preview before a mutation", async () => {
    const p = await previewProductMediaSlot(actor, request);
    expect(p.request.sourceKey).toBe(sha);
    expect(h.rpc).not.toHaveBeenCalled();
    await expect(confirmProductMediaSlot(other, p.request, p.token)).rejects.toThrow(
      "confirmation refused",
    );
    await expect(
      confirmProductMediaSlot(actor, { ...p.request, slot: "primary" }, p.token),
    ).rejects.toThrow("confirmation refused");
    expect(h.rpc).not.toHaveBeenCalled();
    const r = await confirmProductMediaSlot(actor, p.request, p.token);
    expect(r.receipt).toEqual(receipt);
    expect(h.rpc).toHaveBeenCalledTimes(1);
    expect(h.rpc.mock.calls[0][1]).toMatchObject({
      p_actor: actor,
      p_request: requestId,
      p_expected: 0,
      p_source: sha,
    });
  });
  it("recovers exact committed receipt without another write, including expiry", async () => {
    const p = await previewProductMediaSlot(actor, request);
    prior = stored;
    const clock = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 86_400_000);
    expect((await confirmProductMediaSlot(actor, p.request, p.token)).receipt).toEqual(receipt);
    expect(await getProductMediaSlotReceipt(actor, { productId, requestId })).toEqual(receipt);
    expect(h.rpc).not.toHaveBeenCalled();
    prior = null;
    await expect(confirmProductMediaSlot(actor, p.request, p.token)).rejects.toThrow(
      "Confirmation expired",
    );
    expect(h.rpc).not.toHaveBeenCalled();
    clock.mockRestore();
  });
  it("rejects mismatching stored receipt actor or source", async () => {
    const p = await previewProductMediaSlot(actor, request);
    prior = { ...stored, actor: other };
    await expect(confirmProductMediaSlot(actor, p.request, p.token)).rejects.toThrow(
      "scope mismatch",
    );
    prior = { ...stored, request: { ...stored.request, source: "b".repeat(64) } };
    await expect(confirmProductMediaSlot(actor, p.request, p.token)).rejects.toThrow(
      "request conflict",
    );
    expect(h.rpc).not.toHaveBeenCalled();
  });
});
describe("public media placements", () => {
  it("uses independently assigned artwork without changing legacy grid/poster fallback", () => {
    const slots = ["primary", "social", "search", "cart", "hover", "video_thumbnail"].map(
      (slot) => ({
        slot,
        url: "https://ilwirsports.app/store/" + slot + ".png",
        alt: null,
        version: 1,
        assetId,
        galleryImageId: null,
      }),
    );
    const media = resolveProductMedia({
      product_images: [{ url, position: 0 }],
      media_slots: slots,
      video_url: "https://ilwirsports.app/store/video.mp4",
    });
    expect(media.primary).toContain("/primary.png");
    expect(media.displayGallery[0].url).toContain("/primary.png");
    expect(media.grid).toBe(url);
    expect(media.poster).toBe(url);
    expect(media.videoThumbnail).toContain("/video_thumbnail.png");
    expect(media.social).toContain("/social.png");
    expect(media.searchOverride).toContain("/search.png");
    expect(media.cart).toContain("/cart.png");
    expect(media.hover).toContain("/hover.png");
  });
  it("reads only bounded matching public slots and tolerates missing migration", async () => {
    const row = {
      product_id: productId,
      slot_key: "social",
      variant_id: null,
      asset_id: null,
      gallery_image_id: assetId,
      asset_path: null,
      gallery_url: url,
      alt: null,
      version: 1,
    };
    const range = vi
      .fn()
      .mockResolvedValueOnce({ data: [row, { ...row, product_id: other }], error: null })
      .mockResolvedValueOnce({ data: null, error: { code: "42P01" } });
    const q = { select: () => q, in: () => q, order: () => q, range };
    const client = { from: vi.fn(() => q) };
    const r = await readPublicMediaSlots(client, [productId]);
    expect(client.from).toHaveBeenCalledWith("store_public_product_media_slots");
    expect(r.get(productId)?.[0].url).toBe(url);
    expect(r.has(other)).toBe(false);
    expect((await readPublicMediaSlots(client, [productId])).size).toBe(0);
  });
});
