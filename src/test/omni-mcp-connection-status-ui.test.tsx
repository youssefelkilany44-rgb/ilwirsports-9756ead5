// @vitest-environment happy-dom
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { type QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { QueryErrorBoundary } from "@/components/QueryErrorBoundary";
import { createAppQueryClient } from "@/lib/query-client";
import { toast } from "sonner";
import type { McpConnectionStatus } from "@/lib/mcp-connect.functions";

const state = vi.hoisted(() => ({
  fetchStatus: vi.fn(),
  disconnect: vi.fn(),
  logQueryError: vi.fn(),
  reportClientError: vi.fn(),
  queryToast: vi.fn(),
  actorId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
  actorRevision: 1,
  components: {} as Record<string, React.ComponentType | undefined>,
}));
vi.mock("@/lib/query-logger", () => ({ logQueryError: state.logQueryError }));
vi.mock("@/lib/error-reporter", () => ({ reportClientError: state.reportClientError }));
vi.mock("@tanstack/react-start", () => ({
  useServerFn: (fn: unknown) => (fn === "status" ? state.fetchStatus : state.disconnect),
}));
vi.mock("@/lib/mcp-connect.functions", () => ({
  getMcpConnectionStatus: "status",
  disconnectMcp: "disconnect",
}));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: (path: string) => (config: { component: React.ComponentType }) => {
    state.components[path] = config.component;
    return { useSearch: () => ({}) };
  },
  Link: ({
    to,
    children,
    ...rest
  }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { to?: string }) => (
    <a href={to ?? "#"} {...rest}>
      {children}
    </a>
  ),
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
      from: () => ({ insert: async () => ({ error: null }) }),
      channel: () => channel,
      removeChannel: async () => undefined,
    },
  };
});
vi.mock("@/components/connect/ConnectGuideSteps", () => ({
  ConnectGuideSteps: () => <div data-testid="connect-guide" />,
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), message: vi.fn() } }));

import { ConnectPage } from "@/routes/ask-ilwir.connect";
import "@/routes/ask-ilwir";

const ACTOR_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const ACTOR_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1";
const CACHE = "ilwir.mcpConnectionStatus.v1";
const CONNECTED: McpConnectionStatus = {
  connected: true,
  consents: 1,
  lastToolCallAt: null,
  activeClients: [{ client_id: "synthetic-client", granted_at: null }],
};
const DISCONNECTED: McpConnectionStatus = {
  connected: false,
  consents: 0,
  lastToolCallAt: null,
  activeClients: [],
};
const UNAVAILABLE = "MCP connection status is unavailable. Try checking again later.";
let client: QueryClient;
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
function queryView(children: React.ReactNode) {
  return (
    <QueryClientProvider client={client}>
      <QueryErrorBoundary>{children}</QueryErrorBoundary>
    </QueryClientProvider>
  );
}
function page(kind: "ask" | "connect") {
  if (kind === "connect") return <ConnectPage />;
  const Page = state.components["/ask-ilwir"];
  if (!Page) throw new Error("Actual Ask ILWIR route component was not registered");
  return queryView(<Page />);
}
function cache(data: McpConnectionStatus, error = false, actorId = ACTOR_A, actorRevision = 1) {
  window.localStorage.setItem(
    CACHE,
    JSON.stringify({ actorId, actorRevision, data, error, at: Date.now() }),
  );
}
function switchToB() {
  state.actorId = ACTOR_B;
  state.actorRevision = 2;
}
function expectNoConnectedClaim() {
  expect(screen.queryByText(/^Connected(?: ·|$)/)).toBeNull();
}
beforeEach(() => {
  state.actorId = ACTOR_A;
  state.actorRevision = 1;
  state.fetchStatus.mockReset().mockResolvedValue(CONNECTED);
  state.disconnect.mockReset();
  state.logQueryError.mockReset();
  state.reportClientError.mockReset();
  state.queryToast.mockReset();
  vi.mocked(toast.success).mockClear();
  vi.mocked(toast.error).mockClear();
  vi.mocked(toast.message).mockClear();
  client = createAppQueryClient({ onToast: state.queryToast });
  const appDefaults = client.getDefaultOptions();
  // Keep the app's error/placeholder policies; only remove test scheduling delays.
  client.setDefaultOptions({
    ...appDefaults,
    queries: { ...appDefaults.queries, retryDelay: 0, gcTime: 0 },
  });
  window.localStorage.clear();
  vi.stubGlobal(
    "BroadcastChannel",
    class {
      onmessage: ((event: MessageEvent) => void) | null = null;
      close() {}
    },
  );
});
afterEach(() => {
  cleanup();
  client.clear();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

describe("actual connection displays and actor-bound reads", () => {
  it("retains the real app boundary for unrelated unhandled query errors", async () => {
    function UnhandledQuery() {
      useQuery({
        queryKey: ["unhandled-boundary-control"],
        queryFn: async () => {
          throw new Error("Unrelated boundary control");
        },
        retry: false,
      });
      return <p>Unrelated pending query</p>;
    }
    render(queryView(<UnhandledQuery />));
    expect(await screen.findByText("Something went wrong loading this view.")).toBeInTheDocument();
    expect(state.reportClientError).toHaveBeenCalledWith(
      expect.objectContaining({
        source: "react-query-boundary",
        message: "Unrelated boundary control",
      }),
    );
  });

  it("keeps an initial status failure local and recovers through the visible retry", async () => {
    state.fetchStatus.mockRejectedValue(new Error(UNAVAILABLE));
    render(page("ask"));
    expect(await screen.findByText("Connection status unavailable")).toBeInTheDocument();
    expect(screen.queryByText("Something went wrong loading this view.")).toBeNull();
    expectNoConnectedClaim();
    expect(screen.queryByText("Disconnected")).toBeNull();
    expect(state.reportClientError).not.toHaveBeenCalled();

    const retry = screen.getByRole("button", { name: "Retry connection status" });
    expect(retry).toBeEnabled();
    const attemptsBeforeRetry = state.fetchStatus.mock.calls.length;
    state.fetchStatus.mockResolvedValue(CONNECTED);
    fireEvent.click(retry);

    expect(await screen.findByText("Connected · 1 assistant")).toBeInTheDocument();
    expect(state.fetchStatus).toHaveBeenCalledTimes(attemptsBeforeRetry + 1);
    expect(screen.queryByText("Connection status unavailable")).toBeNull();
    expect(screen.queryByText("Something went wrong loading this view.")).toBeNull();
    expect(state.reportClientError).not.toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalledWith("Assistant connection is active");
    expect(JSON.parse(window.localStorage.getItem(CACHE) ?? "{}")).toMatchObject({
      actorId: ACTOR_A,
      actorRevision: 1,
      error: false,
      data: CONNECTED,
    });
  });

  it("shows unavailable when the consent status reader rejects", async () => {
    state.fetchStatus.mockRejectedValue(new Error(UNAVAILABLE));
    render(page("connect"));
    expect(await screen.findByText("Connection status unavailable")).toBeInTheDocument();
    expect(screen.queryByText("Not connected")).toBeNull();
    expect(screen.queryByRole("button", { name: /^disconnect$/i })).toBeNull();
    expect(state.disconnect).not.toHaveBeenCalled();
  });

  it.each([
    ["connect", CONNECTED, "Connected"],
    ["connect", DISCONNECTED, "Not connected"],
    ["ask", CONNECTED, "Connected · 1 assistant"],
    ["ask", DISCONNECTED, "Disconnected"],
  ] as const)("preserves successful %s status", async (kind, status, label) => {
    state.fetchStatus.mockResolvedValue(status);
    render(page(kind));
    expect(await screen.findByText(label)).toBeInTheDocument();
    expect(screen.queryByText("Connection status unavailable")).toBeNull();
  });

  it("does not show stale query data as Connected after a failed background check", async () => {
    render(page("ask"));
    expect(await screen.findByText("Connected · 1 assistant")).toBeInTheDocument();
    state.fetchStatus.mockRejectedValue(new Error(UNAVAILABLE));
    await act(async () => {
      await client.invalidateQueries({ queryKey: ["mcp-connection-status", ACTOR_A, 1] });
    });
    expect(await screen.findByText("Connection status unavailable")).toBeInTheDocument();
    expectNoConnectedClaim();
    expect(screen.queryByText("Disconnected")).toBeNull();
    await waitFor(() =>
      expect(JSON.parse(window.localStorage.getItem(CACHE) ?? "{}").error).toBe(true),
    );
  });

  it("does not show a cached Connected value after a failed current-actor check", async () => {
    cache(CONNECTED);
    state.fetchStatus.mockRejectedValue(new Error(UNAVAILABLE));
    render(page("ask"));
    expect(await screen.findByText("Connection status unavailable")).toBeInTheDocument();
    expectNoConnectedClaim();
  });

  it.each(["legacy", "other_actor", "old_revision", "errored"])(
    "rejects %s cached claims while the current request is pending",
    async (kind) => {
      if (kind === "legacy")
        window.localStorage.setItem(
          CACHE,
          JSON.stringify({ data: CONNECTED, error: false, at: Date.now() }),
        );
      else
        cache(
          CONNECTED,
          kind === "errored",
          kind === "other_actor" ? ACTOR_B : ACTOR_A,
          kind === "old_revision" ? 0 : 1,
        );
      const pending = deferred<McpConnectionStatus>();
      state.fetchStatus.mockReturnValue(pending.promise);
      render(page("ask"));
      await waitFor(() => expect(state.fetchStatus).toHaveBeenCalledTimes(1));
      expect(screen.getByText("Checking connection…")).toBeInTheDocument();
      expectNoConnectedClaim();
      await act(async () => {
        pending.reject(new Error(UNAVAILABLE));
      });
      expect(await screen.findByText("Connection status unavailable")).toBeInTheDocument();
      expectNoConnectedClaim();
    },
  );

  it.each(["ask", "connect"] as const)(
    "never shows A's Connected claim for B's pending or failed %s read",
    async (kind) => {
      const view = render(page(kind));
      expect(
        await screen.findByText(kind === "ask" ? "Connected · 1 assistant" : "Connected"),
      ).toBeInTheDocument();
      const pendingB = deferred<McpConnectionStatus>();
      state.fetchStatus.mockReturnValue(pendingB.promise);
      switchToB();
      view.rerender(page(kind));
      expect(screen.getByText("Checking connection…")).toBeInTheDocument();
      expectNoConnectedClaim();
      await waitFor(() => expect(state.fetchStatus).toHaveBeenCalledTimes(2));
      await act(async () => {
        pendingB.reject(new Error(UNAVAILABLE));
      });
      expect(await screen.findByText("Connection status unavailable")).toBeInTheDocument();
      expectNoConnectedClaim();
      if (kind === "ask") {
        expect(
          client
            .getQueryCache()
            .getAll()
            .map((query) => query.queryKey),
        ).toContainEqual(["mcp-connection-status", ACTOR_B, 2]);
        const stored = JSON.parse(window.localStorage.getItem(CACHE) ?? "{}");
        expect(stored).toMatchObject({ actorId: ACTOR_B, actorRevision: 2, error: true });
        expect(stored.data).toBeNull();
      }
    },
  );

  it.each(["ask", "connect"] as const)(
    "ignores A's late response after B's successful %s read",
    async (kind) => {
      const pendingA = deferred<McpConnectionStatus>();
      state.fetchStatus.mockReturnValueOnce(pendingA.promise).mockResolvedValue(DISCONNECTED);
      const view = render(page(kind));
      await waitFor(() => expect(state.fetchStatus).toHaveBeenCalledTimes(1));
      switchToB();
      view.rerender(page(kind));
      const label = kind === "ask" ? "Disconnected" : "Not connected";
      expect(await screen.findByText(label)).toBeInTheDocument();
      await act(async () => {
        pendingA.resolve(CONNECTED);
      });
      expect(screen.getByText(label)).toBeInTheDocument();
      expectNoConnectedClaim();
      if (kind === "ask") {
        expect(JSON.parse(window.localStorage.getItem(CACHE) ?? "{}")).toMatchObject({
          actorId: ACTOR_B,
          actorRevision: 2,
          data: DISCONNECTED,
        });
      }
    },
  );

  it("keeps the newest same-actor read when an earlier refresh completes late", async () => {
    const pending = deferred<McpConnectionStatus>();
    state.fetchStatus.mockReturnValueOnce(pending.promise).mockResolvedValue(DISCONNECTED);
    render(page("connect"));
    await waitFor(() => expect(state.fetchStatus).toHaveBeenCalledTimes(1));
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
    });
    expect(await screen.findByText("Not connected")).toBeInTheDocument();
    await act(async () => {
      pending.resolve(CONNECTED);
    });
    expect(screen.getByText("Not connected")).toBeInTheDocument();
    expectNoConnectedClaim();
  });

  it.each(["success", "failure"] as const)(
    "does not emit A's stale %s retry toast after B becomes active",
    async (outcome) => {
      const view = render(page("ask"));
      expect(await screen.findByText("Connected · 1 assistant")).toBeInTheDocument();
      const pendingA = deferred<McpConnectionStatus>();
      state.fetchStatus.mockReturnValueOnce(pendingA.promise).mockResolvedValue(DISCONNECTED);
      fireEvent.click(screen.getByRole("button", { name: "Retry connection status" }));
      await waitFor(() => expect(state.fetchStatus).toHaveBeenCalledTimes(2));
      switchToB();
      view.rerender(page("ask"));
      expect(await screen.findByText("Disconnected")).toBeInTheDocument();
      await act(async () => {
        if (outcome === "success") pendingA.resolve(CONNECTED);
        else pendingA.reject(new Error(UNAVAILABLE));
      });
      expectNoConnectedClaim();
      expect(screen.getByText("Disconnected")).toBeInTheDocument();
      expect(screen.queryByText("Something went wrong loading this view.")).toBeNull();
      expect(toast.success).not.toHaveBeenCalled();
      expect(toast.error).not.toHaveBeenCalled();
      expect(toast.message).not.toHaveBeenCalled();
    },
  );

  it("does not emit a retry toast after the status view unmounts", async () => {
    const view = render(page("ask"));
    expect(await screen.findByText("Connected · 1 assistant")).toBeInTheDocument();
    const pending = deferred<McpConnectionStatus>();
    state.fetchStatus.mockReturnValue(pending.promise);
    fireEvent.click(screen.getByRole("button", { name: "Retry connection status" }));
    await waitFor(() => expect(state.fetchStatus).toHaveBeenCalledTimes(2));
    view.unmount();
    await act(async () => {
      pending.resolve(CONNECTED);
    });
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
    expect(toast.message).not.toHaveBeenCalled();
  });
});
