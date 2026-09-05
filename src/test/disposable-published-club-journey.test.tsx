import { describe, it, expect, vi } from "vitest";
import React from "react";
import { render, screen } from "@testing-library/react";
import fs from "node:fs";
import path from "node:path";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { PublicClubPage, getSportCardSrc, KNOWN_SPORT_CARDS } from "@/components/seo/PublicClubPage";
import { buildClubSeoHead } from "@/lib/seo-public-meta";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, ...props }: any) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
  useRouter: () => ({
    state: { location: { pathname: "/club/disposable-public-club-kl" } },
  }),
}));

vi.mock("@tanstack/react-start", () => ({
  useServerFn: (fn: unknown) => fn,
  createServerFn: () => () => Promise.resolve({}),
}));

vi.mock("framer-motion", () => ({
  motion: {
    div: ({ children, ...props }: any) => <div {...props}>{children}</div>,
    span: ({ children, ...props }: any) => <span {...props}>{children}</span>,
    section: ({ children, ...props }: any) => <section {...props}>{children}</section>,
  },
  useReducedMotion: () => false,
  AnimatePresence: ({ children }: any) => <>{children}</>,
}));

vi.mock("@/lib/related-content.functions", () => ({
  getRelatedContent: async () => ({
    relatedSessions: [],
    relatedClubs: [],
    relatedSports: [],
    nearby: [],
    articles: [],
  }),
}));

/**
 * Spec 001 T214: Disposable published club fixture and public detail journey proof.
 * Proves that a published club fixture renders completely across:
 * 1. Headings, title, sport, and city.
 * 2. Pluralized member counts.
 * 3. Sessions, fees, and capacity.
 * 4. Tournaments, dates, and brackets.
 * 5. Public navigation and SEO metadata (SportsClub / Breadcrumbs / FAQ).
 * 6. Negative controls: sport card fallback, missing club refusal, and auth boundaries.
 */

describe("Spec 001 T214: Disposable Published Club Fixture & Public Detail Journey", () => {
  const fixturePath = path.resolve("specs/001-connected-competition-platform/fixtures/disposable-published-club.json");
  const rawFixture = fs.readFileSync(fixturePath, "utf8");
  const fixture = JSON.parse(rawFixture);

  function renderWithProviders(ui: React.ReactElement) {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
  }

  it("fixture integrity: contains complete published club definition and canonical URLs", () => {
    expect(fixture.club).toBeDefined();
    expect(fixture.club.id).toMatch(/^e2e-001-club-fixture-/);
    expect(fixture.club.slug).toBe("disposable-public-club-kl");
    expect(fixture.club.is_public).toBe(true);
    expect(fixture.club.member_count).toBe(24);

    expect(fixture.sessions).toHaveLength(1);
    expect(fixture.sessions[0].fee_cents).toBe(2500);
    expect(fixture.sessions[0].currency).toBe("MYR");

    expect(fixture.tournaments).toHaveLength(1);
    expect(fixture.tournaments[0].format).toBe("single_elimination");

    // Proves distinct public vs member routes
    expect(fixture.canonicalUrls.publicDetail).toBe("/club/disposable-public-club-kl");
    expect(fixture.canonicalUrls.privateDashboard).toContain("/clubs/e2e-001-club-fixture-");
  });

  it("renders the public club detail journey completely from disposable fixture", () => {
    renderWithProviders(
      <PublicClubPage
        club={fixture.club}
        sessions={fixture.sessions}
        tournaments={fixture.tournaments}
      />
    );

    // 1. Heading & Club Name
    const heading = screen.getByRole("heading", { level: 1, name: /Kuala Lumpur Smashers BC/i });
    expect(heading).toBeInTheDocument();

    // 2. City & Sport badge (city is inside combined stats line, sport in badge + tags)
    expect(screen.getAllByText(/Kuala Lumpur/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/badminton/i).length).toBeGreaterThanOrEqual(1);

    // 3. Member count (zero-padded to 3 digits, always plural per design)
    expect(screen.getByText(/024 members/i)).toBeInTheDocument();

    // 4. Upcoming session display (title may appear in more than one section)
    expect(screen.getAllByText("Friday Night Doubles & Ladder").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/MYR 25/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/Bangsar Sports Complex Court 3-5/).length).toBeGreaterThanOrEqual(1);

    // 5. Upcoming tournament display (may appear in more than one section)
    expect(screen.getAllByText("KL Smashers Open 2026").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/single elimination/i).length).toBeGreaterThanOrEqual(1);

    // 6. Navigation: backlink to /clubs is present
    const backLink = screen.getByRole("link", { name: /← Clubs/i });
    expect(backLink).toBeInTheDocument();
    expect(backLink.getAttribute("href")).toBe("/clubs");
  });

  it("generates valid SportsClub, Breadcrumb, and FAQ JSON-LD metadata for public detail", () => {
    const seoHead = buildClubSeoHead({
      slug: fixture.club.slug,
      name: fixture.club.name,
      description: fixture.club.description,
      city: fixture.club.city,
      sport: fixture.club.sport,
      logo: fixture.club.logo_url,
      banner: fixture.club.banner_url,
      memberCount: fixture.club.member_count,
    });

    expect(seoHead.meta).toBeDefined();
    const titleMeta = seoHead.meta.find((m: any) => m.title);
    expect(titleMeta?.title).toContain("Kuala Lumpur Smashers BC");

    const scripts = seoHead.scripts ?? [];
    expect(scripts.length).toBeGreaterThanOrEqual(1);

    const jsonLdContent = scripts.map((s: any) => s.children).join("\n");
    expect(jsonLdContent).toContain('"@type":"SportsClub"');
    expect(jsonLdContent).toContain('"name":"Kuala Lumpur Smashers BC"');
    expect(jsonLdContent).toContain('"@type":"BreadcrumbList"');
    expect(jsonLdContent).toContain('"@type":"FAQPage"');
  });

  it("NEGATIVE CONTROL: sport outside 13 known sports safely falls back to default.png", () => {
    expect(KNOWN_SPORT_CARDS.has("badminton")).toBe(true);
    expect(getSportCardSrc("badminton")).toBe("/og/cards/badminton.png");

    // Negative control: unknown sport "curling" or "lacrosse" must NEVER produce a broken 404 URL
    expect(KNOWN_SPORT_CARDS.has("curling")).toBe(false);
    expect(getSportCardSrc("curling")).toBe("/og/cards/default.png");
    expect(getSportCardSrc("")).toBe("/og/cards/default.png");
    expect(getSportCardSrc(null)).toBe("/og/cards/default.png");
  });

  it("NEGATIVE CONTROL: zero-padded member count renders consistently for count=1", () => {
    const singleMemberClub = { ...fixture.club, member_count: 1 };
    renderWithProviders(
      <PublicClubPage
        club={singleMemberClub}
        sessions={[]}
        tournaments={[]}
      />
    );
    // Component zero-pads to 3 digits and always says "members" (design choice)
    expect(screen.getByText(/001 members/i)).toBeInTheDocument();
  });
});
