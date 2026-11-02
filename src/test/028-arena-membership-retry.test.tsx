// @vitest-environment happy-dom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  calls: 0,
  allowed: true,
  arenaAvailable: false,
  isHost: true,
  canControl: true,
  startCalls: [] as unknown[],
  startFailure: false,
  resolveFirst: null as null | (() => void),
  firstRead: null as null | Promise<void>,
}));
const sessionId = "33333333-3333-4333-8333-333333333333";
const hostId = "11111111-1111-4111-8111-111111111111";

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => ({ options, useParams: () => ({ sessionId }) }),
  Link: ({ children, ...props }: any) => <a href="#session" className={props.className}>{children}</a>,
}));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const chain = { middleware: () => chain, inputValidator: () => chain,
      handler: (fn: (...args: any[]) => unknown) => fn };
    return chain;
  },
  useServerFn: (handler: unknown) => handler,
  createMiddleware: () => ({ server: () => ({}) }),
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/membership.functions", () => ({
  resolveActiveMembershipTier: async () => {
    state.calls++;
    if (state.calls === 1) {
      await state.firstRead;
      return { ok: false, reason: "synthetic membership read failed" };
    }
    return { ok: true, tier: "pro" };
  },
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: () => query("profiles") },
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/integrations/supabase/safe-channel", () => ({ safeSubscribe: vi.fn(), safeRemoveChannel: vi.fn() }));
// Browser compilation replaces createServerFn handlers with HTTP proxies. This
// fixture invokes the real server-only metadata boundary that the handler uses.
vi.mock("@/lib/session-arena.functions", () => ({
  getArenaState: async ({ data }: { data: { session_id: string } }) => {
    const { loadSessionMeta } = await import("@/lib/session-arena-meta.server");
    const meta = await loadSessionMeta(userClient as any, data.session_id, hostId, "view");
    return {
      session: { sport: meta.sport }, state: null, scorekeepers: [], teams: [], recent: [],
      arenaAvailable: state.arenaAvailable, isHost: state.isHost, canControl: state.canControl,
      isStaff: false, arenaOpensAtMs: Date.now() + 60000,
      arenaLockReason: "not_open_yet", hasProArena: meta.host_tier === "pro", trialAvailable: false,
      arenaConfig: { engine: "clock_goal", scoreUnitLabel: "Goal" },
    };
  },
  startClock: (args: unknown) => {
    state.startCalls.push(args);
    return state.startFailure ? Promise.reject(new Error("unavailable")) : new Promise(() => {});
  },
  pauseClock: vi.fn(), resumeClock: vi.fn(), resetClock: vi.fn(),
  adjustScore: vi.fn(), endGameAndRotate: vi.fn(), setArenaConfig: vi.fn(), recordGoal: vi.fn(),
  undoLastGoal: vi.fn(), setGameMvp: vi.fn(), finalizeSessionArena: vi.fn(), getArenaMatchRecords: vi.fn(),
  editGameRecord: vi.fn(), reopenGame: vi.fn(), appointScorekeeper: vi.fn(), removeScorekeeper: vi.fn(),
  startProArenaTrial: vi.fn(),
}));

function query(table: string) {
  const finish = async () => {
    if (table === "sessions") return { data: {
      host_id: hostId, title: "Session", status: "scheduled", is_golden: false,
      sport_id: null, flex_match_id: null, start_at: "2099-01-01T00:00:00Z", end_at: null,
    }, error: null };
    if (table === "profiles" || table === "session_match_state") return { data: null, error: null };
    return { data: [], error: null };
  };
  const q: any = {
    select: () => q, eq: () => q, order: () => q, limit: () => q,
    maybeSingle: finish,
    then: (resolve: (result: unknown) => unknown, reject: (error: unknown) => unknown) => finish().then(resolve, reject),
  };
  return q;
}
const userClient = {
  from: (table: string) => query(table),
  rpc: async () => ({ data: state.allowed, error: null }),
};

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 503 })));
  state.calls = 0;
  state.allowed = true;
  state.arenaAvailable = false; state.isHost = true; state.canControl = true;
  state.startCalls = []; state.startFailure = false;
  state.firstRead = new Promise<void>((resolve) => { state.resolveFirst = resolve; });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

async function mount(surface: "screen" | "launcher") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, throwOnError: true, gcTime: 0 } } });
  if (surface === "screen") {
    const { Route } = await import("@/routes/sessions_.$sessionId.arena");
    const Page = (Route as any).options.component;
    render(<QueryClientProvider client={client}><Page /></QueryClientProvider>);
  } else {
    const { ArenaLauncher } = await import("@/components/sessions/host/ArenaLauncher");
    render(<QueryClientProvider client={client}><ArenaLauncher sessionId={sessionId} /></QueryClientProvider>);
  }
  return client;
}

describe("Arena membership-read failures", () => {
  it.each(["screen", "launcher"] as const)("shows loading, an actionable error, then recovers on %s", async (surface) => {
    await mount(surface);
    expect(screen.getByText("Loading Arena…")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    state.resolveFirst?.();
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not load Arena");
    expect(screen.queryByText("Loading Arena…")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    if (surface === "screen") {
      expect(await screen.findByText("Arena opens 30 minutes before kickoff")).toBeInTheDocument();
    } else {
      expect(await screen.findByText("Open Arena display")).toBeInTheDocument();
    }
    expect(state.calls).toBeGreaterThanOrEqual(2);
  });

  it("shows unavailable instead of zero scores to a nonparticipant in a visible public session", async () => {
    state.allowed = false;
    await mount("screen");
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not load Arena");
    expect(screen.getByText("Arena is available to session participants and scorekeepers.")).toBeInTheDocument();
    expect(screen.queryByText("0 - 0")).not.toBeInTheDocument();
    expect(state.calls).toBe(0);
  });

  it("hides cached Arena data when a later access check denies the viewer", async () => {
    state.calls = 1;
    const client = await mount("screen");
    expect(await screen.findByText("Arena opens 30 minutes before kickoff")).toBeInTheDocument();
    state.allowed = false;
    await act(async () => { await client.invalidateQueries({ queryKey: ["arena-state", sessionId] }); });
    expect(await screen.findByRole("alert")).toHaveTextContent("participants and scorekeepers");
    expect(screen.queryByText("Arena opens 30 minutes before kickoff")).not.toBeInTheDocument();
  });

  it("shows no score for an initial no-row host while preserving the start control", async () => {
    state.calls = 1; state.arenaAvailable = true;
    await mount("screen");
    expect(await screen.findByText("Live score unavailable")).toBeInTheDocument();
    expect(screen.queryByText("0 - 0")).not.toBeInTheDocument();
    expect(screen.queryByText("0")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Start clock" }));
    await waitFor(() => expect(state.startCalls).toEqual([expect.objectContaining({ data: expect.objectContaining({ session_id: sessionId, clientNowMs: expect.any(Number) }) })]));
  });

  it("never fabricates a score if access is lost between authorization and the state read", async () => {
    // The checked session stays visible to the earlier auth request, but the
    // later RLS-scoped state read is null after membership is revoked.
    state.calls = 1; state.arenaAvailable = true; state.isHost = false; state.canControl = false;
    await mount("screen");
    expect(await screen.findByText("Live score unavailable")).toBeInTheDocument();
    expect(screen.queryByText("0 - 0")).not.toBeInTheDocument();
    expect(screen.queryByText("0")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Start clock" })).not.toBeInTheDocument();
  });

  it("reports a failed attempt to initialize the clock without showing a score", async () => {
    state.calls = 1; state.arenaAvailable = true; state.startFailure = true;
    await mount("screen");
    await screen.findByText("Live score unavailable");
    fireEvent.click(screen.getByRole("button", { name: "Start clock" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not start the clock");
    expect(screen.queryByText("0 - 0")).not.toBeInTheDocument();
  });
});
