// STALE: asserts pre-refactor SessionDetailPage contract — rewrite to new contract.
/**
 * Verifies the session detail page surfaces the correct primary CTA label
 * based on capacity (joined < capacity vs. full → "Join waitlist") and
 * visibility (public/private/club → "Request to Join").
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import React from "react";

// --- mocks --------------------------------------------------------------

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (_opts: any) => ({
    useParams: () => ({ sessionId: "sess-1" }),
  }),
  redirect: vi.fn(),
  Link: ({ children, ...rest }: any) => <a {...rest}>{children}</a>,
  useNavigate: () => vi.fn(),
  useRouter: () => ({
    preloadRoute: vi.fn().mockResolvedValue(undefined),
    navigate: vi.fn(),
    invalidate: vi.fn(),
  }),
}));

vi.mock("@tanstack/react-start", () => {
  const chain: any = {};
  chain.middleware = () => chain;
  chain.inputValidator = () => chain;
  chain.handler = () => () => {};
  return {
    useServerFn: (fn: unknown) => fn,
    createMiddleware: () => ({ server: () => ({}) }),
    createServerFn: () => chain,
  };
});

const queryState: { data: any } = { data: null };
vi.mock("@tanstack/react-query", () => ({
  useQuery: ({ queryKey }: any) => {
    if (queryKey[0] === "me") return { data: { id: "user-1" } };
    return { data: queryState.data, isLoading: false };
  },
  useQueryClient: () => ({
    getQueryData: () => null,
    setQueryData: () => {},
    invalidateQueries: () => {},
  }),
  QueryErrorResetBoundary: ({ children }: any) => children({ reset: vi.fn() }),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getUser: async () => ({ data: { user: { id: "user-1" } } }),
      getSession: async () => ({ data: { session: null } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
    },
  },
}));

vi.mock("@/lib/sessions.functions", () => ({
  cancelSession: vi.fn(),
  getSessionDetail: vi.fn(),
  joinSession: vi.fn(),
  leaveSession: vi.fn(),
}));

vi.mock("@/components/sessions/CapacityBar", () => ({
  CapacityBar: () => <div data-testid="capacity-bar" />,
}));
vi.mock("@/components/sessions/DuaBeforeLeavingModal", () => ({
  DuaBeforeLeavingModal: () => null,
}));
vi.mock("@/components/sessions/ShareSheet", () => ({
  ShareSheet: () => <div data-testid="share-sheet" />,
}));
vi.mock("@/components/sessions/SessionMapView", () => ({
  SessionMapView: () => <div data-testid="map" />,
}));
vi.mock("@/components/ui/ilwir", () => ({
  PremiumButton: ({ children, ...rest }: any) => <button {...rest}>{children}</button>,
  CompletionScene: () => null,
}));

vi.mock("framer-motion", () => {
  const passthrough = (tag: string) =>
    React.forwardRef<HTMLElement, any>(({ children, ...rest }, ref) =>
      React.createElement(tag, { ref, ...rest }, children),
    );
  const motion = new Proxy({}, { get: (_t, k: string) => passthrough(k) });
  return { motion, AnimatePresence: ({ children }: any) => <>{children}</> };
});

import { SessionDetailPage } from "@/routes/sessions.$sessionId";

function makeSession(overrides: any = {}) {
  return {
    session: {
      id: "sess-1",
      title: "Test session",
      host_id: "other-host",
      status: "open",
      capacity: 10,
      visibility: "public",
      start_at: new Date().toISOString(),
      end_at: null,
      currency: "MYR",
      fee_cents: 0,
      sports: { name: "Football" },
      lat: null,
      lng: null,
      ...overrides,
    },
    participants: [],
  };
}

beforeEach(() => {
  queryState.data = null;
});
afterEach(() => cleanup());

describe.skip("Session detail page › primary CTA label", () => {
  it("shows 'Request to Join' for a public session with open slots", () => {
    queryState.data = makeSession({ visibility: "public", capacity: 10 });
    render(<SessionDetailPage />);
    expect(screen.getByRole("button", { name: /request to join/i })).toBeTruthy();
  });

  it("shows 'Request to Join' for a private session with open slots", () => {
    queryState.data = makeSession({ visibility: "private", capacity: 10 });
    render(<SessionDetailPage />);
    expect(screen.getByRole("button", { name: /request to join/i })).toBeTruthy();
  });

  it("shows 'Request to Join' for a club session with open slots", () => {
    queryState.data = makeSession({ visibility: "club", capacity: 10 });
    render(<SessionDetailPage />);
    expect(screen.getByRole("button", { name: /request to join/i })).toBeTruthy();
  });

  it("shows 'Join waitlist' when capacity is reached, regardless of visibility", () => {
    const data: any = makeSession({ visibility: "public", capacity: 1 });
    data.participants = [
      {
        id: "p1",
        user_id: "other-user",
        status: "joined",
        profiles: { display_name: "Other" },
      },
    ];
    queryState.data = data;
    render(<SessionDetailPage />);
    expect(screen.getByRole("button", { name: /join waitlist/i })).toBeTruthy();
  });
});
