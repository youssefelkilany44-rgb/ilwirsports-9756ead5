/**
 * 027 US1 (T006): duplicate-safe session creation.
 *
 * Contract: specs/027-safe-release-convergence/contracts/session-creation.md
 *
 * Seams: /sessions/new is rendered with its data layer mocked. `createSession`
 * returns a promise the test controls, so we can hold the request open, resolve
 * it late, reject it with a definite refusal, or reject it with a lost response.
 *
 * The completion scene is the only place that can navigate, so every assertion
 * about "one destination" is an assertion on the router's navigate spy.
 */
import { describe, it, expect, vi, beforeEach, afterEach, beforeAll } from "vitest";

vi.mock("@/lib/i18n", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/i18n")>();
  return {
    ...actual,
    useI18n: () => ({
      t: (key: string, values?: Record<string, string | number>) =>
        actual.translate("en", key, values),
      locale: "en",
      dir: "ltr",
    }),
  };
});
import React from "react";
import { render, screen, cleanup, fireEvent, waitFor, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { getDefaultSportSettings } from "@/lib/sport-settings";

const authGate = vi.hoisted(() => ({
  user: { id: "user-1" } as { id: string } | null,
  confirmed: true,
  listeners: new Set<() => void>(),
}));
vi.mock("@/lib/auth-boot", () => ({
  authBoot: {
    ready: vi.fn(async () => undefined),
    getState: () => ({ user: authGate.user, authConfirmed: authGate.confirmed }),
    subscribe: (fn: () => void) => {
      authGate.listeners.add(fn);
      return () => { authGate.listeners.delete(fn); };
    },
  },
}));
const navigateSpy = vi.fn();
const createSpy = vi.fn();
const checkCommitSpy = vi.fn();
const qrPreflightSpy = vi.fn();
const saveLineupSpy = vi.fn(async (_args: unknown) => ({ ok: true }));
const claimSpotSpy = vi.fn(async (_args: unknown) => ({ ok: true }));
const linkSpy = vi.fn(async (_args: unknown) => ({ ok: true, saved: true }));
const toastMock = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  message: vi.fn(),
  info: vi.fn(),
}));

vi.mock("@/lib/lineup/lineup.functions", () => ({
  saveSessionLineupSettings: (...args: unknown[]) => saveLineupSpy(...(args as [unknown])),
  claimLineupSpot: (...args: unknown[]) => claimSpotSpy(...(args as [unknown])),
  getSessionPrivateLinks: vi.fn(async () => ({ ok: true, whatsappUrl: null })),
  setSessionWhatsappLink: (...args: unknown[]) => linkSpy(...(args as [unknown])),
}));

vi.mock("@/lib/sessions.functions", () => ({
  createSession: (...args: unknown[]) => createSpy(...(args as [unknown])),
  checkSessionCreateCommit: (...args: unknown[]) => checkCommitSpy(...(args as [unknown])),
  preflightSplitCreateQr: (...args: unknown[]) => qrPreflightSpy(...(args as [unknown])),
  getSessionJoinedCount: vi.fn(async () => ({ count: 1 })),
}));

vi.mock("sonner", () => ({ toast: toastMock }));
vi.mock("@/lib/error-reporter", () => ({ reportClientError: vi.fn(async () => undefined) }));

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
    createServerOnlyFn: (fn: unknown) => fn,
    // i18n reads the request cookie through an isomorphic accessor; in the
    // test harness it is always the browser branch (null).
    createIsomorphicFn: () => {
      const iso: any = () => null;
      iso.client = () => iso;
      iso.server = () => iso;
      return iso;
    },
  };
});

vi.mock("@tanstack/react-router", () => {
  const exports: Record<string, unknown> = {
    createFileRoute: () => (options: unknown) => ({ options }),
    redirect: vi.fn(),
    useNavigate: () => navigateSpy,
    useRouter: () => ({
      navigate: navigateSpy,
      invalidate: vi.fn(),
      preloadRoute: vi.fn(async () => undefined),
    }),
    useLocation: () => ({ pathname: "/sessions/new", search: {}, hash: "" }),
    useSearch: () => ({}),
    useParams: () => ({}),
    Link: ({ children, ...rest }: any) => React.createElement("a", rest, children),
    Outlet: () => null,
  };
  return new Proxy(exports, {
    get(target, key: string) {
      if (key in target) return target[key];
      if (key === "then") return undefined;
      return () => null;
    },
  });
});

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: null }, error: null }),
      getUser: async () => ({ data: { user: null }, error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
    },
    channel: () => ({ on: () => ({ subscribe: () => ({}) }) }),
    removeChannel: () => {},
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }),
  },
}));

vi.mock("@/hooks/use-sports-catalog", () => ({
  useSportsCatalog: () => ({ data: [] }),
}));

vi.mock("@/lib/require-auth-client", () => ({
  requireAuthClient: async () => ({}),
  getClientUserId: async () => "user-1",
}));

vi.mock("@/lib/feature-flags", () => ({
  useFeatureFlag: (key: string) => key === "split_halves_hosting" ? { enabled: true } : undefined,
}));

vi.mock("@/lib/venues.functions", () => ({
  searchVenuesFn: vi.fn(async () => ({ items: [] })),
}));

vi.mock("@/components/membership/HostLimitNudge", () => ({
  HostLimitNudge: () => null,
}));

vi.mock("framer-motion", () => {
  const passthrough = (tag: string) =>
    React.forwardRef<HTMLElement, any>(
      (
        {
          children,
          whileHover,
          whileTap,
          animate,
          initial,
          exit,
          transition,
          variants,
          layout,
          ...rest
        },
        ref,
      ) => React.createElement(tag, { ref, ...rest }, children),
    );
  const motion = new Proxy({}, { get: (_t, k: string) => passthrough(k) });
  return {
    motion,
    AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>,
    useReducedMotion: () => true,
  };
});

const DRAFT_KEY = "ilwir:session-wizard-draft:v1";
const SESSION_ID = "11111111-1111-4111-8111-111111111111";

function futsalForm(over: Record<string, unknown> = {}) {
  return {
    title: "Futsal Night",
    title_locked: true,
    sport_id: "sp-futsal",
    sport_name: "Futsal",
    start_at: "2030-11-01T20:30",
    end_at: "2030-11-01T22:00",
    venue_name: "Court 2",
    venue_address: "Bangsar",
    lat: 3.13,
    lng: 101.67,
    capacity: 16,
    fee_mode: "free",
    play_format: "5v5",
    sport_settings: getDefaultSportSettings("Futsal"),
    ...over,
  };
}

function seedDraft(form: Record<string, unknown>) {
  window.localStorage.setItem(DRAFT_KEY, JSON.stringify({ step: 4, form }));
}

async function renderWizard() {
  const { Route } = await import("@/routes/sessions.new");
  const Page = (Route as any).options.component as React.ComponentType;
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <Page />
    </QueryClientProvider>,
  );
  await screen.findByText(/Step 5 of 5/);
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

type SessionRow = {
  id: string;
  title?: string;
  series_created?: number;
  series_status?: "created" | "failed" | "unknown" | "not_requested" | "no_additional_occurrences";
};
type NavigateArg = { to?: string; params?: Record<string, string> };

function sessionRow(over: Record<string, unknown> = {}): SessionRow {
  return {
    id: SESSION_ID,
    title: "Futsal Night",
    series_created: 0,
    series_status: "not_requested",
    ...over,
  };
}

function createButton() {
  return screen.getByRole("button", { name: /create session/i });
}

function sessionDestinations() {
  return navigateSpy.mock.calls
    .map((call) => call[0] as NavigateArg)
    .filter((arg) => arg?.to === "/sessions/$sessionId");
}

beforeAll(() => {
  if (!window.matchMedia) {
    window.matchMedia = ((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
  }
});

beforeEach(() => {
  authGate.user = { id: "user-1" };
  authGate.confirmed = true;
  authGate.listeners.clear();
  window.localStorage.clear();
  navigateSpy.mockClear();
  createSpy.mockReset();
  checkCommitSpy.mockReset();
  checkCommitSpy.mockResolvedValue({status:"unconfirmed",id:null});
  qrPreflightSpy.mockReset();
  qrPreflightSpy.mockResolvedValue({ ok: true, code: null });
  saveLineupSpy.mockReset();
  saveLineupSpy.mockImplementation(async () => ({ ok: true }));
  claimSpotSpy.mockReset();
  claimSpotSpy.mockImplementation(async () => ({ ok: true }));
  linkSpy.mockReset();
  linkSpy.mockImplementation(async () => ({ ok: true, saved: true }));
  toastMock.message.mockClear();
  toastMock.error.mockClear();
  toastMock.success.mockClear();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  window.localStorage.clear();
});

describe("027 US1 immediate creation", () => {
  it("creates once and navigates only to the persisted UUID", async () => {
    createSpy.mockResolvedValue(sessionRow());
    seedDraft(futsalForm());
    await renderWizard();

    fireEvent.click(createButton());

    await waitFor(() => expect(screen.queryByTestId("completion-pending")).toBeNull());
    expect(createSpy).toHaveBeenCalledTimes(1);

    await waitFor(() => expect(sessionDestinations()).toHaveLength(1), { timeout: 4000 });
    expect(sessionDestinations()[0].params).toEqual({ sessionId: SESSION_ID });
    expect(navigateSpy).not.toHaveBeenCalledWith(
      expect.objectContaining({
        params: expect.objectContaining({ sessionId: expect.stringMatching(/^optimistic-/) }),
      }),
    );
    expect(window.localStorage.getItem(DRAFT_KEY)).toBeNull();
  });

  it("reports the completed recurring series and keeps the parent session destination", async () => {
    createSpy.mockResolvedValue(sessionRow({ series_created: 7, series_status: "created" }));
    seedDraft(futsalForm({ recurrence_rule: "FREQ=WEEKLY" }));
    await renderWizard();

    fireEvent.click(createButton());

    expect(await screen.findByText(/8 sessions created in this series/i)).toBeTruthy();
    await waitFor(() => expect(sessionDestinations()).toHaveLength(1), { timeout: 4000 });
    expect(sessionDestinations()[0].params).toEqual({ sessionId: SESSION_ID });
    expect(createSpy).toHaveBeenCalledTimes(1);
  });

  it("keeps a valid one-off session as a normal success with zero additional occurrences", async () => {
    createSpy.mockResolvedValue(sessionRow({ series_created: 0, series_status: "not_requested" }));
    seedDraft(futsalForm());
    await renderWizard();

    fireEvent.click(createButton());

    expect(await screen.findByText(/futsal night is on\./i)).toBeTruthy();
    expect(screen.queryByText(/remaining sessions couldn't be scheduled/i)).toBeNull();
    await waitFor(() => expect(sessionDestinations()).toHaveLength(1), { timeout: 4000 });
    expect(sessionDestinations()[0].params).toEqual({ sessionId: SESSION_ID });
  });

  it.each([
    {
      label: "series failure",
      status: "failed" as const,
      notice: /your first session is ready.*remaining sessions couldn't be scheduled/i,
    },
    {
      label: "no additional dates",
      status: "no_additional_occurrences" as const,
      notice: /this recurrence has no additional dates/i,
    },
    {
      label: "unconfirmed series result",
      status: "unknown" as const,
      notice: /couldn't confirm whether the remaining sessions were scheduled/i,
    },
  ])("keeps the $label explanation open until the host chooses View session", async ({ status, notice }) => {
    const request = deferred<SessionRow>();
    createSpy.mockReturnValue(request.promise);
    seedDraft(futsalForm({ recurrence_rule: "FREQ=WEEKLY" }));
    await renderWizard();

    vi.useFakeTimers();
    fireEvent.click(createButton());
    expect(screen.getByTestId("completion-pending")).toBeTruthy();

    await act(async () => {
      request.resolve(sessionRow({ series_created: 0, series_status: status }));
      await request.promise;
    });

    expect(screen.getByText(notice)).toBeTruthy();
    expect(sessionDestinations()).toHaveLength(0);
    act(() => vi.advanceTimersByTime(5000));
    expect(sessionDestinations()).toHaveLength(0);
    expect(screen.getByText(notice)).toBeTruthy();
    expect(screen.getByRole("button", { name: "View session" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "View session" }));
    expect(sessionDestinations()).toHaveLength(1);
    expect(sessionDestinations()[0].params).toEqual({ sessionId: SESSION_ID });
    expect(createSpy).toHaveBeenCalledTimes(1);
  });
});

describe("027 US1 delayed outcome", () => {
  it("shows recovery after the threshold without issuing a second create", async () => {
    const d = deferred<SessionRow>();
    createSpy.mockReturnValue(d.promise);
    seedDraft(futsalForm());
    await renderWizard();

    vi.useFakeTimers();
    fireEvent.click(createButton());
    expect(screen.getByTestId("completion-pending")).toBeTruthy();

    act(() => {
      vi.advanceTimersByTime(8000);
    });

    expect(createSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("session-create-recovery")).toBeTruthy();
    expect(screen.getByRole("button", { name: /keep waiting/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /check my sessions/i })).toBeTruthy();
    // The recovery prompt must not claim either outcome.
    expect(screen.queryByText(/is on\./)).toBeNull();
  });

  it("keeps the same request alive and navigates once when it later succeeds", async () => {
    const d = deferred<SessionRow>();
    createSpy.mockReturnValue(d.promise);
    seedDraft(futsalForm());
    await renderWizard();

    vi.useFakeTimers();
    fireEvent.click(createButton());
    act(() => {
      vi.advanceTimersByTime(8000);
    });
    expect(screen.getByTestId("session-create-recovery")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /keep waiting/i }));
    expect(screen.queryByTestId("session-create-recovery")).toBeNull();
    expect(screen.getByTestId("completion-pending")).toBeTruthy();
    expect(createSpy).toHaveBeenCalledTimes(1);

    await act(async () => {
      d.resolve(sessionRow());
    });
    expect(createSpy).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("completion-pending")).toBeNull();

    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(sessionDestinations()).toHaveLength(1);
    expect(sessionDestinations()[0].params).toEqual({ sessionId: SESSION_ID });
  });

  it("lets the host check existing sessions with the draft retained", async () => {
    const d = deferred<SessionRow>();
    createSpy.mockReturnValue(d.promise);
    seedDraft(futsalForm());
    await renderWizard();

    vi.useFakeTimers();
    fireEvent.click(createButton());
    act(() => {
      vi.advanceTimersByTime(8000);
    });

    fireEvent.click(screen.getByRole("button", { name: /check my sessions/i }));

    expect(navigateSpy).toHaveBeenCalledWith({ to: "/sessions", search: { tab: "mine" } });
    expect(sessionDestinations()).toHaveLength(0);
    expect(createSpy).toHaveBeenCalledTimes(1);
    expect(window.localStorage.getItem(DRAFT_KEY)).not.toBeNull();
  });
});

describe("027 US1 unknown and refused outcomes", () => {
  it("treats a lost response as unknown: no automatic retry, draft kept", async () => {
    const d = deferred<SessionRow>();
    createSpy.mockReturnValue(d.promise);
    seedDraft(futsalForm({ recurrence_rule: "FREQ=WEEKLY" }));
    await renderWizard();

    vi.useFakeTimers();
    fireEvent.click(createButton());
    act(() => {
      vi.advanceTimersByTime(8000);
    });
    expect(screen.getByTestId("session-create-recovery")).toBeTruthy();

    await act(async () => {
      d.reject(new TypeError("Failed to fetch"));
    });

    expect(createSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("session-create-recovery")).toBeTruthy();
    expect(screen.queryByTestId("completion-pending")).toBeNull();
    expect(screen.getByText(/couldn.t confirm/i)).toBeTruthy();
    expect(screen.queryByText(/remaining sessions couldn't be scheduled/i)).toBeNull();
    expect(screen.queryByText(/this recurrence has no additional dates/i)).toBeNull();
    expect(screen.queryByRole("button", { name: /keep waiting/i })).toBeNull();
    expect(screen.getByRole("button", { name: /check my sessions/i })).toBeTruthy();
    expect(sessionDestinations()).toHaveLength(0);
    expect(window.localStorage.getItem(DRAFT_KEY)).not.toBeNull();

    act(() => {
      vi.advanceTimersByTime(60000);
    });
    expect(createSpy).toHaveBeenCalledTimes(1);
    expect(sessionDestinations()).toHaveLength(0);
  });

  it("returns a definite refusal to editable failure instead of recovery", async () => {
    createSpy.mockRejectedValue(
      new Error("MEMBERSHIP_REQUIRED:host.unlimited:Free hosts can have 2 active sessions."),
    );
    seedDraft(futsalForm());
    await renderWizard();

    fireEvent.click(createButton());

    await waitFor(() => expect(toastMock.error).toHaveBeenCalled());
    expect(createSpy).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("session-create-recovery")).toBeNull();
    expect(screen.queryByTestId("completion-pending")).toBeNull();
    expect(sessionDestinations()).toHaveLength(0);
    expect(window.localStorage.getItem(DRAFT_KEY)).not.toBeNull();
    // The refusal is written beside the Create button in plain language.
    const refusal = await screen.findByTestId("session-create-refusal");
    expect(refusal.getAttribute("role")).toBe("alert");
    expect(refusal.textContent).toMatch(/free plan includes 2 active sessions/i);
    expect(refusal.textContent).toMatch(/ILWIR\+/);
    expect(refusal.textContent).not.toMatch(/MEMBERSHIP_REQUIRED|host\.unlimited/);
    // Editable again: the create control is not left in a loading state.
    expect(createButton()).toBeTruthy();
  });

  it("recognizes the server membership-resolution refusal as pre-write and editable", async () => {
    createSpy.mockRejectedValue(
      new Error("MEMBERSHIP_RESOLUTION_FAILED: session creation refused until membership is verified (unavailable)"),
    );
    seedDraft(futsalForm());
    await renderWizard();

    fireEvent.click(createButton());

    await waitFor(() => expect(toastMock.error).toHaveBeenCalled());
    expect(createSpy).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("session-create-recovery")).toBeNull();
    expect(screen.queryByTestId("completion-pending")).toBeNull();
    expect(sessionDestinations()).toHaveLength(0);
    expect(window.localStorage.getItem(DRAFT_KEY)).not.toBeNull();
    expect(createButton()).toBeTruthy();
  });

  it.each([
    { code: "HOST_CAP_BUSY_RETRY", message: "HOST_CAP_BUSY_RETRY" },
    { code: "HOST_CAP_READ_COMMITTED_REQUIRED", message: "HOST_CAP_READ_COMMITTED_REQUIRED" },
    { code: "HOST_CAP_BUSY_RETRY", message: "HOST_CAP_BUSY_RETRY: session creation was rolled back" },
    { code: "HOST_CAP_READ_COMMITTED_REQUIRED", message: "HOST_CAP_READ_COMMITTED_REQUIRED session creation was rolled back" },
  ])(
    "recognizes the transactional rollback $code as a definite editable refusal",
    async ({ message }) => {
      createSpy.mockRejectedValue(new Error(message));
      seedDraft(futsalForm());
      await renderWizard();

      fireEvent.click(createButton());

      await waitFor(() => expect(toastMock.error).toHaveBeenCalled());
      expect(createSpy).toHaveBeenCalledTimes(1);
      expect(screen.queryByTestId("session-create-recovery")).toBeNull();
      expect(screen.queryByTestId("completion-pending")).toBeNull();
      expect(sessionDestinations()).toHaveLength(0);
      expect(window.localStorage.getItem(DRAFT_KEY)).not.toBeNull();
      expect(createButton()).toBeTruthy();
    },
  );

  it("keeps an undelimited lookalike host-cap error unknown", async () => {
    createSpy.mockRejectedValue(new Error("HOST_CAP_BUSY_RETRY_EXTRA"));
    seedDraft(futsalForm());
    await renderWizard();

    fireEvent.click(createButton());

    expect(await screen.findByTestId("session-create-recovery")).toBeTruthy();
    expect(screen.getByText(/couldn't confirm/i)).toBeTruthy();
    expect(createSpy).toHaveBeenCalledTimes(1);
    expect(sessionDestinations()).toHaveLength(0);
    expect(window.localStorage.getItem(DRAFT_KEY)).not.toBeNull();
  });

  it("never navigates on an optimistic or malformed id", async () => {
    createSpy.mockResolvedValue(sessionRow({ id: "optimistic-1700000000000" }));
    seedDraft(futsalForm());
    await renderWizard();

    fireEvent.click(createButton());

    await waitFor(() => expect(screen.getByTestId("session-create-recovery")).toBeTruthy());
    expect(createSpy).toHaveBeenCalledTimes(1);
    expect(sessionDestinations()).toHaveLength(0);
    expect(window.localStorage.getItem(DRAFT_KEY)).not.toBeNull();
  });
});

describe("027 US1 duplicate protection", () => {
  it("admits one create for a rapid double click", async () => {
    const d = deferred<SessionRow>();
    createSpy.mockReturnValue(d.promise);
    seedDraft(futsalForm());
    await renderWizard();

    fireEvent.click(createButton());
    fireEvent.click(createButton());

    expect(createSpy).toHaveBeenCalledTimes(1);
  });

  it("keeps the session when secondary lineup setup fails", async () => {
    createSpy.mockResolvedValue(sessionRow());
    saveLineupSpy.mockRejectedValue(new Error("network down"));
    seedDraft(futsalForm({ lineup: { enabled: true, teamCount: 2, formationName: null } }));
    await renderWizard();

    fireEvent.click(createButton());

    await waitFor(() => expect(saveLineupSpy).toHaveBeenCalledTimes(1));
    expect(createSpy).toHaveBeenCalledTimes(1);
    await waitFor(() =>
      expect(toastMock.message).toHaveBeenCalledWith(expect.stringMatching(/lineup didn't save/i)),
    );
    expect(toastMock.error).not.toHaveBeenCalledWith(expect.stringMatching(/failed to create/i));

    await waitFor(() => expect(sessionDestinations()).toHaveLength(1), { timeout: 4000 });
    expect(sessionDestinations()[0].params).toEqual({ sessionId: SESSION_ID });
  });
});

describe("Spec036 R88 lost-response reconciliation", () => {
  it("finds an already committed session without issuing a second create", async () => {
    createSpy.mockRejectedValue(new TypeError("Failed to fetch"));
    checkCommitSpy.mockResolvedValue({ status: "found", id: SESSION_ID });
    seedDraft(futsalForm());
    await renderWizard();

    fireEvent.click(createButton());
    await waitFor(() => expect(checkCommitSpy).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(sessionDestinations()).toHaveLength(1), { timeout: 4500 });

    expect(createSpy).toHaveBeenCalledTimes(1);
    expect(checkCommitSpy.mock.calls[0][0].data).toMatchObject({
      title: "Futsal Night",
      start_at: expect.stringContaining("2030-11-01"),
      attempted_at: expect.any(String),
    });
    expect(sessionDestinations()[0].params).toEqual({ sessionId: SESSION_ID });
    expect(window.localStorage.getItem(DRAFT_KEY)).toBeNull();
  });

  it("does not trust an ambiguous or unverified recovered session id", async () => {
    createSpy.mockRejectedValue(new TypeError("Network error"));
    checkCommitSpy.mockResolvedValue({ status: "found", id: "optimistic-invalid" });
    seedDraft(futsalForm());
    await renderWizard();

    fireEvent.click(createButton());
    await waitFor(() => expect(checkCommitSpy).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByText(/couldn't confirm your session/i)).toBeTruthy());
    expect(createSpy).toHaveBeenCalledTimes(1);
    expect(sessionDestinations()).toHaveLength(0);
    expect(window.localStorage.getItem(DRAFT_KEY)).not.toBeNull();
  });
});

describe("Spec036 R89 — SSR-hydrated wizard client auth gate", () => {
  it("shows only account checking and navigates a signed-out visitor to login, never the editor", async () => {
    authGate.user = null;
    const { Route } = await import("@/routes/sessions.new");
    const Page = (Route as any).options.component as React.ComponentType;
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={qc}><Page /></QueryClientProvider>);

    expect(screen.queryByTestId("session-create-wizard")).toBeNull();
    expect(screen.getByText(/Checking your account before opening the host wizard/i)).toBeTruthy();
    await waitFor(() => expect(navigateSpy).toHaveBeenCalledWith(expect.objectContaining({
      to: "/login",
      search: { redirect: "/sessions/new" },
      replace: true,
    })));
    expect(screen.queryByRole("button", { name: /create session/i })).toBeNull();
  });
});

describe("R89 slow auth boot is not an anonymous verdict", () => {
  it("keeps the editor closed during an unconfirmed boot, then opens on a real authenticated event", async () => {
    authGate.user = null;
    authGate.confirmed = false;
    seedDraft(futsalForm());
    const { Route } = await import("@/routes/sessions.new");
    const Page = (Route as any).options.component as React.ComponentType;
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={qc}><Page /></QueryClientProvider>);

    await act(async () => Promise.resolve());
    expect(navigateSpy).not.toHaveBeenCalledWith(expect.objectContaining({ to: "/login" }));
    expect(screen.queryByTestId("session-create-wizard")).toBeNull();

    await act(async () => {
      authGate.user = { id: "user-1" };
      authGate.confirmed = true;
      authGate.listeners.forEach((fn) => fn());
    });
    expect(await screen.findByText(/Step 5 of 5/)).toBeTruthy();
    expect(navigateSpy).not.toHaveBeenCalledWith(expect.objectContaining({ to: "/login" }));
  });
});

function paidSplitFutsalForm() {
  return futsalForm({
    fee_mode: "fixed",
    fee_cents: 1800,
    payment_qr_url: "https://example.test/storage/v1/object/sign/manual-payments/private-qr",
    payment_qr_verified: true,
    split_halves: {
      enabled: true,
      halves_count: 2,
      segment_minutes_note: 25,
      currency: "MYR",
      tiers: [
        { halves: 1, price_cents: 1200 },
        { halves: 2, price_cents: 1800 },
      ],
    },
    lineup: { enabled: true, teamCount: 2, formationName: null },
  });
}

describe("Spec036 R90 — paid split QR preflight before any optimistic creation", () => {
  it("rejects an unreadable QR without creating a session or showing false completion", async () => {
    qrPreflightSpy.mockResolvedValue({ ok: false, code: "SPLIT_HALVES_QR_UNREADABLE" });
    seedDraft(paidSplitFutsalForm());
    await renderWizard();
    fireEvent.click(createButton());
    await waitFor(() => expect(qrPreflightSpy).toHaveBeenCalledTimes(1));
    expect(createSpy).not.toHaveBeenCalled();
    expect(screen.queryByTestId("session-create-recovery")).toBeNull();
    expect(toastMock.error).toHaveBeenCalledWith(expect.stringMatching(/saved image pixels do not contain a QR the server can decode/i));
    expect(window.localStorage.getItem(DRAFT_KEY)).not.toBeNull();
  });
  it("sends exactly one canonical paid create only after verified QR", async () => {
    createSpy.mockResolvedValue(sessionRow());
    seedDraft(paidSplitFutsalForm());
    await renderWizard();
    fireEvent.click(createButton());
    await waitFor(() => expect(qrPreflightSpy).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(createSpy).toHaveBeenCalledTimes(1));
    expect(createSpy.mock.calls[0][0].data).toMatchObject({
      fee_cents: 1800,
      split_halves: expect.objectContaining({ halves_count: 2 }),
    });
    expect(qrPreflightSpy.mock.invocationCallOrder[0]).toBeLessThan(createSpy.mock.invocationCallOrder[0]);
  });
});
