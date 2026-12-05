/**
 * Spec 015 T081 / FR-E02+FR-E04 — honest signals, no fabricated social proof.
 *
 * - Membership: editorial "Recommended", roadmap chips, and pricing claims
 *   verified against MEMBERSHIP_PRICING arithmetic.
 * - Badges: best-seller needs a real sales floor (helper behavior + server
 *   and cron-SQL gates pinned; the PGlite harness proves the SQL).
 * - Copy: unbacked popularity lines are gone from i18n and their usages.
 * - Reviews: zero reviews render an invitation, never a zero score.
 */
import { describe, expect, it, vi, afterEach } from "vitest";
import { screen, cleanup } from "@testing-library/react";
import React from "react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  DEFAULT_MIN_BADGE_PAID_UNITS,
  meetsBestSellerThreshold,
} from "@/lib/store-badges";
import { MEMBERSHIP_PRICING } from "@/lib/membership-perks";
import { RatingSummary } from "@/components/store/ProductDetail";
import { renderInLocale } from "./support/locale-provider";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, ...rest }: any) => (
    <a {...rest}>
      {children}
    </a>
  ),
}));

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const MEMBERSHIP = read("src/routes/membership.tsx");
const I18N = read("src/lib/i18n.tsx");
const BADGES_SERVER = read("src/lib/store-badges.server.ts");
const BADGE_MIGRATION = read("supabase/migrations/20261003109000_badge_min_units.sql");
const STOREFRONT = read("src/components/store/Storefront.tsx");
const PDP = read("src/components/store/ProductDetail.tsx");

afterEach(() => {
  cleanup();
});

describe("T081 membership — recommendation, roadmap, arithmetic", () => {
  it("labels the featured tier Recommended, never MOST POPULAR", () => {
    expect(MEMBERSHIP).not.toContain("MOST POPULAR");
    expect(MEMBERSHIP).toContain("hk.recommended");
  });

  // Disposition (021 T049, owner decision 2026-10-19): unbuilt perks read "Coming soon" everywhere. The T081 "On the
  // roadmap" chip is retired. Both membership surfaces render the single shared PerkComingSoonBadge, so the page
  // carries no roadmap wording and no inline unbuilt copy of its own.
  it("marks unbuilt perks Coming soon through the shared badge (both surfaces), never On the roadmap", () => {
    expect(MEMBERSHIP).not.toMatch(/On the roadmap/);
    const badges = MEMBERSHIP.match(/<PerkComingSoonBadge/g) ?? [];
    expect(badges.length).toBeGreaterThanOrEqual(2);
    expect(MEMBERSHIP).toMatch(/import \{ PerkComingSoonBadge \} from "@\/components\/membership\/PerkAvailability"/);
  });

  it("the 2-months-free yearly claim matches pricing arithmetic", () => {
    for (const tier of ["plus", "pro", "elite"] as const) {
      const { monthly, yearly } = MEMBERSHIP_PRICING[tier];
      expect(yearly, tier).toBe(monthly * 10);
    }
  });
});

describe("T081 best-seller floor — helper, server, cron SQL", () => {
  it("meetsBestSellerThreshold defaults to 10 and fails closed on unknowns", () => {
    expect(DEFAULT_MIN_BADGE_PAID_UNITS).toBe(10);
    expect(meetsBestSellerThreshold(10)).toBe(true);
    expect(meetsBestSellerThreshold(9)).toBe(false);
    expect(meetsBestSellerThreshold(null)).toBe(false);
    expect(meetsBestSellerThreshold(undefined)).toBe(false);
    expect(meetsBestSellerThreshold(NaN)).toBe(false);
    expect(meetsBestSellerThreshold(5, 5)).toBe(true);
  });

  it("popularity truth lives in the cron function; the server shows no badge when the cache is stale", () => {
    expect(BADGES_SERVER).toContain("showing no popularity badge");
    const v2 = readFileSync(
      resolve(process.cwd(), "supabase/migrations/20261205190000_badge_popularity_v2_distinct_buyers.sql"),
      "utf8",
    );
    expect(v2).toContain("min_badge_paid_units");
    expect(v2).toContain("_buyers >= _min_paid".replace("_buyers", "a.buyers"));
  });

  it("the cron refresh gates on the same setting with a safe default", () => {
    expect(BADGE_MIGRATION).toContain("min_badge_paid_units");
    expect(BADGE_MIGRATION).toContain("WHERE qty >= _min_units");
    expect(BADGE_MIGRATION).toContain("to_regclass('public.store_settings')");
  });
});

describe("T081 unbacked copy removed (keys + usages)", () => {
  it("deletes the most-players and numbered-pieces keys", () => {
    expect(I18N).not.toContain("store.pdp.psych.signalJersey");
    expect(I18N).not.toContain("store.hero.numberedPieces");
    // Neighbouring honest keys survive the deletion.
    expect(I18N).toContain("store.pdp.psych.default");
    expect(I18N).toContain("store.hero.limitedDropClosesSoon");
  });

  it("points the jersey psych line at the brand fallback", () => {
    expect(PDP).toContain('"signal-jersey"');
    const block = PDP.slice(PDP.indexOf('"signal-jersey"'), PDP.indexOf('"signal-jersey"') + 400);
    expect(block).toContain('lineKey: "store.pdp.psych.default"');
  });

  it("renders the drop sub-line only from real section data", () => {
    expect(STOREFRONT).not.toContain("numberedPieces");
    expect(STOREFRONT).toContain("{sub && ");
  });
});

describe("T081 zero reviews invite, never display a zero", () => {
  // Disposition (021 T011/T012): useI18n now needs the request-owned LocaleStoreProvider, so the render goes through
  // renderInLocale. The assertions are unchanged.
  it("renders the be-first prompt with no stars and no zero", () => {
    renderInLocale(<RatingSummary reviews={[]} productSlug="tee" source="live" />, "en");
    expect(screen.getByText(/be the first/i)).toBeDefined();
    expect(document.body.textContent).not.toMatch(/0(\.0)?\s*(reviews|stars)/i);
  });

  it("renders the real average and count when reviews exist", () => {
    renderInLocale(
      <RatingSummary
        reviews={[
          { user_id: "a", rating: 5 } as any,
          { user_id: "b", rating: 3 } as any,
        ]}
        productSlug="tee"
        source="live"
      />,
      "en",
    );
    expect(screen.getByText("4.0")).toBeDefined();
    expect(document.body.textContent).toMatch(/2/);
  });
});
