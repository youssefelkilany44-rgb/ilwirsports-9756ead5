// @vitest-environment happy-dom
/**
 * 015 T051 — player rotating presence pass.
 *
 * Covers the negatives the brief names: a denied/unavailable location renders
 * the "host will confirm" copy and never an accepted claim; presence pings
 * pause while the tab is hidden; the pass re-mints on the 12 s cadence; the
 * decorative motion is dropped under prefers-reduced-motion; and a stable
 * aria-live region announces each code refresh. RPCs are mocked — no network.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, act, waitFor, cleanup } from "@testing-library/react";
import React from "react";

vi.mock("@tanstack/react-start", () => ({
  useServerFn: (fn: unknown) => fn,
}));

vi.mock("@/lib/attendance.functions", () => ({
  getMyAttendancePass: vi.fn(),
  listAttendanceReviews: vi.fn(),
  resolveAttendanceReview: vi.fn(),
}));

let capturedQueryOptions: any = null;
vi.mock("@tanstack/react-query", () => ({
  useQuery: (opts: any) => {
    capturedQueryOptions = opts;
    return queryState;
  },
  useQueryClient: () => ({
    invalidateQueries: vi.fn(),
    setQueryData: vi.fn(),
    getQueryData: () => null,
  }),
}));

const rpc = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: (...args: any[]) => rpc(...args),
    channel: () => {
      const ch: any = { on: () => ch, subscribe: () => ch, unsubscribe: () => Promise.resolve() };
      return ch;
    },
    removeChannel: vi.fn().mockResolvedValue("ok"),
  },
}));

vi.mock("@/integrations/supabase/safe-channel", () => ({
  safeSubscribe: vi.fn(),
  safeRemoveChannel: vi.fn(),
}));

vi.mock("@/hooks/use-user-id", () => ({ useUserId: () => "user-1" }));
vi.mock("@/components/sessions/XpCelebration", () => ({ XpCelebration: () => null }));
vi.mock("@/lib/analytics", () => ({ track: vi.fn(), trackOnce: vi.fn() }));
vi.mock("sonner", () => {
  const toast: any = vi.fn();
  toast.success = vi.fn();
  toast.error = vi.fn();
  return { toast };
});
vi.mock("qrcode", () => ({ default: { toCanvas: vi.fn().mockResolvedValue(undefined) } }));
vi.mock("framer-motion", () => {
  const passthrough = (tag: string) =>
    React.forwardRef<HTMLElement, any>(({ children, ...rest }, ref) =>
      React.createElement(tag, { ref, ...rest }, children),
    );
  const motion = new Proxy({}, { get: (_t, k: string) => passthrough(k) });
  return { motion, AnimatePresence: ({ children }: any) => <>{children}</> };
});

import { QrAttendancePass } from "@/components/sessions/QrAttendancePass";
import { PASS_REMINT_MS } from "@/lib/attendance/presence";

const CHALLENGE_ID = "abcdef12-3456-7890-abcd-ef1234567890";
const BACKUP = "ABCDEF";

const queryState: { data: any; isLoading: boolean; isFetching: boolean; refetch: any } = {
  data: null,
  isLoading: false,
  isFetching: false,
  refetch: vi.fn(),
};

function unlockedPass() {
  return {
    unlocked: true,
    attended: false,
    reason: "free",
    participant_id: "part-1",
    payload: `ilwir://attend/sess-1/part-1?c=${CHALLENGE_ID}&n=${"a".repeat(64)}`,
    issued_at: Date.now(),
    expires_at: Date.now() + 30_000,
    ttl_sec: 30,
    challenge_id: CHALLENGE_ID,
  };
}

function installGeolocation(behaviour: "grant" | "deny") {
  const geolocation = {
    getCurrentPosition: (success: any, error: any) => {
      if (behaviour === "grant") {
        success({ coords: { latitude: 3.14, longitude: 101.68, accuracy: 12 } });
      } else {
        error({ code: 1, message: "denied" });
      }
    },
  };
  Object.defineProperty(navigator, "geolocation", {
    configurable: true,
    value: geolocation,
  });
}

function installReducedMotion(reduced: boolean) {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: vi.fn().mockReturnValue({
      matches: reduced,
      media: "(prefers-reduced-motion: reduce)",
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }),
  });
}

function installVisibility(state: "visible" | "hidden") {
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    get: () => state,
  });
}

async function flush() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

const presenceCalls = () =>
  rpc.mock.calls.filter((c) => c[0] === "post_attendance_presence").length;

beforeEach(() => {
  queryState.data = unlockedPass();
  queryState.isLoading = false;
  queryState.isFetching = false;
  queryState.refetch = vi.fn();
  capturedQueryOptions = null;
  rpc.mockReset();
  rpc.mockResolvedValue({ data: { geo_result: "in", distance_m: 10 }, error: null });
  installReducedMotion(false);
  installVisibility("visible");
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("T051 QrAttendancePass — location denied", () => {
  it("shows the host-will-confirm copy and never an accepted claim", async () => {
    installGeolocation("deny");
    render(<QrAttendancePass sessionId="sess-1" />);
    await flush();

    const note = await screen.findByTestId("host-will-confirm");
    expect(note.textContent ?? "").toMatch(/host will confirm/i);

    // Never claim the pass is accepted/confirmed when location is off.
    expect(screen.queryByText(/attendance confirmed/i)).toBeNull();
    expect(screen.queryByText(/^accepted$/i)).toBeNull();
    expect(presenceCalls()).toBe(0);
  });
});

describe("T051 QrAttendancePass — presence pings", () => {
  it("pings every 10 s while visible and pauses when the tab is hidden", async () => {
    vi.useFakeTimers();
    installGeolocation("grant");
    render(<QrAttendancePass sessionId="sess-1" />);
    await flush();

    // First ping fires immediately on becoming enabled.
    expect(presenceCalls()).toBe(1);

    await act(async () => {
      vi.advanceTimersByTime(10_000);
    });
    expect(presenceCalls()).toBe(2);

    // Hide the tab: pings stop.
    installVisibility("hidden");
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
      vi.advanceTimersByTime(30_000);
    });
    expect(presenceCalls()).toBe(2);

    // Back to visible: one immediate ping resumes.
    installVisibility("visible");
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(presenceCalls()).toBe(3);
  });
});

describe("T051 QrAttendancePass — rotating cadence", () => {
  it("re-mints on the 12 s cadence (inside the 30 s server TTL)", () => {
    expect(PASS_REMINT_MS).toBe(12_000);
    installGeolocation("grant");
    render(<QrAttendancePass sessionId="sess-1" />);
    const interval = capturedQueryOptions.refetchInterval({
      state: { data: unlockedPass() },
    });
    expect(interval).toBe(PASS_REMINT_MS);
  });
});

describe("T051 QrAttendancePass — reduced motion", () => {
  it("drops decorative motion when prefers-reduced-motion is set", async () => {
    installReducedMotion(true);
    installGeolocation("grant");
    const { container } = render(<QrAttendancePass sessionId="sess-1" />);
    await flush();
    expect(screen.queryByTestId("pass-motion")).toBeNull();
    expect(container.querySelector('[data-reduced-motion="true"]')).toBeTruthy();
  });

  it("keeps decorative motion when reduced motion is not set", async () => {
    installReducedMotion(false);
    installGeolocation("grant");
    render(<QrAttendancePass sessionId="sess-1" />);
    await flush();
    expect(screen.getByTestId("pass-motion")).toBeTruthy();
  });
});

describe("T051 QrAttendancePass — aria-live + backup code", () => {
  it("announces the code refresh in a polite live region and shows the backup code", async () => {
    installGeolocation("grant");
    render(<QrAttendancePass sessionId="sess-1" />);
    await flush();

    const live = screen.getByTestId("pass-live");
    expect(live.getAttribute("aria-live")).toBe("polite");
    await waitFor(() => expect(live.textContent ?? "").toMatch(/check-in code ABCDEF/i));

    const backup = screen.getByTestId("backup-code");
    expect((backup.textContent ?? "").replace(/\s+/g, "")).toContain(BACKUP);
  });
});
