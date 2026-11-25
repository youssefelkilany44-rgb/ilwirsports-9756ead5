// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  HomepageSectionSchema,
  projectReleasedHomepageSections,
  safeThemeLink,
  safeThemeMedia,
  validateHomepagePatch,
} from "@/lib/store/homepage-theme";
import {
  normalizeLiveStorefrontHome,
  normalizeSection,
} from "@/components/store/useStorefrontData";

const id = "03000000-0000-4000-8000-000000000001";
const make = (overrides: Record<string, unknown> = {}) => ({
  id,
  kind: "hero_banner",
  title: "Ramadan training",
  payload: {
    theme_version: 1,
    headline: "Train with purpose",
    image_url: "/store/ilwir-home-kit/signal-jersey.png",
    mobile_image_url: "https://ilwirsports.app/store/mobile.webp",
    cta_url: "/product/ilwir-obsidian-energy",
    cta_label: "Explore kit",
    alignment: "center",
  },
  sort: 20,
  status: "published",
  publish_at: null,
  ...overrides,
});

describe("Agent 03 shared homepage theme contract", () => {
  it("roundtrips authored hero and mobile artwork with public canonical CTA", () => {
    const rows = projectReleasedHomepageSections({ sections: [make()] });
    expect(rows).toHaveLength(1);
    const home = normalizeLiveStorefrontHome([], { sections: rows, collections: [] });
    expect(home.sections[0]).toMatchObject({
      id,
      kind: "hero_banner",
      headline: "Train with purpose",
      mobile_image_url: "https://ilwirsports.app/store/mobile.webp",
      cta_href: "/product/ilwir-obsidian-energy",
      alignment: "center",
    });
    expect(home.products).toEqual([]);
  });

  it("accepts a released featured product UUID but rejects arbitrary identity", () => {
    const row = make({ title: null, payload: { theme_version: 1, featured_product_id: id } });
    const released = projectReleasedHomepageSections({ sections: [row] });
    expect(released).toHaveLength(1);
    expect(normalizeSection(released[0]).featured_product_id).toBe(id);
    expect(
      projectReleasedHomepageSections({
        sections: [{ ...row, payload: { theme_version: 1, featured_product_id: "invalid" } }],
      }),
    ).toEqual([]);
  });

  it("carries authored countdown date and rich text instead of dropping them", () => {
    expect(
      normalizeSection(
        make({
          kind: "countdown",
          payload: { title: "Launch", ends_at: "2027-01-01T09:00:00+08:00" },
        }),
      ),
    ).toMatchObject({ headline: "Launch", ends_at: "2027-01-01T09:00:00+08:00" });
    expect(
      normalizeSection(
        make({
          kind: "rich_text",
          payload: { body: "Original editorial copy." },
        }),
      ),
    ).toMatchObject({ body: "Original editorial copy." });
  });

  it.each([
    "javascript:alert(1)",
    "data:text/html,foo",
    "//evil.example/abc",
    "https://user:password@example.com/image.png",
    "https://example.com/storage/v1/object/sign/store-assets/foo?token=private",
    "https://example.com/storage/v1/object/public/gallery/photo.png",
    "https://example.com/admin/foo.png",
    "/api/private-file/123",
    "https://example.com/img?X-Amz-Signature=private",
  ])("rejects unsafe media %s", (url) => {
    expect(safeThemeMedia(url)).toBeNull();
    expect(HomepageSectionSchema.safeParse(make({ payload: { image_url: url } })).success).toBe(
      false,
    );
  });

  it.each([
    "javascript:alert(1)",
    "//evil.example",
    "/admin/store",
    "/checkout",
    "/product/a?token=private",
    "https://evil.example",
    "/product/../admin",
  ])("rejects unsafe or private CTA %s", (link) => {
    expect(safeThemeLink(link)).toBeNull();
  });

  it("rejects unknown executable fields, invalid dimensions, unsupported dates, and status escalation", () => {
    for (const payload of [
      { script: "alert(1)" },
      { html: "<iframe></iframe>" },
      { alignment: "absolute" },
      { headline: "x".repeat(121) },
    ]) {
      expect(HomepageSectionSchema.safeParse(make({ payload })).success).toBe(false);
    }
    expect(() => validateHomepagePatch(make(), { status: "published" })).toThrow();
    expect(() => validateHomepagePatch(make(), { sort: 10000 })).toThrow();
    expect(() => validateHomepagePatch(make(), { status: "scheduled" })).toThrow();
    expect(() =>
      validateHomepagePatch(make(), { kind: "countdown", payload: { ends_at: "tomorrow" } }),
    ).toThrow();
    expect(() =>
      validateHomepagePatch(make(), { payload: { cta_url: "javascript:alert(1)" } }),
    ).toThrow();
    expect(validateHomepagePatch(make(), { sort: 10, status: "draft" }).sort).toBe(10);
  });

  it("keeps drafts, QA rows, legacy campaigns, unsupported section kinds and private links out of public snapshot projection", () => {
    const rejected = [
      make({ status: "draft" }),
      make({ status: "scheduled" }),
      make({ status: "archived" }),
      make({ title: "[QA] Test" }),
      make({ payload: { headline: "Legacy without opt-in" } }),
      make({ kind: "featured_grid", payload: { theme_version: 1, max_items: 6 } }),
      make({ payload: { theme_version: 1, cta_url: "/admin/store", headline: "Private" } }),
      make({ payload: { theme_version: 1, headline: "A", script: "unsafe" } }),
    ];
    expect(
      projectReleasedHomepageSections({ sections: rejected, products: [{ title: "Old draft" }] }),
    ).toEqual([]);
  });

  it("returns approved sections only, in stable order, and never serializes raw private fields", () => {
    const second = make({
      id: "03000000-0000-4000-8000-000000000002",
      kind: "rich_text",
      sort: 1,
      payload: { theme_version: 1, body: "Approved editorial copy" },
      created_by: "private",
    });
    const rows = projectReleasedHomepageSections({ sections: [make(), second, make()] });
    expect(rows.map((r) => r.kind)).toEqual(["rich_text", "hero_banner"]);
    expect(rows[0]).not.toHaveProperty("created_by");
  });
});

it("Release E retains rejection of every raw and encoded control character in public media", () => {
  for (const code of [...Array.from({ length: 32 }, (_, index) => index), 127]) {
    expect(safeThemeMedia("/store/a" + String.fromCharCode(code) + "b.webp")).toBeNull();
    const encoded = code.toString(16).padStart(2, "0");
    expect(safeThemeMedia("/store/a%" + encoded + "b.webp")).toBeNull();
  }
  expect(safeThemeMedia("/store/public-artwork.webp")).toBe("/store/public-artwork.webp");
});

it("Release E handles unknown section fields without rendering objects as authored text", () => {
  expect(normalizeSection(null)).toMatchObject({ id: "", kind: null, headline: null });
  const section = normalizeSection({
    id,
    kind: "hero_banner",
    sort: "ascending",
    payload: { headline: { unexpected: true }, alignment: "absolute" },
  });
  expect(section).toMatchObject({ id, kind: "hero_banner", headline: null, sort: null });
  expect(section).not.toHaveProperty("alignment");
});

describe("R10-E-01: canonical released featured UUIDs", () => {
  it.each(["ABCDEFAB-CDEF-4ABC-8DEF-ABCDEFABCDEF", "AbCdEfAb-cDeF-4aBc-8DeF-AbCdEfAbCdEf"])(
    "projects accepted authored UUID %s without mutating its snapshot",
    (authoredId) => {
      const payload = {
        theme_version: 1,
        headline: "Authored lettered hero",
        featured_product_id: authoredId,
      };
      const authored = make({ payload });
      expect(HomepageSectionSchema.safeParse(authored).success).toBe(true);
      const [released] = projectReleasedHomepageSections({ sections: [authored] });
      expect(released.payload.featured_product_id).toBe("abcdefab-cdef-4abc-8def-abcdefabcdef");
      expect(payload.featured_product_id).toBe(authoredId);
    },
  );
});
