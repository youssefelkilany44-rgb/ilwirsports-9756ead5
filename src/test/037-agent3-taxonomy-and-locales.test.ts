import { describe, expect, it } from "vitest";
import {
  getStorefrontFilterOptions,
  matchesStorefrontFilter,
  normalizeStorefrontFilterId,
} from "@/lib/store-category";
import { storeCopy } from "@/lib/i18n/domains/store";

const catalog = [
  { product_kind: "physical", metadata: { product_type: "Jerseys" }, price_cents: 7900,
    product_variants: [{ price_cents: 7900 }] },
  { product_kind: "physical", metadata: { category: "hoodies" }, price_cents: 11000 },
  { product_kind: "digital_download", billing_model: "free", price_cents: 0 },
  { product_kind: "power_up", price_cents: 500 },
  { product_kind: "external_link", price_cents: 0 },
  { product_kind: "physical", metadata: { product_type: "accessories", member_tier: "pro" },
    price_cents: 0, product_variants: [{ price_cents: 900 }] },
] as const;

describe("Spec037 A27 storefront public taxonomy", () => {
  it("separates product kinds from merchandise and member/free facets", () => {
    const options = getStorefrontFilterOptions(catalog);
    const counts = Object.fromEntries(options.map(({ id, count }) => [id, count]));
    expect(counts).toMatchObject({
      all: 6, physical_gear: 3, jersey: 1, hoodie: 1, accessory: 1,
      digital_drills: 1, power_ups: 1, external_link: 1,
      community_free: 2, member_exclusive: 1,
    });
    expect(options.some(({ id }) => id === "sock" || id === "short")).toBe(false);
    expect(options.every(({ id, labelKey }) => !!id && labelKey.startsWith("store.category."))).toBe(true);
  });

  it("never classifies XP and partner links as digital downloads", () => {
    expect(matchesStorefrontFilter(catalog[3], "digital_drills")).toBe(false);
    expect(matchesStorefrontFilter(catalog[4], "digital_drills")).toBe(false);
    expect(matchesStorefrontFilter(catalog[3], "power_ups")).toBe(true);
    expect(matchesStorefrontFilter(catalog[4], "external_link")).toBe(true);
  });

  it("guards a default free price overridden by a priced variant", () => {
    expect(matchesStorefrontFilter(catalog[5], "community_free")).toBe(false);
    expect(matchesStorefrontFilter(catalog[2], "community_free")).toBe(true);
  });

  it("keeps legacy merchandise URLs but rejects unrecognized IDs", () => {
    expect(normalizeStorefrontFilterId("JERSEYS")).toBe("jersey");
    expect(normalizeStorefrontFilterId("accessories")).toBe("accessory");
    expect(normalizeStorefrontFilterId("physical_gear")).toBe("physical_gear");
    expect(normalizeStorefrontFilterId("digital_drills")).toBe("digital_drills");
    expect(normalizeStorefrontFilterId("garbage")).toBe("all");
    expect(normalizeStorefrontFilterId(null)).toBe("all");
  });

  it("does not create a misleading merchandise chip from unclassified metadata", () => {
    const unknown = { metadata: { product_type: "jersey" } };
    expect(matchesStorefrontFilter(unknown, "physical_gear")).toBe(false);
    expect(matchesStorefrontFilter(unknown, "jersey")).toBe(false);
    expect(getStorefrontFilterOptions([unknown]).map((row) => row.id)).toEqual(["all"]);
  });

  it("does not invent categories from titles, unrecognized types, or collections", () => {
    const unknown = { product_kind: "physical", metadata: {
      product_type: "Sports Uniforms", collection: "Jerseys" } };
    expect(matchesStorefrontFilter(unknown, "jersey")).toBe(false);
    expect(getStorefrontFilterOptions([unknown]).map((x) => x.id)).toEqual(["all", "physical_gear"]);
  });
});

describe("Spec037 A28 locale-safe category dictionary", () => {
  const localeKeys = [
    "store.category.all", "store.category.physicalGear", "store.category.digitalDrills",
    "store.category.communityFree", "store.category.memberExclusive",
    "store.category.powerUps", "store.category.external",
    "store.category.jerseys", "store.category.hoodies", "store.category.shorts",
    "store.category.socks", "store.category.accessories",
    "store.filter.noResults", "store.filter.adjust", "store.filter.clear",
    "store.filterGroup.all", "store.filterGroup.merchandise",
    "store.filterGroup.format", "store.filterGroup.access",
    "store.pdp.personalization.choosePrinting",
    "store.pdp.personalization.finishCustomization",
    "store.pdp.personalization.enterPrintedName",
    "store.pdp.personalization.enterShirtNumber",
  ] as const;

  it("has complete human-readable labels in all seven supported locales", () => {
    for (const [locale, record] of Object.entries(storeCopy)) {
      const copy = record as Record<string, string>;
      for (const key of localeKeys) {
        expect(copy[key], `${locale}:${key}`).toBeTruthy();
        expect(copy[key], `${locale}:${key}`).not.toBe(key);
      }
    }
    expect(Object.keys(storeCopy)).toEqual(["en", "ms", "ar", "id", "tr", "ur", "fr"]);
  });

  it("keeps Latin-language category labels clear of unrelated Arabic text", () => {
    for (const locale of ["en", "ms", "id", "tr", "fr"] as const) {
      const copy = storeCopy[locale] as Record<string, string>;
      for (const key of localeKeys) {
        expect(copy[key], `${locale}:${key}`).not.toMatch(/[\u0600-\u06ff]/);
      }
    }
  });

  it("uses meaningful Arabic/Urdu category names, not cross-language placeholders", () => {
    for (const locale of ["ar", "ur"] as const) {
      const copy = storeCopy[locale] as Record<string, string>;
      for (const key of localeKeys.filter((key) => key.startsWith("store.category."))) {
        if (key.endsWith("all") || key.endsWith("powerUps")) continue;
        expect(copy[key], `${locale}:${key}`).toMatch(/[\u0600-\u06ff]/);
      }
    }
    expect(storeCopy.en["store.category.digitalDrills"]).toBe("Digital products");
    expect(storeCopy.ms["store.category.physicalGear"]).toBe("Barangan fizikal");
    expect(storeCopy.ar["store.category.memberExclusive"]).toBe("للأعضاء فقط");
    expect(storeCopy.id["store.category.communityFree"]).toBe("Produk gratis");
  });

  it("renders translated labels against language-independent IDs", () => {
    const filters = getStorefrontFilterOptions(catalog);
    const digital = filters.find(({ id }) => id === "digital_drills")!;
    expect(storeCopy.en[digital.labelKey as keyof typeof storeCopy.en]).toBe("Digital products");
    expect(storeCopy.ms[digital.labelKey as keyof typeof storeCopy.ms]).toBe("Produk digital");
    expect(storeCopy.ar[digital.labelKey as keyof typeof storeCopy.ar]).toBe("منتجات رقمية");
  });
});
