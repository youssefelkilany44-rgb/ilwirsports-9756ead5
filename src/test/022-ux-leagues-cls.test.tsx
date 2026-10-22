/**
 * T080 — `/leagues` CLS 0.222 → < 0.1 (PD D11-F1a).
 *
 * Phase D's own words for the cause: "Five league cards shift as their
 * badge/stat rows resolve after the first paint. Fix: reserve the card height
 * (or render the skeleton with the final dimensions) before the data lands."
 *
 * Neither half of that prescription was actually in place, which is what this
 * test pins:
 *
 *  1. The skeleton was `h-[88px]`. A real card is `p-4` (32) + a name of one
 *     or two lines (24/48) + the sport row (18.5) + the format badge (23.5) =
 *     **94-122 px**. So every card GREW by 6-34 px when the data landed, five
 *     times over. The skeleton was a guess, not the final dimension.
 *  2. The card had no height reservation at all, so its height was a function
 *     of how many lines the league name happened to wrap to.
 *  3. The tier tab row only rendered once the data had resolved, so the whole
 *     list jumped down by its height on arrival.
 *
 * happy-dom has no layout engine, so CLS cannot be measured here — that number
 * stays a Phase D browser measurement on a published SHA. What IS testable is
 * the structural precondition the report asked for: a reserved dimension that
 * the async content cannot move. That is what these assertions check, and they
 * read real DOM properties (`element.style.minHeight` / `.height`), not class
 * names that happen to look right.
 *
 * Signed-out on purpose: the Phase D trace was taken without a session, where
 * `useOrganizerCapability`'s query is disabled and the create slot renders
 * deterministically. (The signed-in organizer path swaps that slot from a
 * ~122 px explainer to a ~36 px pill — recorded as an owner observation in
 * lanes/ux.md, because the file that owns it belongs to no lane.)
 */
import { describe, it, expect, vi } from "vitest";
import { renderInProbe } from "./support/route-scan";
import { Route as LeaguesRoute } from "@/routes/leagues.index";

/** Resolves the leagues query on demand so the loading state can be observed. */
const gate = vi.hoisted(() => ({
  resolve: null as null | ((value: unknown) => void),
}));

const row = (id: string, name: string, format: string, club: unknown) => ({
  id,
  slug: id,
  name,
  sport: "Futsal",
  city: "Kuala Lumpur",
  status: "active",
  logo_url: null,
  format,
  club,
});

const LONG_NAME =
  "Kuala Lumpur Sunday Night Futsal Community League and Open Cup Championship 2026";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({
      select: () => ({
        order: () => ({
          limit: () =>
            new Promise((resolve) => {
              gate.resolve = resolve;
            }),
        }),
      }),
    }),
  },
}));
// Guests cannot organize, so the capability query stays disabled and the create
// slot renders the explainer immediately — the same state the Phase D trace saw.
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: null }) }));
vi.mock("@/lib/organizer.functions", () => ({ getMyOrganizerCapability: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({
  useServerFn: () => vi.fn(),
  createServerFn: () => vi.fn(),
}));

// `createFileRoute` hands back the route object, and the component lives under
// `.options`, not on the route itself.
const Leagues = LeaguesRoute.options.component as unknown as () => React.ReactElement;

function minHeightOf(el: Element | null): string {
  return (el as HTMLElement | null)?.style.minHeight ?? "";
}

describe("T080 /leagues CLS — reserved dimensions (PD D11-F1a)", () => {
  it("renders the skeleton with the card's final height, not a guess", async () => {
    const { rendered } = await renderInProbe(<Leagues />);
    const skeletons = rendered.container.querySelectorAll('[data-testid="league-skeleton"]');

    // Four rows, as before — the count was never the problem.
    expect(skeletons.length).toBe(4);
    for (const s of skeletons) {
      expect(minHeightOf(s), "skeleton row must carry an explicit height").not.toBe("");
    }
  });

  it("reserves the tier tab row while the list is still loading", async () => {
    const { rendered } = await renderInProbe(<Leagues />);
    // The tab row used to not exist at all until the data resolved, which moved
    // the entire list down by its own height.
    expect(rendered.container.querySelector('[data-testid="league-tab-placeholder"]')).not.toBeNull();
  });

  it("reserves the same card height whatever the league name wraps to", async () => {
    const { rendered } = await renderInProbe(<Leagues />);
    gate.resolve!({
      data: [
        row("l1", "ILWIR Sunday League", "team", null),
        row("l2", LONG_NAME, "flex_singles", {
          id: "c1",
          name: "KL Futsal Collective",
          logo_url: "https://example.test/logo.png",
          listing_kind: "community",
        }),
      ],
      error: null,
    });
    await vi.waitFor(() =>
      expect(rendered.container.querySelectorAll('[data-testid="league-card"]').length).toBe(2),
    );

    const cards = Array.from(rendered.container.querySelectorAll('[data-testid="league-card"]'));
    const heights = cards.map((c) => minHeightOf(c));

    // A one-line name and a two-line name must occupy the same box, or the
    // badge/stat rows move when the data lands — the measured shift.
    expect(heights[0]).not.toBe("");
    expect(heights[1]).not.toBe("");
    expect(new Set(heights).size, "every card reserves one identical height").toBe(1);
  });

  it("reserves two lines for the name so a short title cannot shrink the card", async () => {
    const { rendered } = await renderInProbe(<Leagues />);
    gate.resolve!({
      data: [row("l1", "ILWIR Sunday League", "team", null)],
      error: null,
    });
    await vi.waitFor(() =>
      expect(rendered.container.querySelectorAll('[data-testid="league-card"]').length).toBe(1),
    );

    const name = rendered.container.querySelector('[data-testid="league-name"]');
    expect(minHeightOf(name), "the name block reserves both of its clamped lines").not.toBe("");
  });

  it("makes the skeleton and the card agree on that height", async () => {
    const loading = await renderInProbe(<Leagues />);
    const skeletonHeight = minHeightOf(
      loading.rendered.container.querySelector('[data-testid="league-skeleton"]'),
    );

    const loaded = await renderInProbe(<Leagues />);
    gate.resolve!({
      data: [row("l1", "ILWIR Sunday League", "team", null)],
      error: null,
    });
    await vi.waitFor(() =>
      expect(loaded.rendered.container.querySelectorAll('[data-testid="league-card"]').length).toBe(1),
    );
    const cardHeight = minHeightOf(
      loaded.rendered.container.querySelector('[data-testid="league-card"]'),
    );

    // The report asked for "the skeleton with the final dimensions". If these
    // two numbers ever drift apart, the cards shift again on arrival.
    expect(skeletonHeight).not.toBe("");
    expect(cardHeight).toBe(skeletonHeight);
  });

  it("keeps the badge and status rows inside the reserved box", async () => {
    const { rendered } = await renderInProbe(<Leagues />);
    gate.resolve!({
      data: [
        row("l1", "ILWIR Sunday League", "team", null),
        row("l2", LONG_NAME, "flex_singles", null),
      ],
      error: null,
    });
    await vi.waitFor(() =>
      expect(rendered.container.querySelectorAll('[data-testid="league-card"]').length).toBe(2),
    );

    for (const card of rendered.container.querySelectorAll('[data-testid="league-card"]')) {
      // The rows Phase D saw resolve late are the format badge and the status
      // pill. Both must be descendants of the element that carries the
      // reservation — that is what stops them moving anything.
      expect(card.querySelector('[data-testid="league-format-badge"]')).not.toBeNull();
      expect(card.querySelector('[data-testid="league-status-pill"]')).not.toBeNull();
      expect(minHeightOf(card)).not.toBe("");
    }
  });
});
