import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { LocaleStoreProvider } from "@/lib/i18n";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { SportSessionSummary } from "@/components/seo/SportSessionSummary";
import { buildCitySeoFaqs, buildDataDrivenCityLandingHead } from "@/lib/city-seo-content";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, params, ...rest }: any) => createElement("a", { href: String(to), "data-params": JSON.stringify(params ?? {}), ...rest }, children),
}));

// 022 W5: the summary reads t() for the zero-fee label, so it needs the locale provider.
function wrapped(component: any, props: any) {
  return createElement(LocaleStoreProvider as any, { initial: "en" as const }, createElement(component, props));
}

const citySummary = {
  count: 4,
  priceRanges: [{ currency: "MYR", count: 4, minFeeCents: 500, maxFeeCents: 2500 }],
};

const sessions = [
  { id: "s1", title: "First listed game", slug: "first-game", start_at: "2026-11-01T10:00:00Z", fee_cents: 500, currency: "MYR", venue_name: "Court A", city: "Kuala Lumpur", capacity: 10, sport: "Futsal", lat: null, lng: null },
  { id: "s2", title: "Second listed game", slug: "second-game", start_at: "2026-11-02T10:00:00Z", fee_cents: 1500, currency: "MYR", venue_name: "Court B", city: "Kuala Lumpur", capacity: 10, sport: "Futsal", lat: null, lng: null },
  { id: "s3", title: "Third listed game", slug: "third-game", start_at: "2026-11-03T10:00:00Z", fee_cents: 2500, currency: "MYR", venue_name: "Court C", city: "Kuala Lumpur", capacity: 10, sport: "Futsal", lat: null, lng: null },
  { id: "s4", title: "Fourth listed game", slug: "fourth-game", start_at: "2026-11-04T10:00:00Z", fee_cents: 2500, currency: "MYR", venue_name: "Court D", city: "Kuala Lumpur", capacity: 10, sport: "Futsal", lat: null, lng: null },
];

describe("T103 city landing data", () => {
  it("shows server-provided counts and fee ranges with only the next three sessions", () => {
    const markup = renderToStaticMarkup(
      wrapped(SportSessionSummary, {
        city: "Kuala Lumpur",
        sport: "Futsal",
        summary: citySummary,
        sessions,
      }),
    );

    expect(markup).toContain("4 upcoming public futsal sessions");
    expect(markup).toContain("MYR");
    expect(markup).toContain("5.00");
    expect(markup).toContain("25.00");
    expect(markup).toContain("First listed game");
    expect(markup).toContain("Second listed game");
    expect(markup).toContain("Third listed game");
    expect(markup).not.toContain("Fourth listed game");
  });

  it("keeps an actual empty result clear and free of invented prices", () => {
    const markup = renderToStaticMarkup(
      wrapped(SportSessionSummary, {
        city: "Kuala Lumpur",
        sport: "Futsal",
        summary: { count: 0, priceRanges: [] },
        sessions: [],
      }),
    );

    expect(markup).toContain("No upcoming public futsal sessions");
    expect(markup).not.toContain("MYR");
    expect(markup).not.toContain("RM10");
  });

  it("builds factual FAQ answers from the aggregate and noindexes empty landings", () => {
    const faqs = buildCitySeoFaqs("Futsal", "Kuala Lumpur", citySummary);
    expect(faqs[0]?.a).toContain("4 upcoming public futsal sessions");
    expect(faqs[1]?.a).toContain("MYR");
    expect(buildCitySeoFaqs("Futsal", "Kuala Lumpur", { count: 0, priceRanges: [] })).toEqual([]);

    const emptyHead = buildDataDrivenCityLandingHead({
      path: "/futsal-kuala-lumpur",
      title: "Futsal in Kuala Lumpur | ILWIR SPORTS",
      description: "Browse current public futsal listings and fees in Kuala Lumpur.",
      sport: "Futsal",
      city: "Kuala Lumpur",
      data: { summary: { count: 0, priceRanges: [] }, sessions: [] },
    });
    expect(emptyHead.meta).toContainEqual({ name: "robots", content: "noindex, follow" });

    const populatedHead = buildDataDrivenCityLandingHead({
      path: "/futsal-kuala-lumpur",
      title: "Futsal in Kuala Lumpur | ILWIR SPORTS",
      description: "Browse current public futsal listings and fees in Kuala Lumpur.",
      sport: "Futsal",
      city: "Kuala Lumpur",
      data: { summary: citySummary, sessions },
    });
    expect(populatedHead.meta).not.toContainEqual({ name: "robots", content: "noindex, follow" });
  });

  it("loads live data on each static city landing route", () => {
    const routes = [
      "futsal-kuala-lumpur.tsx",
      "badminton-kuala-lumpur.tsx",
      "football-kuala-lumpur.tsx",
      "football-selangor.tsx",
      "football-johor.tsx",
      "badminton-petaling-jaya.tsx",
      "padel-subang.tsx",
    ];

    for (const route of routes) {
      const source = readFileSync(resolve("src/routes", route), "utf8");
      expect(source, route).toContain("getCitySeoData");
      expect(source, route).toMatch(/loader\s*:/);
      expect(source, route).toContain("LiveSportCityLanding");
      expect(source, route).toContain("buildDataDrivenCityLandingHead");
      expect(source, route).not.toMatch(/RM\s?\d|QR payments|never collide with maghrib/i);
    }

    const cityPage = readFileSync(resolve("src/components/seo/PublicCityPage.tsx"), "utf8");
    const sportLanding = readFileSync(resolve("src/components/seo/SportLanding.tsx"), "utf8");
    expect(cityPage).not.toMatch(/founder-led clubs|prayer-aware|group-chat chaos|Be the founder/i);
    expect(sportLanding).not.toMatch(/prayer-aware|no ego/i);
  });
});
