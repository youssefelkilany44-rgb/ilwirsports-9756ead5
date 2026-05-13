/**
 * Regression: SessionDetailPage must render consistently across loading,
 * unavailable, and loaded states without changing React hook order. If the
 * page early-returns before any hook (e.g. useRef) is called, React will
 * throw "Rendered fewer hooks than expected" on the next render.
 *
 * This test rerenders the same component instance through all three states
 * and asserts (a) each state shows the right UI, and (b) no hook-order
 * warning is logged by React.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import React from "react";

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (_opts: any) => ({
    useParams: () => ({ sessionId: "sess-1" }),
    useSearch: () => ({}),
  }),
  redirect: vi.fn(),
  Link: ({ children, ...rest }: any) => <a {...rest}>{children}</a>,
  useNavigate: () => vi.fn(),
}));

vi.mock("@tanstack/react-start", () => ({
  useServerFn: (fn: unknown) => fn,
  createMiddleware: () => ({ server: () => ({}) }),
  createServerFn: () => ({
    middleware: () => ({
      inputValidator: () => ({ handler: () => () => {} }),
      handler: () => () => {},
    }),
    inputValidator: () => ({ handler: () => () => {} }),
    handler: () => () => {},
  }),
}));

const queryState: { data: any; isLoading: boolean } = { data: null, isLoading: true };
vi.mock("@tanstack/react-query", () => ({
  useQuery: ({ queryKey }: any) => {
    if (queryKey[0] === "me") return { data: { id: "user-1" } };
    if (queryKey[0] === "session")
      return { data: queryState.data, isLoading: queryState.isLoading };
    return { data: null, isLoading: false };
  },
  useQueryClient: () => ({
    getQueryData: () => null,
    setQueryData: () => {},
    invalidateQueries: () => {},
  }),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getUser: async () => ({ data: { user: { id: "user-1" } } }),
      getSession: async () => ({ data: { session: null } }),
    },
  },
}));

vi.mock("@/lib/sessions.functions", () => ({
  cancelSession: vi.fn(),
  cancelSessionAccessRequest: vi.fn(),
  getMySessionAccessRequest: vi.fn(),
  getSessionDetail: vi.fn(),
  joinSession: vi.fn(),
  leaveSession: vi.fn(),
  redeemSessionInvite: vi.fn(),
  requestSessionAccess: vi.fn(),
}));

vi.mock("@/components/sessions/PrivacyBadge", () => ({ PrivacyBadge: () => null }));
vi.mock("@/components/sessions/AccessBadge", () => ({ AccessBadge: () => null }));
vi.mock("@/components/sessions/AccessChip", () => ({ AccessChip: () => null }));
vi.mock("@/components/sessions/PrivacyManagerSheet", () => ({ PrivacyManagerSheet: () => null }));
vi.mock("@/components/sessions/SessionInvitesSection", () => ({ SessionInvitesSection: () => null }));
vi.mock("@/components/sessions/SessionAccessRequestsSection", () => ({ SessionAccessRequestsSection: () => null }));
vi.mock("@/components/sessions/MySessionAccessRequestsSection", () => ({ MySessionAccessRequestsSection: () => null }));
vi.mock("@/components/sessions/QrAttendancePass", () => ({ QrAttendancePass: () => null }));
vi.mock("@/components/sessions/CinematicPaymentStage", () => ({ CinematicPaymentStage: () => null }));
vi.mock("@/components/sessions/JoinConfirmationScene", () => ({ JoinConfirmationScene: () => null }));
vi.mock("@/hooks/use-session-motivations", () => ({ useSessionMotivations: () => ({ motivations: [], loading: false }) }));
vi.mock("@/lib/analytics", () => ({ track: vi.fn() }));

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

describe("SessionDetailPage › hook-order regression", () => {
  let errorSpy: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    queryState.data = null;
    queryState.isLoading = true;
    errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    errorSpy.mockRestore();
    cleanup();
  });

  it("renders loading → unavailable → loaded states without changing hook order", () => {
    // 1. Loading
    const { rerender } = render(<SessionDetailPage />);
    expect(document.querySelector(".animate-spin")).toBeTruthy();

    // 2. Unavailable (query resolved with NOT_FOUND)
    queryState.isLoading = false;
    queryState.data = { error: "NOT_FOUND" };
    rerender(<SessionDetailPage />);
    expect(screen.getByText(/session not ready/i)).toBeTruthy();

    // 3. Loaded
    queryState.data = makeSession();
    rerender(<SessionDetailPage />);
    expect(screen.getByRole("button", { name: /request to join/i })).toBeTruthy();

    // No "Rendered fewer/more hooks than expected" or hook-order warnings.
    const hookOrderError = errorSpy.mock.calls.find((c) =>
      String(c[0] ?? "").match(/Rendered (more|fewer) hooks|Rules of Hooks/i),
    );
    expect(hookOrderError).toBeUndefined();
  });

  it("recovers gracefully via the error boundary if the inner page throws", () => {
    // Force the inner page to throw by providing data shaped to crash the
    // render path (missing nested `session` object).
    queryState.isLoading = false;
    queryState.data = { not: "valid" };
    expect(() => render(<SessionDetailPage />)).not.toThrow();
    // Either the unavailable fallback (graceful early return) or the error
    // boundary fallback should be visible — never a blank screen.
    expect(screen.getByText(/session/i)).toBeTruthy();
  });
});
