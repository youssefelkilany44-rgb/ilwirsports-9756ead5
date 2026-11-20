// @vitest-environment node
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { selectCityEditorialLinks, type CityEditorialCandidate } from "@/lib/city-editorial-links";

const link = (slug: string, patch: Partial<CityEditorialCandidate> = {}): CityEditorialCandidate => ({
  slug,
  title: "A practical beginner sports preparation guide",
  city: "Kuala Lumpur",
  country_code: "MY",
  status: "published",
  session_id: null,
  product_id: null,
  metadata: { indexable: true, article_agent: "hub" },
  ...patch,
});
const source = readFileSync("src/lib/seo-public.functions.ts", "utf8");
const component = readFileSync("src/components/seo/SportLanding.tsx", "utf8");

describe("Spec036 R228: discover actual published guides from public sport/city hubs", () => {
  it("shows at most 3 unique indexable published source-backed educational guides", () => {
    const rows = [link("first"), link("second"), link("first"), link("third"), link("fourth")];
    expect(selectCityEditorialLinks(rows, "Kuala Lumpur").map(x => x.slug))
      .toEqual(["first", "second", "third"]);
  });
  it("prioritizes the same city without inventing a city attribution", () => {
    const rows = [
      link("elsewhere", { city: "Petaling Jaya" }),
      link("unknown", { city: null }),
      link("specific", { city: "kuala lumpur" }),
    ];
    expect(selectCityEditorialLinks(rows, "Kuala Lumpur").map(x => x.slug))
      .toEqual(["specific", "elsewhere", "unknown"]);
  });
  it("never links private recaps, promotions, drafts, noindex, foreign or malformed URLs", () => {
    const invalid = [
      link("draft", { status: "draft" }),
      link("archived", { status: "archived" }),
      link("noindex", { metadata: { indexable: false } }),
      link("unknown-index", { metadata: {} }),
      link("missing-meta", { metadata: null }),
      link("private-session", { session_id: "private" }),
      link("product-promo", { product_id: "product" }),
      link("foreign", { country_code: "SG" }),
      link("../admin"),
      link("unsafe?search=1"),
      link("unsafe#fragment"),
      link(""), link("no-title", { title: "" }),
    ];
    expect(selectCityEditorialLinks([...invalid, link("public-guide")], "Kuala Lumpur"))
      .toEqual([{ slug: "public-guide", title: "A practical beginner sports preparation guide" }]);
  });
  it("queries only real public and indexable CMS receipts, with a bounded optional read", () => {
    expect(source).toContain('select("slug,title,city,country_code,status,session_id,product_id,metadata")');
    expect(source).toContain('.eq("status", "published").eq("sport_slug", data.sportSlug)');
    expect(source).toContain('.contains("metadata", { indexable: true })');
    expect(source).toContain('.is("session_id", null).is("product_id", null)');
    expect(source).toContain("AbortSignal.timeout(1_500)");
    expect(source).toContain("selectCityEditorialLinks(");
    expect(source).toContain("editorialGuides,");
  });
  it("serves crawlable descriptive HTML links, never client-only placeholders or guessed articles", () => {
    expect(component).toContain('aria-label="Related public sports guides"');
    expect(component).toContain('<a href={`/blog/${guide.slug}`}');
    expect(component).toContain("{guide.title}");
    // Localized SSR fallback must match the new required city payload shape.
    const localeRoute = readFileSync("src/routes/$locale.$sportCity.tsx", "utf8");
    expect(localeRoute).toContain("editorialGuides: [],");
    const landing = readFileSync("src/components/seo/LiveSportCityLanding.tsx", "utf8");
    expect(landing).toContain("editorialGuides={editorialGuides}");
    for (const name of ["futsal-kuala-lumpur","badminton-petaling-jaya",
      "badminton-kuala-lumpur","football-kuala-lumpur","football-johor",
      "football-selangor","padel-subang"]) {
      expect(readFileSync(`src/routes/${name}.tsx`, "utf8"))
        .toContain("editorialGuides={data.editorialGuides}");
    }
  });
});
