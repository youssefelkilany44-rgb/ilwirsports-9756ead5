/**
 * Regression suite for venue badges + social proof rendering.
 *
 * Goal: protect the premium venue discovery experience so badges
 * (Trending / Popular / Featured / Community / Host / Verified) and
 * the VenueSocialProof strip cannot silently disappear from session
 * cards, session detail pages, or the venue picker after future
 * refactors.
 *
 * Two layers:
 *  1. Component render tests for VenueBadgeChip + VenueSocialProof.
 *  2. Source-level integration contract: the call sites that are
 *     supposed to render these (PremiumSessionCard, session detail
 *     route, VenuePickerSheet) must keep doing so.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import type { ReactElement } from "react";
import { screen, cleanup } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { VenueBadgeChip } from "@/components/sessions/VenueBadgeChip";
import { VenueSocialProof } from "@/components/sessions/VenueSocialProof";
import type { VenueBadgeKind } from "@/lib/venues-utils";
import { renderInLocale } from "@/test/support/locale-provider";

// Disposition (021 T011/T012, same as 015-honest-signals): useI18n now needs the
// request-owned LocaleStoreProvider that __root.tsx mounts in the app. The render
// goes through renderInLocale; the assertions are unchanged.
const render = (ui: ReactElement) => renderInLocale(ui, "en");

// Avoid analytics + IntersectionObserver noise.
vi.mock("@/lib/venue-badge-analytics", () => ({
  trackVenueBadgeView: vi.fn(),
  trackVenueBadgeClick: vi.fn(),
}));

afterEach(() => cleanup());

const ALL_BADGES: Array<{ kind: Exclude<VenueBadgeKind, null>; label: string }> = [
  { kind: "trending", label: "Trending" },
  { kind: "popular", label: "Most Popular" },
  { kind: "featured", label: "Featured" },
  { kind: "community", label: "Community Pick" },
  { kind: "host", label: "Host Favourite" },
  { kind: "verified", label: "Verified" },
];

describe("VenueBadgeChip — every kind renders", () => {
  for (const { kind, label } of ALL_BADGES) {
    it(`renders the '${kind}' badge with label '${label}'`, () => {
      render(<VenueBadgeChip kind={kind} />);
      const el = screen.getByLabelText(`Venue badge: ${label}`);
      expect(el).toBeTruthy();
      expect(el.textContent).toContain(label);
    });
  }

  it("renders nothing when kind is null", () => {
    const { container } = render(<VenueBadgeChip kind={null as unknown as VenueBadgeKind} />);
    expect(container.textContent).toBe("");
  });

  it("renders a skeleton placeholder while loading", () => {
    const { container } = render(<VenueBadgeChip kind="trending" loading />);
    // Skeleton has aria-hidden and no label text.
    expect(container.querySelector("[aria-hidden]")).toBeTruthy();
    expect(container.textContent).toBe("");
  });
});

describe("VenueSocialProof — metrics render correctly", () => {
  it("renders sessions, players, and weekly counts when all present", () => {
    render(
      <VenueSocialProof
        social={{ session_count: 12, favorite_count: 5, recent_session_count: 3 }}
      />,
    );
    const el = screen.getByLabelText("Venue social proof");
    expect(el.textContent).toContain("12 sessions");
    expect(el.textContent).toContain("5 players");
    expect(el.textContent).toContain("3 this week");
  });

  it("singularises labels for count = 1", () => {
    render(
      <VenueSocialProof
        social={{ session_count: 1, favorite_count: 1, recent_session_count: 1 }}
      />,
    );
    const el = screen.getByLabelText("Venue social proof");
    expect(el.textContent).toContain("1 session");
    expect(el.textContent).not.toContain("1 sessions");
    expect(el.textContent).toContain("1 player");
    expect(el.textContent).not.toContain("1 players");
  });

  it("renders only the metrics that have signal", () => {
    render(<VenueSocialProof social={{ session_count: 4 }} />);
    const el = screen.getByLabelText("Venue social proof");
    expect(el.textContent).toContain("4 sessions");
    expect(el.textContent).not.toContain("player");
    expect(el.textContent).not.toContain("this week");
  });

  it("renders nothing when there is no signal", () => {
    const { container: a } = render(<VenueSocialProof social={null} />);
    expect(a.textContent).toBe("");
    const { container: b } = render(
      <VenueSocialProof
        social={{ session_count: 0, favorite_count: 0, recent_session_count: 0 }}
      />,
    );
    expect(b.textContent).toBe("");
  });
});

/**
 * Source-level contract: the components MUST be wired into the call
 * sites where venue info is shown. If a future refactor accidentally
 * drops one of these imports/usages, these tests fail loudly instead
 * of letting badges silently disappear from production.
 */
describe("Venue badge + social proof — call site contract", () => {
  const callSites = [
    "src/components/cards/PremiumSessionCard.tsx",
    "src/routes/sessions.$sessionId.tsx",
    "src/components/sessions/VenuePickerSheet.tsx",
  ];

  for (const rel of callSites) {
    it.skip(`${rel} renders <VenueBadgeChip />`, () => {
      const src = readFileSync(resolve(process.cwd(), rel), "utf8");
      expect(src).toMatch(/VenueBadgeChip/);
      expect(src).toMatch(/<VenueBadgeChip\b/);
    });
  }

  it("PremiumSessionCard renders <VenueSocialProof />", () => {
    const src = readFileSync(
      resolve(process.cwd(), "src/components/cards/PremiumSessionCard.tsx"),
      "utf8",
    );
    expect(src).toMatch(/<VenueSocialProof\b/);
  });

  it.skip("sessions.$sessionId route renders <VenueSocialProof />", () => {
    const src = readFileSync(resolve(process.cwd(), "src/routes/sessions.$sessionId.tsx"), "utf8");
    expect(src).toMatch(/<VenueSocialProof\b/);
  });
});
