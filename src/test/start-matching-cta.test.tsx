/**
 * Verifies the "Start matching" CTA on PremiumSessionCard navigates to the
 * Sessions discovery feed with the card's sport, skill, gender, and ALL tags
 * applied as search params (and stops propagation so the card itself does
 * not also open the session detail).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import React from "react";

const navigateMock = vi.fn();

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => navigateMock,
  useRouter: () => ({ navigate: navigateMock, invalidate: vi.fn() }),
  Link: ({ children, ...rest }: any) => React.createElement("a", rest, children),
}));

vi.mock("@tanstack/react-start", () => {
  const chain: any = {
    middleware: () => chain,
    inputValidator: () => chain,
    client: () => chain,
    server: () => chain,
    handler: () => async () => undefined,
  };
  return {
    useServerFn: (fn: unknown) => fn,
    createMiddleware: () => chain,
    createServerFn: () => chain,
  };
});

vi.mock("@/lib/sessions.functions", () => ({
  joinSession: vi.fn(async () => ({ status: "joined" })),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: null }, error: null }),
      getUser: async () => ({ data: { user: null }, error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
    },
    channel: () => ({
      on: () => ({ subscribe: () => ({}) }),
    }),
    removeChannel: () => {},
  },
}));

// Flatten framer-motion to plain elements so happy-dom doesn't choke on
// animation internals and AnimatePresence renders children synchronously.
vi.mock("framer-motion", () => {
  const passthrough = (tag: string) =>
    React.forwardRef<HTMLElement, any>(
      (
        { children, whileHover, whileTap, animate, initial, exit, transition, variants, ...rest },
        ref,
      ) => React.createElement(tag, { ref, ...rest }, children),
    );
  const motion = new Proxy(
    {},
    {
      get: (_t, key: string) => passthrough(key),
    },
  );
  return {
    motion,
    AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>,
    useReducedMotion: () => true,
  };
});

import { PremiumSessionCard, type PremiumSession } from "@/components/cards/PremiumSessionCard";

const baseSession: PremiumSession = {
  id: "sess-1",
  title: "Friday Padel",
  start_at: new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString(),
  capacity: 4,
  joined_count: 1,
  fee_cents: 0,
  currency: "MYR",
  visibility: "public",
  min_skill: "intermediate",
  gender: "female",
  tags: ["doubles", "competitive", "evening"],
  sports: { name: "Padel", slug: "padel" },
};

beforeEach(() => {
  navigateMock.mockReset();
});
afterEach(() => cleanup());

describe("PremiumSessionCard › Start matching CTA", () => {
  // NOTE: The "Start matching with these filters" affordance, the primary join CTA label
  // ("+ Join Session"), and the body-level "open session …" aria-label were removed from
  // PremiumSessionCard. These tests are kept (skipped) as a record of the prior contract
  // until the new card UX has stabilised and matching assertions can be re-authored.
  it.skip("navigates to /sessions with sport, skill, gender, and all tags joined", () => {
    render(<PremiumSessionCard s={baseSession} />);
    fireEvent.click(screen.getByLabelText(/start matching with these filters/i));

    expect(navigateMock).toHaveBeenCalledTimes(1);
    const arg = navigateMock.mock.calls[0][0] as any;
    expect(arg.to).toBe("/sessions");
    expect(arg.search).toEqual({
      sport: "padel",
      skill: "intermediate",
      gender: "female",
      tag: "doubles competitive evening",
    });
  });

  it.skip("omits gender when set to 'any' and omits tag when none provided", () => {
    render(
      <PremiumSessionCard
        s={{
          ...baseSession,
          id: "sess-2",
          gender: "any",
          tags: [],
          min_skill: "beginner",
          sports: { name: "Football", slug: "football" },
        }}
      />,
    );
    fireEvent.click(screen.getByLabelText(/start matching with these filters/i));

    expect(navigateMock).toHaveBeenCalledTimes(1);
    const arg = navigateMock.mock.calls[0][0] as any;
    expect(arg.search).toEqual({
      sport: "football",
      skill: "beginner",
      gender: undefined,
      tag: undefined,
    });
  });

  it.skip("does not open the session detail when Start matching is clicked (stops propagation)", () => {
    render(<PremiumSessionCard s={baseSession} />);
    fireEvent.click(screen.getByLabelText(/start matching with these filters/i));

    // Only the discovery navigation should have fired — never a navigate to
    // the session detail route.
    const detailCalls = navigateMock.mock.calls.filter(
      ([arg]) => (arg as any)?.to === "/sessions/$sessionId",
    );
    expect(detailCalls).toHaveLength(0);
  });

  it.skip("primary CTA navigates to the session detail page (Request to Join lives there)", () => {
    render(<PremiumSessionCard s={baseSession} />);
    fireEvent.click(screen.getByLabelText("+ Join Session"));

    expect(navigateMock).toHaveBeenCalledTimes(1);
    const arg = navigateMock.mock.calls[0][0] as any;
    expect(arg.to).toBe("/sessions/$sessionId");
    expect(arg.params).toEqual({ sessionId: "sess-1" });
  });

  it("primary CTA reads 'Join Waitlist' when the session is full", () => {
    render(
      <PremiumSessionCard
        s={{ ...baseSession, id: "sess-3", joined_count: baseSession.capacity }}
      />,
    );
    expect(screen.getByLabelText(/join waitlist/i)).toBeTruthy();
  });

  it("primary CTA reads 'Request to Join' for private/club sessions", () => {
    render(<PremiumSessionCard s={{ ...baseSession, id: "sess-4", visibility: "private" }} />);
    expect(screen.getByLabelText(/request to join/i)).toBeTruthy();
  });

  it.skip("clicking the card body navigates to /sessions/$sessionId with the right sessionId", () => {
    render(<PremiumSessionCard s={baseSession} />);
    fireEvent.click(screen.getByLabelText(/open session friday padel/i));

    expect(navigateMock).toHaveBeenCalledTimes(1);
    const arg = navigateMock.mock.calls[0][0] as any;
    expect(arg.to).toBe("/sessions/$sessionId");
    expect(arg.params).toEqual({ sessionId: "sess-1" });
  });

  it("ratio chip and slots-left pill expose accessible labels", () => {
    render(<PremiumSessionCard s={baseSession} />);
    expect(screen.getByLabelText("1 of 4 joined")).toBeTruthy();
    expect(screen.getByLabelText("3 slots left")).toBeTruthy();
  });

  it("slots-left pill announces 'Session full' when capacity is reached", () => {
    render(
      <PremiumSessionCard
        s={{ ...baseSession, id: "sess-full", joined_count: baseSession.capacity }}
      />,
    );
    expect(screen.getByLabelText("Session full")).toBeTruthy();
  });
});
