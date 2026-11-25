import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { readDomainResourceSource } from "./helpers/i18n-domain-source";

const root = process.cwd();
const read = (file: string) => fs.readFileSync(path.join(root, file), "utf8");

describe("ILWIR catalog visibility lock", () => {
  it("limits public catalog and PDP access to catalog_visible products", () => {
    const source = read("src/lib/store.functions.ts");
    const boundary = read(
      "supabase/migrations/20260912100000_public_catalogue_boundary_reconcile.sql",
    );
    // The single-hub invariant lives in the catalog_visible column (migration
    // 20260822010000). It used to be re-stated as a .or() filter in the server
    // query; it is now enforced by the public catalogue view, so an archived,
    // reward or duplicate product cannot leak even if a caller forgets a filter.
    expect(boundary).toMatch(/catalog_visible = true or p\.product_kind = 'power_up'/i);
    // The PDP does NOT re-apply catalog_visible. The view's predicate is
    // `catalog_visible = true OR product_kind = 'power_up'`, and repeating only
    // the first half of it 404'd every Power-Up PDP — three of the four URLs in
    // sitemap-products.xml. A hidden PHYSICAL product still 404s because the
    // view never returns it.
    expect(source).not.toContain('.eq("catalog_visible" as any, true)');
    // ...and the sitemap reads the same live view, so a product taken off the
    // grid is not advertised to Google either. The predicate is deliberately
    // not duplicated in the route.
    const productSitemap = read("src/routes/sitemap-products[.]xml.ts");
    expect(productSitemap).toContain('.from("store_public_products")');
    expect(productSitemap).toContain('.select("slug, updated_at")');
    // The old hardcoded slug launch-lock must be gone.
    expect(source).not.toContain('.or("slug.eq.ilwir-home-kit');
    expect(source).not.toContain('if (data.slug !== "ilwir-home-kit")');
    // Recommendations are now permitted, through the same public eligibility boundary.
    const related = read("src/lib/store/related-products.server.ts");
    expect(source).toContain("readRelatedProducts(publicClient, product)");
    expect(related).toContain("PUBLIC_PRODUCTS_VIEW");
    expect(related).toContain("readPublicProductRows");
    expect(related).toContain("hydratePublicProductChildren");
    expect(related).toMatch(/\.neq\("id",\s*source.id\)/);
    expect(related).toContain("chosen.size === 4");
  });

  it("does not let frozen homepage content or reward products leak into launch", () => {
    const publicSource = read("src/lib/store-public.functions.ts");
    const storefront = read("src/components/store/Storefront.tsx");
    expect(publicSource).toContain("stale frozen versions must not revive old catalog content");
    expect(publicSource).toContain("return { sections: [], collections: [] }");
    expect(storefront).not.toContain("<RewardLadder");
  });

  it("counts only paid campaign-eligible package buyers", () => {
    const source = read("src/lib/store.functions.ts");
    expect(source).toContain('.eq("campaign_eligible", true)');
    expect(source).toContain('.in("status", ["paid", "shipped", "delivered"])');
    expect(source).toContain("FOUNDING_LIMIT = 30");
    // Cap-only scarcity (owner decision 2026-08-19): the founding campaign
    // closes when 30 places are claimed — never on a calendar date.
    expect(source).not.toContain("FOUNDING_CLOSES_AT");
    expect(source).toContain("is_closed: filled >= FOUNDING_LIMIT");
  });

  it("keeps preorder checkout package-aware for guests and signed-in players", () => {
    const guest = read("src/lib/guest-checkout.functions.ts");
    const signedIn = read("src/lib/orders.functions.ts");
    const quote = read("src/lib/commerce-quote.server.ts");
    const writer = read("src/lib/commerce-order.server.ts");
    expect(guest).toContain("createQuotedOrder");
    expect(signedIn).toContain("createQuotedOrder");
    expect(quote).toContain("product.requires_package === true && !variant.package_id");
    // §6 seam: the physical-non-preorder stock gate now reads as
    // caps.needsStockGate (same predicate, single source of truth).
    expect(quote).toContain("if (caps.needsStockGate) {");
    expect(writer).toContain("product_packages:package_id");
    expect(writer).toContain("package_snapshot");
  });

  it("preserves the selected package through live cart and preview", () => {
    const cartQuery = read("src/lib/cart.functions.ts");
    const cart = read("src/components/store/Cart.tsx");
    const preview = read("src/lib/store-preview.functions.ts");
    expect(cartQuery).toContain("product_packages:package_id");
    expect(cart).toContain("package_title");
    expect(preview).toContain("enrichPreviewVariants");
    expect(preview).toContain("package_title");
  });

  it("does not invent urgency, popularity, shipping, or return claims", () => {
    const detail = read("src/components/store/ProductDetail.tsx");
    const storefront = read("src/components/store/Storefront.tsx");
    for (const unsupported of [
      "Most popular",
      "Best value",
      "Worldwide shipping",
      "14-day easy returns",
      "Free shipping over",
    ]) {
      expect(detail).not.toContain(unsupported);
    }
    expect(storefront).not.toContain("Limited</span>");
    // i18n: the honest "Pre-order" label moved from the component into the
    // locale table. The invariant still holds — Storefront renders it for
    // preorder products via the locale key, and the English value is preserved.
    expect(storefront).toContain('t("store.hero.preorder")');
    const i18n = read("src/lib/i18n.tsx");
    expect(i18n).toContain('"store.hero.preorder"');
    expect(i18n).toContain('"Pre-order"');
  });

  it("retires old published homepage content without deleting it", () => {
    const migration = read("supabase/migrations/20260720144500_ilwir_home_kit_storefront_lock.sql");
    expect(migration).toContain("set status = 'draft'");
    expect(migration).toContain("set active_version_id = null");
    expect(migration).not.toMatch(/delete\s+from/i);
  });

  it("ships optimized Home Kit media while retaining source masters", () => {
    const mediaMigration = read("supabase/migrations/20260720153000_ilwir_home_kit_webp_media.sql");
    expect(mediaMigration).toContain("replace(url, '.png', '.webp')");
    for (const name of [
      "signal-jersey",
      "match-kit",
      "complete-player-system",
      "system-accessories",
    ]) {
      expect(fs.existsSync(path.join(root, `public/store/ilwir-home-kit/${name}.webp`))).toBe(true);
      expect(fs.existsSync(path.join(root, `public/store/ilwir-home-kit/${name}.png`))).toBe(true);
    }
  });

  it("names the real Obsidian Energy flagship in store SEO, never the archived placeholder", () => {
    // Owner product intent 2026-09-17 SUPERSEDES the 2026-09-16 decision that
    // promoted the House Jersey placeholder. The store tab head must name the
    // preorder flagship across title, description, keywords, OG, Twitter and
    // JSON-LD so crawlers and shares stay truthful after the catalog restore.
    const storeHead = read("src/routes/_tabs.store.tsx");
    expect(storeHead).toContain("ILWIR Obsidian Energy");
    expect(storeHead).not.toContain("House Jersey");
    expect(storeHead).not.toContain("house-jersey");
    // The visible store heading is i18n-driven and must not carry the retired
    // placeholder branding ("The House Store" belonged to the 2026-09-16 line).
    const i18n = readDomainResourceSource();
    expect(i18n).toContain('"store.title": "Official Store"');
    expect(i18n).not.toContain("The House Store");
    // The archived placeholder URL must 301 to the restored flagship instead
    // of 404ing (equity consolidation; mirrors the ilwir-home-kit redirect).
    const pdp = read("src/routes/_tabs.product.$slug.tsx");
    expect(pdp).toContain('params.slug === "ilwir-house-jersey-obsidian"');
    expect(pdp).toContain('params: { slug: "ilwir-obsidian-energy" }');
    // The catalog restoration is an owner-gated visibility flip: no deletes,
    // no order rewrites, both product rows addressed by id+slug+kind guard.
    const restore = read("ops/owner-gated/2026-09-17-catalog-restore-obsidian-flagship.sql");
    expect(restore).toContain("ilwir-obsidian-energy");
    expect(restore).toContain("ilwir-house-jersey-obsidian");
    expect(restore).toContain("status = 'archived'");
    expect(restore).toContain("catalog_visible = true");
    expect(restore).not.toMatch(/delete\s+from/i);
  });
});
