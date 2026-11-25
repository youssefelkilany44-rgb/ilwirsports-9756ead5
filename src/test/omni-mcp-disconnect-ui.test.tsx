// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import type { McpConnectionStatus } from "@/lib/mcp-connect.functions";
import type { McpDisconnectResult } from "@/lib/mcp-disconnect";

const state = vi.hoisted(() => ({
  fetchStatus: vi.fn(),
  disconnect: vi.fn(),
  analytics: vi.fn(),
  broadcast: vi.fn(),
  actorId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
  actorRevision: 1,
}));
vi.mock("@tanstack/react-start", () => ({
  useServerFn: (fn: unknown) => (fn === "status" ? state.fetchStatus : state.disconnect),
}));
vi.mock("@/lib/mcp-connect.functions", () => ({
  getMcpConnectionStatus: "status",
  disconnectMcp: "disconnect",
}));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => () => ({ useSearch: () => ({}) }),
}));
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({
    loading: false,
    isConfirmedAuthenticated: true,
    user: { id: state.actorId },
    actorRevision: state.actorRevision,
  }),
}));
vi.mock("@/lib/current-user", () => ({
  currentSession: async () => ({ user: { id: state.actorId } }),
  currentUserId: async () => state.actorId,
}));
vi.mock("@/integrations/supabase/client", () => {
  interface Channel {
    on(): Channel;
    subscribe(): Channel;
  }
  const channel: Channel = { on: () => channel, subscribe: () => channel };
  return {
    supabase: {
      from: () => ({ insert: state.analytics }),
      channel: () => channel,
      removeChannel: async () => undefined,
    },
  };
});
vi.mock("@/components/connect/ConnectGuideSteps", () => ({ ConnectGuideSteps: () => <div /> }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), message: vi.fn() } }));
import { ConnectPage } from "@/routes/ask-ilwir.connect";

const USER_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const USER_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1";
const CLIENT = "11111111-1111-4111-8111-111111111111";
const PRIVATE = "PRIVATE_RAW_PROVIDER_OR_TRANSPORT_DETAIL";
const CONNECTED: McpConnectionStatus = {
  connected: true,
  consents: 1,
  lastToolCallAt: null,
  activeClients: [{ client_id: CLIENT, granted_at: null }],
};
const DISCONNECTED: McpConnectionStatus = {
  connected: false,
  consents: 0,
  lastToolCallAt: null,
  activeClients: [],
};
const REVOKED: McpDisconnectResult = {
  outcome: "revoked",
  scope: "current_user_active_grants",
  selected: 1,
  revoked: 1,
  remaining: 0,
  observation: "after_attempt",
  reason: null,
  clients: [{ client_id: CLIENT, receipt: "acknowledged", active_after: false }],
  access_tokens: "may_remain_valid_until_expiry",
};
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
async function start() {
  const page = render(<ConnectPage />);
  await screen.findByText(/^Connected(?: ·|$)/);
  fireEvent.click(screen.getByRole("button", { name: /^disconnect$/i }));
  return page;
}
beforeEach(() => {
  vi.resetAllMocks();
  state.actorId = USER_A;
  state.actorRevision = 1;
  state.fetchStatus.mockResolvedValue(CONNECTED);
  state.disconnect.mockResolvedValue(REVOKED);
  state.analytics.mockResolvedValue({ error: null });
  vi.stubGlobal(
    "confirm",
    vi.fn(() => true),
  );
  vi.stubGlobal(
    "BroadcastChannel",
    class {
      onmessage: ((event: MessageEvent) => void) | null = null;
      postMessage(message: unknown) {
        state.broadcast(message);
      }
      close() {}
    },
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("actual connection page revocation receipts", () => {
  it("states the all-app scope, binds intent to the actor, and preserves status until real readback", async () => {
    const reloaded = deferred<McpConnectionStatus>();
    state.fetchStatus
      .mockResolvedValueOnce(CONNECTED)
      .mockImplementationOnce(() => reloaded.promise);
    await start();
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        "Authorizations revoked",
        expect.objectContaining({
          description: expect.stringContaining(
            "Existing access tokens may still work until they expire.",
          ),
        }),
      ),
    );
    expect(confirm).toHaveBeenCalledWith(
      expect.stringContaining("all current ILWIR app authorizations"),
    );
    expect(state.disconnect).toHaveBeenCalledWith({ data: { expectedUserId: USER_A } });
    expect(screen.queryByText(/^Not connected$/)).toBeNull();
    expect(state.broadcast).toHaveBeenCalledWith({ type: "revoked" });
    await act(async () => reloaded.resolve(DISCONNECTED));
    await screen.findByText(/^Not connected$/);
    expect(screen.queryByTestId("disconnect-error")).toBeNull();
  });
  it("does not turn an empty grant list into a successful revocation claim", async () => {
    state.disconnect.mockResolvedValue({
      ...REVOKED,
      outcome: "no_active_grants",
      selected: 0,
      revoked: 0,
      observation: "initial",
      clients: [],
    } satisfies McpDisconnectResult);
    state.fetchStatus.mockResolvedValueOnce(CONNECTED).mockResolvedValue(DISCONNECTED);
    await start();
    await waitFor(() =>
      expect(toast.message).toHaveBeenCalledWith(
        "No active authorizations found",
        expect.objectContaining({
          description: expect.stringContaining("No revocation was performed."),
        }),
      ),
    );
    expect(toast.success).not.toHaveBeenCalled();
    expect(state.broadcast).not.toHaveBeenCalled();
  });
  it("shows partial revocation without forcing a disconnected state", async () => {
    state.disconnect.mockResolvedValue({
      ...REVOKED,
      outcome: "incomplete",
      selected: 2,
      remaining: 1,
      reason: "grants_remaining",
    } satisfies McpDisconnectResult);
    await start();
    const alert = await screen.findByTestId("disconnect-error");
    expect(alert.textContent).toContain("1 revocation acknowledged");
    expect(alert.textContent).toContain("1 active authorization remains");
    expect(toast.success).not.toHaveBeenCalled();
    await screen.findByText(/^Connected(?: ·|$)/);
    expect(screen.queryByText(/^Not connected$/)).toBeNull();
  });
  it("retains an acknowledged partial effect when completion/readback is unavailable", async () => {
    state.disconnect.mockResolvedValue({
      ...REVOKED,
      outcome: "unverified",
      remaining: null,
      observation: "unavailable",
      reason: "readback_unavailable",
      clients: [{ client_id: CLIENT, receipt: "acknowledged", active_after: null }],
    } satisfies McpDisconnectResult);
    await start();
    const alert = await screen.findByTestId("disconnect-error");
    expect(alert.textContent).toContain("1 revocation acknowledged");
    expect(alert.textContent).toContain("could not be verified");
    expect(alert.textContent).not.toContain("No revocation request was sent");
    expect(toast.success).not.toHaveBeenCalled();
  });
  it("keeps a 404 with observed absence unconfirmed instead of claiming successful deletion", async () => {
    state.disconnect.mockResolvedValue({
      ...REVOKED,
      outcome: "unverified",
      revoked: 0,
      reason: "provider_not_acknowledged",
      clients: [{ client_id: CLIENT, receipt: "not_found", active_after: false }],
    } satisfies McpDisconnectResult);
    state.fetchStatus.mockResolvedValueOnce(CONNECTED).mockResolvedValue(DISCONNECTED);
    await start();
    expect((await screen.findByTestId("disconnect-error")).textContent).toContain(
      "0 revocations acknowledged",
    );
    expect(toast.success).not.toHaveBeenCalled();
    expect(state.broadcast).not.toHaveBeenCalled();
  });
  it("describes a failure before dispatch as not applied and requires fresh confirmation for a retry", async () => {
    state.disconnect.mockResolvedValue({
      ...REVOKED,
      outcome: "not_applied",
      selected: null,
      revoked: 0,
      remaining: null,
      observation: "unavailable",
      reason: "grant_list_unavailable",
      clients: [],
    } satisfies McpDisconnectResult);
    await start();
    expect((await screen.findByTestId("disconnect-error")).textContent).toContain(
      "No revocation request was sent",
    );
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /^retry$/i }).hasAttribute("disabled")).toBe(false),
    );
    fireEvent.click(screen.getByRole("button", { name: /^retry$/i }));
    await waitFor(() => expect(state.disconnect).toHaveBeenCalledTimes(2));
    expect(confirm).toHaveBeenCalledTimes(2);
  });
  it("treats a transport exception as uncertain and does not display or record raw details", async () => {
    state.disconnect.mockRejectedValue(new Error(PRIVATE));
    await start();
    const alert = await screen.findByTestId("disconnect-error");
    expect(alert.textContent).toContain("Some authorizations may have been revoked");
    expect(alert.textContent).not.toContain(PRIVATE);
    expect(
      JSON.stringify([vi.mocked(toast.error).mock.calls, state.analytics.mock.calls]),
    ).not.toContain(PRIVATE);
    expect(toast.success).not.toHaveBeenCalled();
  });
  it("does not force a false status when the reload itself fails", async () => {
    state.fetchStatus
      .mockResolvedValueOnce(CONNECTED)
      .mockRejectedValue(
        new Error("MCP connection status is unavailable. Try checking again later."),
      );
    await start();
    await screen.findByText(/^Connection status unavailable$/);
    expect(screen.queryByText(/^Not connected$/)).toBeNull();
  });
  it.each([
    { completion: "resolve", changeActor: true },
    { completion: "reject", changeActor: true },
    { completion: "resolve", changeActor: false },
    { completion: "reject", changeActor: false },
  ] as const)(
    "ignores an old identity generation's late completion %j",
    async ({ completion, changeActor }) => {
      const operation = deferred<McpDisconnectResult>();
      state.disconnect.mockImplementation(() => operation.promise);
      const page = await start();
      await waitFor(() => expect(state.disconnect).toHaveBeenCalledTimes(1));
      if (changeActor) state.actorId = USER_B;
      state.actorRevision += 1;
      page.rerender(<ConnectPage />);
      await waitFor(() => expect(state.fetchStatus).toHaveBeenCalledTimes(2));
      await act(async () => {
        if (completion === "resolve") operation.resolve(REVOKED);
        else operation.reject(new Error(PRIVATE));
      });
      expect(toast.success).not.toHaveBeenCalled();
      expect(toast.error).not.toHaveBeenCalled();
      expect(toast.message).not.toHaveBeenCalled();
      expect(state.broadcast).not.toHaveBeenCalled();
      expect(state.fetchStatus).toHaveBeenCalledTimes(2);
      expect(screen.queryByTestId("disconnect-error")).toBeNull();
      await screen.findByText(/^Connected(?: ·|$)/);
    },
  );
  it("does not dispatch when the user cancels the existing confirmation", async () => {
    vi.mocked(confirm).mockReturnValue(false);
    await start();
    expect(state.disconnect).not.toHaveBeenCalled();
  });
  it("does not launch a second mutation while the first is pending", async () => {
    const operation = deferred<McpDisconnectResult>();
    state.disconnect.mockImplementation(() => operation.promise);
    await start();
    fireEvent.click(screen.getByRole("button", { name: /^disconnect$/i }));
    expect(state.disconnect).toHaveBeenCalledTimes(1);
    await act(async () => operation.resolve(REVOKED));
  });
});
