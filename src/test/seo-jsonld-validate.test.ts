import { describe, expect, it } from "vitest";
import { buildCitySeoHead, buildClubSeoHead, buildTournamentSeoHead } from "@/lib/seo-public-meta";
import { validateJsonLd } from "@/lib/seo-jsonld-validate";

function extractGraph(head: { scripts?: Array<{ children: string }> }) {
  const s = head.scripts?.[0]?.children;
  expect(s, "expected JSON-LD script").toBeTruthy();
  return s as string;
}

describe("JSON-LD validators", () => {
  it("city page graph is valid (Breadcrumb + FAQ + WebPage)", () => {
    const head = buildCitySeoHead({
      sport: "Futsal",
      city: "Kuala Lumpur",
      path: "/futsal-kuala-lumpur",
      faqs: [{ q: "Where to play?", a: "Across KL on ILWIR." }],
    });
    const r = validateJsonLd(extractGraph(head));
    expect(r.errors, JSON.stringify(r.errors)).toEqual([]);
    expect(r.validatedTypes).toContain("BreadcrumbList");
    expect(r.validatedTypes).toContain("FAQPage");
  });

  it("club page graph is valid (SportsClub + Breadcrumb + FAQ)", () => {
    const head = buildClubSeoHead({
      slug: "ilwir-fc",
      name: "ILWIR FC",
      description: "A founder-led futsal club.",
      city: "Kuala Lumpur",
      sport: "Futsal",
      logo: "https://example.com/logo.png",
      banner: null,
      memberCount: 42,
    });
    const r = validateJsonLd(extractGraph(head));
    expect(r.errors, JSON.stringify(r.errors)).toEqual([]);
    expect(r.validatedTypes).toContain("SportsClub");
  });

  it("tournament page graph is valid (SportsEvent + Breadcrumb + FAQ)", () => {
    const head = buildTournamentSeoHead({
      id: "00000000-0000-0000-0000-000000000000",
      name: "ILWIR Open 2026",
      description: "5v5 futsal cup",
      city: "Petaling Jaya",
      startsAt: new Date().toISOString(),
      endsAt: null,
      banner: null,
      feeCents: 5000,
      clubName: "ILWIR FC",
    });
    const r = validateJsonLd(extractGraph(head));
    expect(r.errors, JSON.stringify(r.errors)).toEqual([]);
    expect(r.validatedTypes).toContain("SportsEvent");
  });

  it("flags missing FAQ answer text", () => {
    const bad = {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: [{ "@type": "Question", name: "Q?" }],
    };
    const r = validateJsonLd(bad);
    expect(r.ok).toBe(false);
    expect(r.errors[0].type).toBe("FAQPage");
  });

  it("flags missing SportsEvent fields", () => {
    const bad = {
      "@context": "https://schema.org",
      "@type": "SportsEvent",
      name: "Bad",
    };
    const r = validateJsonLd(bad);
    expect(r.ok).toBe(false);
    expect(r.errors[0].missing).toEqual(
      expect.arrayContaining(["startDate", "location", "eventStatus"]),
    );
  });

  it("validates a real LocalBusiness venue node", () => {
    const venue = {
      "@context": "https://schema.org",
      "@type": "LocalBusiness",
      name: "National Sports Complex",
      url: "https://ilwirsports.app/venues/national-sports-complex",
      address: {
        "@type": "PostalAddress",
        addressLocality: "Kuala Lumpur",
        addressCountry: "MY",
      },
    };
    const result = validateJsonLd(venue);
    expect(result.ok, JSON.stringify(result.errors)).toBe(true);
    expect(result.validatedTypes).toContain("LocalBusiness");
  });

  it("validates the Store CollectionPage node", () => {
    const store = {
      "@context": "https://schema.org",
      "@type": "CollectionPage",
      name: "ILWIR SPORTS Store",
      url: "https://ilwirsports.app/store",
      description: "Active ILWIR SPORTS products.",
      isPartOf: { "@type": "WebSite", url: "https://ilwirsports.app" },
    };
    const result = validateJsonLd(store);
    expect(result.ok, JSON.stringify(result.errors)).toBe(true);
    expect(result.validatedTypes).toContain("CollectionPage");
  });
});
