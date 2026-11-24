import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolveAdminProductMedia, safeProductMediaUrl } from "@/lib/store/admin-product-media";
import { FEATURE_KEYS, POLICY_FEATURE_KEYS, flagDefaultEnabled } from "@/lib/feature-flags";

const source = (file: string) => readFileSync(`src/${file}`, "utf8");

describe("Spec 037 A29/A30 — merchant product media", () => {
  it("chooses the first ordered image, not an arbitrary relation row", () => {
    const media = resolveAdminProductMedia({
      product_images: [
        { url: "https://cdn.ilwirsports.app/back.webp", position: 3 },
        { url: "https://cdn.ilwirsports.app/front.webp", position: 0 },
      ],
    });
    expect(media.thumbnailUrl).toBe("https://cdn.ilwirsports.app/front.webp");
    expect(media.hasVideo).toBe(false);
  });

  it("shows video poster rather than playing media throughout the product list", () => {
    const media = resolveAdminProductMedia({
      video_url: "https://cdn.ilwirsports.app/video.mp4",
      video_poster_url: "https://cdn.ilwirsports.app/poster.webp",
      product_images: [{ url: "https://cdn.ilwirsports.app/image.webp" }],
    });
    expect(media.hasVideo).toBe(true);
    expect(media.thumbnailUrl).toContain("poster.webp");
    expect(source("components/store/AdminProductThumbnail.tsx")).not.toContain("<video");
    expect(source("components/store/AdminProductMediaViewer.tsx")).toContain('preload="none"');
    expect(source("components/store/AdminProductMediaViewer.tsx")).toContain("onError");
  });

  it("keeps an explicit grid image independent of the video poster", () => {
    const media = resolveAdminProductMedia({thumb_url: "/grid.webp", video_url: "/clip.mp4", video_poster_url: "/poster.webp", product_images:[{url:"/primary.webp"}]});
    expect(media.thumbnailUrl).toBe("/grid.webp");
    expect(media.posterUrl).toBe("/poster.webp");
    expect(media.imageUrl).toBe("/primary.webp");
    expect(safeProductMediaUrl("https://x.example/storage/v1/object/sign/store-assets/private.pdf?token=secret")).toBeNull();
  });

  it("retains photo-only and missing-media states", () => {
    expect(resolveAdminProductMedia({ thumb_url: "/media/thumb.webp" }).thumbnailUrl).toBe(
      "/media/thumb.webp",
    );
    expect(resolveAdminProductMedia({}).thumbnailUrl).toBeNull();
  });

  it("never renders active URLs from malformed or untrusted media protocols", () => {
    for (const value of [
      "javascript:alert(1)",
      "data:text/html,hello",
      "//attacker.invalid/x",
      "file:///secret",
      "  ",
      null,
    ]) {
      expect(safeProductMediaUrl(value)).toBeNull();
    }
    expect(resolveAdminProductMedia({ video_url: "javascript:bad" }).hasVideo).toBe(false);
  });

  it("uses the shared thumbnails in both desktop and mobile index layouts", () => {
    const list = source("routes/admin.store.products.tsx");
    expect((list.match(/<AdminProductThumbnail product=\{p\}/g) ?? []).length).toBe(2);
    expect(list).toContain("setMediaFor");
  });
});

describe("Spec 037 A31 — admin-controlled early access marketing", () => {
  it("is a distinct fail-closed feature that bulk enable cannot silently turn on", () => {
    expect(FEATURE_KEYS).toContain("store_early_access_promo");
    expect(POLICY_FEATURE_KEYS).toContain("store_early_access_promo");
    expect(flagDefaultEnabled("store_early_access_promo")).toBe(false);
  });

  it("keeps storefront and member claims behind the same flag", () => {
    for (const page of [
      "components/store/Storefront.tsx",
      "routes/membership.tsx",
      "routes/membership.overview.tsx",
      "routes/membership.playbook.tsx",
      "routes/membership.success.tsx",
      "components/membership/EarlyAccessGreeting.tsx",
    ]) {
      expect(source(page), page).toContain('useFeatureFlag("store_early_access_promo")');
    }
  });

  it("uses an audited server-side write and a trusted admin read", () => {
    const settings = source("routes/admin.store.settings.tsx");
    const server = source("lib/feature-flags.functions.ts");
    expect(settings).toContain('key: "store_early_access_promo"');
    expect(settings).toContain("getStoreEarlyAccessPromoStatus");
    expect(server).toContain("await assertAdmin(userId)");
    expect(server).toContain('action: "admin.feature_flags_update"');
  });
});
