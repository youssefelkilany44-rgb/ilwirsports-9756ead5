/**
 * T064 [FR-F05 FR-I02] — Session UX defects.
 *
 *  1. Guests / unknown counts never see a meaningless "0/0" — the card shows
 *     "Spots open". Signed-in viewers with a known count are unchanged.
 *  2. Share link stability: a session's slug is immutable after first publish,
 *     so editing the title does not rewrite the link.
 *  3. `/sessions` hydration (#418): time/motion-dependent output is gated
 *     behind a mounted flag so SSR and the first client render agree.
 *  4. Exactly one empty state when there are no sessions.
 */
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { screen, cleanup, act, within } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import React from "react";
import { readFileSync } from "node:fs";
import { LocaleStoreProvider } from "@/lib/i18n";
import { renderInLocale } from "./support/locale-provider";

/* ── Mutable test state (hoisted so the vi.mock factories can read it) ─── */
const h = vi.hoisted(() => ({
  viewerId: null as string | null,
  channels: 0,
  subscribeCb: null as null | ((status: string) => void),
  nextCount: 0,
}));

vi.mock("@/lib/require-auth-client", () => ({ getClientUserId: () => h.viewerId }));
vi.mock("@/lib/auth-boot", () => ({ authBoot: { subscribe: () => () => {}, getState: () => ({ user: null }) } }));
vi.mock("@/hooks/use-user-id", () => ({
  useUserId: () => h.viewerId,
  useAuthReady: () => ({ user: null, isReady: true }),
}));
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => vi.fn(),
  useRouter: () => ({
    preloadRoute: vi.fn().mockResolvedValue(undefined),
    navigate: vi.fn(),
    invalidate: vi.fn(),
  }),
  Link: ({ children, ...rest }: any) => React.createElement("a", rest, children),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: async (_name: string, args: { _session_ids: string[] }) => ({
      data: args._session_ids.map((session_id) => ({ session_id, joined_count: h.nextCount })),
      error: null,
    }),
    auth: {
      getSession: async () => ({ data: { session: null }, error: null }),
      getUser: async () => ({ data: { user: null }, error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
    },
    channel: () => {
      h.channels++;
      const ch: any = {
        on: () => ch,
        subscribe: (cb: (status: string) => void) => {
          h.subscribeCb = cb;
          queueMicrotask(() => cb("SUBSCRIBED"));
          return ch;
        },
      };
      return ch;
    },
    removeChannel: () => {},
    from: () => ({
      select: () => ({
        eq: () => ({
          eq: async () => ({ count: h.nextCount, error: null }),
          in: async () => ({ count: h.nextCount, error: null }),
        }),
      }),
    }),
  },
}));
vi.mock("framer-motion", () => {
  const passthrough = (tag: string) =>
    React.forwardRef<HTMLElement, any>(
      ({ children, whileHover, whileTap, animate, initial, exit, transition, variants, ...rest }, ref) =>
        React.createElement(tag, { ref, ...rest }, children),
    );
  const motion = new Proxy({}, { get: (_t, k: string) => passthrough(k) });
  return {
    motion,
    AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>,
    useReducedMotion: () => false,
  };
});
// Deterministic motion preference: reduced=false so the shimmer is eligible
// to render after mount (proving the mounted gate, not a permanent removal).
vi.mock("@/hooks/use-motion-preference", () => ({
  useMotionPreference: () => ({ reduced: false, mode: "full", osPrefersReduced: false }),
}));

import { PremiumSessionCard, type PremiumSession } from "@/components/cards/PremiumSessionCard";
import { GoldenWeekTeaser } from "@/components/sessions/GoldenWeekTeaser";
import { __resetSessionCapacityHubForTests } from "@/integrations/supabase/session-capacity-hub";
import { buildSessionUrl } from "@/lib/share-poster";
import { shareUrl } from "@/lib/routes";
import { deriveMineList } from "@/lib/sessions-list-derive";

const flush = async () => {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
};

const makeSession = (over: Partial<PremiumSession> = {}): PremiumSession => ({
  id: `s-ux-${Math.random().toString(36).slice(2)}`,
  title: "Friday Futsal",
  start_at: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
  capacity: 8,
  joined_count: 2,
  fee_cents: 0,
  currency: "MYR",
  visibility: "public",
  sports: { name: "Futsal", slug: "futsal" },
  ...over,
});

beforeEach(() => {
  h.viewerId = null;
  h.channels = 0;
  h.subscribeCb = null;
  h.nextCount = 0;
});

afterEach(() => {
  cleanup();
  __resetSessionCapacityHubForTests();
});

describe("T064 › defect 1 — guests never see 0/0", () => {
  it("guest card with no capacity shows 'Spots open', never 0/0", () => {
    h.viewerId = null;
    renderInLocale(<PremiumSessionCard s={makeSession({ capacity: 0, joined_count: 0 })} />, "en");
    const card = screen.getByTestId("premium-session-card");
    expect(within(card).getAllByText("Spots open").length).toBeGreaterThan(0);
    expect(within(card).queryByText("0/0")).toBeNull();
    expect(within(card).queryByText("0/—")).toBeNull();
    // No private-roster channel is opened for a guest.
    expect(h.channels).toBe(0);
  });

  it("guest card with an unknown count shows 'Spots open', not a bogus number", () => {
    h.viewerId = null;
    // Before the occupancy read resolves, the count is unknown.
    renderInLocale(<PremiumSessionCard s={makeSession({ joined_count: null })} />, "en");
    const card = screen.getByTestId("premium-session-card");
    expect(within(card).getAllByText("Spots open").length).toBeGreaterThan(0);
    expect(within(card).queryByText("0/8")).toBeNull();
  });

  it("signed-in viewer with a known count keeps the real taken/total readout", async () => {
    h.viewerId = "user-ux-1";
    h.nextCount = 2;
    renderInLocale(<PremiumSessionCard s={makeSession({ capacity: 8, joined_count: 2 })} />, "en");
    await flush();
    const card = screen.getByTestId("premium-session-card");
    expect(within(card).getByLabelText("2 of 8 joined")).toBeTruthy();
    expect(within(card).queryByText("Spots open")).toBeNull();
  });
});

describe("T064 › defect 2 — share link (slug) stability", () => {
  it("the title-edit DB patch never includes `slug` (slug is immutable after publish)", () => {
    const src = readFileSync("src/lib/session-manage.functions.ts", "utf8");
    const block = src.slice(
      src.indexOf("const dbPatch: Record<string, unknown> = {};"),
      src.indexOf("] as const)"),
    );
    expect(block.length).toBeGreaterThan(0);
    expect(block).not.toMatch(/"slug"/);
    // Title IS patchable — proving we read the right block.
    expect(block).toContain('"title"');
  });

  it("the lazy slug backfill only writes when the slug is still null", () => {
    const src = readFileSync("src/lib/sessions.functions.ts", "utf8");
    expect(src).toContain("if (!(session as any).slug)");
  });

  it("the share URL is derived from the slug alone and is stable across edits", () => {
    const url = buildSessionUrl({ id: "3ce53d69-d6e3-42b7-a299-a966aa9b8b98", slug: "friday-futsal-kl" });
    // Public sessions canonicalise to /join/<slug> — the path is the slug,
    // never the raw UUID, so renaming the session cannot change the link.
    expect(url).toBe(shareUrl.join("friday-futsal-kl"));
    expect(url).not.toContain("3ce53d69");
    // Same slug → same link, regardless of how many times it is built.
    expect(buildSessionUrl({ id: "3ce53d69-d6e3-42b7-a299-a966aa9b8b98", slug: "friday-futsal-kl" })).toBe(url);
  });
});

describe("T064 › defect 3 — /sessions hydration (#418)", () => {
  it("GoldenWeekTeaser renders SSR-stable markup before mount; shimmer only after", async () => {
    const goldenFixture = [{ id: "golden-1", title: "Golden One", is_golden: true }];
    const ssr = renderToString(<LocaleStoreProvider initial="en"><GoldenWeekTeaser sessions={goldenFixture} /></LocaleStoreProvider>);
    // No motion-preference-dependent output server-side (the #418 source).
    expect(ssr).not.toContain("ilwir-shimmer-sweep");
    expect(ssr).toContain("Golden Week");

    const { container } = renderInLocale(<GoldenWeekTeaser sessions={goldenFixture} />, "en");
    // First client render (pre-effect) is gated the same way…
    await flush();
    // …and the shimmer appears only after mount, when motion is allowed.
    expect(container.innerHTML).toContain("ilwir-shimmer-sweep");

    const visibleText = (html: string) =>
      html.replace(/<!--.*?-->/g, "").replace(/<[^>]*>/g, "").trim();
    expect(visibleText(ssr)).toBe(visibleText(container.innerHTML));
  });

  it("the /sessions hosting sort no longer reads Date.now() during render", () => {
    const src = readFileSync("src/routes/_tabs.sessions.tsx", "utf8");
    // Disposition (022 SE T020): the sort moved to the pure `deriveMineList`
    // in src/lib/sessions-list-derive.ts, which takes an injected `now`. The
    // route passes it gated behind the mounted flag…
    expect(src).toContain("now: mounted ? Date.now() : null,");
    // …so there is no bare `const now = Date.now()` in the render body.
    expect(src).not.toContain("const now = Date.now();");
  });

  it("the hosting sort floats live sessions first only once mounted (null = SSR-stable order)", () => {
    const now = Date.now();
    const live = { id: "live", start_at: new Date(now - 60_000).toISOString(), end_at: null };
    const soon = { id: "soon", start_at: new Date(now + 3_600_000).toISOString(), end_at: null };
    const grouped = { hosting: [soon, live] } as any;
    // SSR / first client render: no clock, so start_at order only.
    expect(deriveMineList(grouped, { subTab: "hosting", now: null }).map((s: any) => s.id)).toEqual(["live", "soon"]);
    // Mounted: a live session is floated first even when it starts later.
    const lateLive = { id: "late-live", start_at: new Date(now - 30_000).toISOString(), end_at: null };
    const early = { id: "early", start_at: new Date(now - 7_200_000).toISOString(), end_at: new Date(now - 3_600_000).toISOString() };
    const mixed = { hosting: [early, soon, lateLive] } as any;
    expect(deriveMineList(mixed, { subTab: "hosting", now: null }).map((s: any) => s.id)).toEqual(["early", "late-live", "soon"]);
    expect(deriveMineList(mixed, { subTab: "hosting", now }).map((s: any) => s.id)).toEqual(["late-live", "early", "soon"]);
  });
});

describe("T064 › defect 4 — exactly one empty state", () => {
  it("GoldenWeekTeaser renders nothing at all when there are no picks", () => {
    const { container } = renderInLocale(<GoldenWeekTeaser sessions={[]} />, "en");
    expect(container.textContent).toBe("");
  });

  it("the page only mounts the teaser when there are sessions", () => {
    const src = readFileSync("src/routes/_tabs.sessions.tsx", "utf8");
    expect(src).toMatch(/displayList\.length > 0 &&\s*\(\s*<GoldenWeekTeaser/);
    // The old unconditional mount is gone.
    expect(src).not.toMatch(/!isMineTab && !isLoading && <GoldenWeekTeaser/);
  });
});
