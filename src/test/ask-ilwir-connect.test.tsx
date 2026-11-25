/**
 * Integration tests for /ask-ilwir/connect:
 *   - Renders Not connected / Connected states
 *   - Acknowledged revocation plus status readback shows Not connected
 *   - Uncertain disconnect surfaces safe retry + dismiss UI; readback controls status
 *   - Broadcast/message callback triggers immediate re-check
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import * as React from "react";
import type { McpDisconnectResult } from "@/lib/mcp-disconnect";
import { render, screen, cleanup, fireEvent, act, waitFor } from "@testing-library/react";

// --- Mocks ------------------------------------------------------------------

const { getSessionMock, channelMock } = vi.hoisted(() => ({
  getSessionMock: vi.fn(async () => ({
    data: { session: { user: { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1" } } },
  })),
  channelMock: {
    on: vi.fn().mockReturnThis(),
    subscribe: vi.fn().mockReturnThis(),
  },
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getSession: () => getSessionMock(),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
    },
    from: () => ({ insert: vi.fn(async () => ({ error: null })) }),
    channel: vi.fn(() => channelMock),
    removeChannel: vi.fn(),
  },
}));

vi.mock("@/lib/auth", () => ({
  useAuth: () => ({
    loading: false,
    isConfirmedAuthenticated: true,
    user: { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1" },
    actorRevision: 1,
  }),
}));
vi.mock("@/lib/current-user", () => ({
  currentSession: async () => (await getSessionMock()).data.session,
  currentUserId: async () => (await getSessionMock()).data.session.user.id,
}));

const fetchStatusMock = vi.fn();
const disconnectMock = vi.fn();
vi.mock("@tanstack/react-start", () => ({
  useServerFn: (fn: unknown) =>
    fn === "__status__" ? fetchStatusMock : fn === "__disconnect__" ? disconnectMock : fn,
}));
vi.mock("@/lib/mcp-connect.functions", () => ({
  getMcpConnectionStatus: "__status__",
  disconnectMcp: "__disconnect__",
}));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => () => ({}),
  // The shared connect guide renders a revoke Link (026 T039). The mock was
  // written before anything on this route linked, so it simply lacked it.
  Link: ({
    children,
    to,
    ...rest
  }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { to?: string }) => (
    <a href={typeof to === "string" ? to : "#"} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), message: vi.fn() },
}));

import { ConnectPage } from "@/routes/ask-ilwir.connect";

const ACTOR = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const CLIENT = "11111111-1111-4111-8111-111111111111";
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

// confirm() → auto-accept
beforeEach(() => {
  vi.stubGlobal("confirm", () => true);
  fetchStatusMock.mockReset();
  disconnectMock.mockReset();
  getSessionMock.mockClear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("/ask-ilwir/connect — connection status UI", () => {
  it("shows Not connected when there are no active consents", async () => {
    fetchStatusMock.mockResolvedValue({
      connected: false,
      consents: 0,
      lastToolCallAt: null,
      activeClients: [],
    });
    render(<ConnectPage />);
    await waitFor(() => expect(screen.getByText("Not connected")).toBeInTheDocument());
    expect(screen.queryByRole("button", { name: /^disconnect$/i })).toBeNull();
  });

  it("shows Connected and Disconnect button when consents exist", async () => {
    fetchStatusMock.mockResolvedValue({
      connected: true,
      consents: 1,
      lastToolCallAt: null,
      activeClients: [{ client_id: CLIENT, granted_at: null }],
    });
    render(<ConnectPage />);
    await waitFor(() => expect(screen.getByText("Connected")).toBeInTheDocument());
    expect(screen.getByRole("button", { name: /disconnect/i })).toBeInTheDocument();
  });
});

describe("/ask-ilwir/connect — disconnect flow", () => {
  it("success: acknowledges revocation and readback shows Not connected", async () => {
    fetchStatusMock
      .mockResolvedValueOnce({
        connected: true,
        consents: 1,
        lastToolCallAt: null,
        activeClients: [{ client_id: CLIENT, granted_at: null }],
      })
      .mockResolvedValue({
        connected: false,
        consents: 0,
        lastToolCallAt: null,
        activeClients: [],
      });
    disconnectMock.mockResolvedValue(REVOKED);

    render(<ConnectPage />);
    await waitFor(() => screen.getByRole("button", { name: /disconnect/i }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /disconnect/i }));
    });
    await waitFor(() => expect(disconnectMock).toHaveBeenCalledTimes(1));
    expect(disconnectMock).toHaveBeenCalledWith({ data: { expectedUserId: ACTOR } });
    await waitFor(() => expect(screen.getByText("Not connected")).toBeInTheDocument());
    expect(screen.queryByTestId("disconnect-error")).toBeNull();
  });

  it("failure: shows retry+dismiss, keeps state Connected", async () => {
    fetchStatusMock.mockResolvedValue({
      connected: true,
      consents: 1,
      lastToolCallAt: null,
      activeClients: [{ client_id: CLIENT, granted_at: null }],
    });
    disconnectMock.mockRejectedValueOnce(new Error("consent revocation error"));

    render(<ConnectPage />);
    await waitFor(() => screen.getByRole("button", { name: /disconnect/i }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /disconnect/i }));
    });
    const err = await screen.findByTestId("disconnect-error");
    expect(err).toHaveTextContent(/disconnect result could not be verified/i);
    expect(err).not.toHaveTextContent(/consent revocation error/i);
    expect(screen.getByRole("button", { name: /retry/i })).toBeInTheDocument();
    // The successful status readback still reports Connected.
    expect(screen.getByText("Connected")).toBeInTheDocument();

    // Acknowledged retry plus successful readback clears the error and status.
    disconnectMock.mockResolvedValueOnce(REVOKED);
    fetchStatusMock.mockResolvedValue({
      connected: false,
      consents: 0,
      lastToolCallAt: null,
      activeClients: [],
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /retry/i }));
    });
    await waitFor(() => expect(screen.queryByTestId("disconnect-error")).toBeNull());
    await waitFor(() => expect(screen.getByText("Not connected")).toBeInTheDocument());
  });

  it("failure: Dismiss clears the error UI without disconnecting", async () => {
    fetchStatusMock.mockResolvedValue({
      connected: true,
      consents: 1,
      lastToolCallAt: null,
      activeClients: [{ client_id: CLIENT, granted_at: null }],
    });
    disconnectMock.mockRejectedValueOnce(new Error("boom"));

    render(<ConnectPage />);
    await waitFor(() => screen.getByRole("button", { name: /disconnect/i }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /disconnect/i }));
    });
    const err = await screen.findByTestId("disconnect-error");
    const dismiss = err.querySelector("button:last-of-type") as HTMLButtonElement;
    await act(async () => {
      fireEvent.click(dismiss);
    });
    expect(screen.queryByTestId("disconnect-error")).toBeNull();
  });
});

describe("/ask-ilwir/connect — approval callback", () => {
  it("window 'message' with ilwir:mcp:approved re-fetches status", async () => {
    fetchStatusMock.mockResolvedValue({
      connected: false,
      consents: 0,
      lastToolCallAt: null,
      activeClients: [],
    });
    render(<ConnectPage />);
    await waitFor(() => expect(fetchStatusMock).toHaveBeenCalled());
    fetchStatusMock.mockClear();
    fetchStatusMock.mockResolvedValue({
      connected: true,
      consents: 1,
      lastToolCallAt: null,
      activeClients: [{ client_id: CLIENT, granted_at: null }],
    });
    await act(async () => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: { type: "ilwir:mcp:approved" },
          origin: window.location.origin,
        }),
      );
    });
    await waitFor(() => expect(fetchStatusMock).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByText("Connected")).toBeInTheDocument());
  });

  it("ignores ilwir:mcp:approved from a cross-origin sender", async () => {
    fetchStatusMock.mockResolvedValue({
      connected: false,
      consents: 0,
      lastToolCallAt: null,
      activeClients: [],
    });
    render(<ConnectPage />);
    await waitFor(() => expect(fetchStatusMock).toHaveBeenCalled());
    fetchStatusMock.mockClear();
    await act(async () => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: { type: "ilwir:mcp:approved" },
          origin: "https://evil.example",
        }),
      );
    });
    await new Promise((r) => setTimeout(r, 50));
    expect(fetchStatusMock).not.toHaveBeenCalled();
  });
});
