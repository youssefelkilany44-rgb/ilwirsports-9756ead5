import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import { renderInLocale } from "@/test/support/locale-provider";
import { venueSummarySentences } from "@/lib/venue-summary";

const fixture = vi.hoisted(() => ({
  venue: { id: "venue-1", name: "Venue", city: "Ampang", address: "Venue address" },
  signals: { session_count: 10, favorite_count: 0, recent_session_count: 0, repeat_host_count: 0 },
  upcoming: [{ id: "future-1", title: "Future session", start_at: "2027-01-01T00:00:00Z", joined_count: 0 }],
  past_count: 9,
}));

vi.mock("@tanstack/react-router", async (original) => ({
  ...await original<typeof import("@tanstack/react-router")>(),
  createFileRoute: () => (options: Record<string, unknown>) => ({
    options, useParams: () => ({ slug: "venue" }), useLoaderData: () => fixture,
  }),
  Link: ({ children, "data-testid": testId }: { children: React.ReactNode; "data-testid"?: string }) => <span data-testid={testId}>{children}</span>,
}));
vi.mock("@tanstack/react-start", async (original) => ({
  ...await original<typeof import("@tanstack/react-start")>(), useServerFn: () => vi.fn(),
}));
vi.mock("@tanstack/react-query", async (original) => ({
  ...await original<typeof import("@tanstack/react-query")>(), useQuery: () => ({ data: fixture, isLoading: false }),
}));
vi.mock("@/lib/venues.functions", () => ({ getVenueProfileBySlugFn: vi.fn() }));
vi.mock("@/lib/seo-public.functions", () => ({ isSubstantialVenue: () => true }));
vi.mock("@/lib/venue-summary", async (original) => {
  const actual = await original<typeof import("@/lib/venue-summary")>();
  return { ...actual, venueSummarySentences: vi.fn(actual.venueSummarySentences) };
});
vi.mock("@/components/navigation/BackButton", () => ({ BackButton: () => null }));
vi.mock("@/components/RouteErrorFallback", () => ({ RouteErrorFallback: () => null }));
vi.mock("@/lib/venue-badge-analytics", () => ({ trackVenueBadgeView: vi.fn(), trackVenueBadgeClick: vi.fn() }));

import { Route } from "@/routes/venues.$slug";

afterEach(() => { cleanup(); vi.clearAllMocks(); });

function renderPage() {
  const Page = Route.options.component;
  if (!Page || typeof Page !== "function") throw new Error("Missing venue page");
  renderInLocale(<Page />, "en");
}

describe("Venue profile session counts", () => {
  it("counts the single rendered upcoming session, not the ten total sessions, in About", () => {
    renderPage();
    expect(vi.mocked(venueSummarySentences).mock.calls[0]?.[0].sessionCount).toBe(1);
    expect(screen.getAllByTestId("venue-profile-session-row")).toHaveLength(1);
  });

  it("keeps the nine past sessions as the hosted count", () => {
    renderPage();
    expect(Number.parseInt(screen.getByTestId("venue-profile-trust-line").textContent ?? "", 10)).toBe(9);
  });

  it("keeps all ten sessions as the total chip count", () => {
    renderPage();
    expect(Number.parseInt(screen.getByLabelText("Venue social proof").textContent ?? "", 10)).toBe(10);
  });
});