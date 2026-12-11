import React from "react";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const listSpy = vi.hoisted(() => vi.fn());

vi.mock("@tanstack/react-start", () => ({
  useServerFn: (fn: unknown) => fn,
  createIsomorphicFn: () => {
    const iso = Object.assign(() => null, {
      client: (_fn: unknown): unknown => iso,
      server: (_fn: unknown): unknown => iso,
    });
    return iso;
  },
}));

vi.mock("@/lib/sessions.functions", () => ({
  listSessionAccessRequests: (...args: unknown[]) => listSpy(...args),
  decideSessionAccessRequest: vi.fn(),
  decideAllPendingSessionAccessRequests: vi.fn(),
  getSessionAccessStats: vi.fn(async () => null),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    channel: () => {
      const channel = {
        on: () => channel,
        subscribe: vi.fn(),
      };
      return channel;
    },
    removeChannel: vi.fn(),
  },
}));

vi.mock("@/integrations/supabase/safe-channel", () => ({
  safeSubscribe: vi.fn(),
  safeRemoveChannel: vi.fn(),
}));

vi.mock("@/components/identity/PlayerChip", () => ({
  PlayerChip: () => null,
}));

import { SessionAccessRequestsSection } from "@/components/sessions/SessionAccessRequestsSection";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it("shows the access-request failure and its reason instead of an empty list", async () => {
  const sessionId = "44882c5e-45a0-428d-87b6-91c3bca75c89";
  const reason = "listSessionAccessRequests: request query failed — column session_access_requests.statuss does not exist";
  listSpy.mockRejectedValue(new Error(reason));
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  try {
    render(
      <QueryClientProvider client={queryClient}>
        <SessionAccessRequestsSection sessionId={sessionId} />
      </QueryClientProvider>,
    );

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Couldn't load access requests.");
    expect(alert.textContent).toContain(reason);
    expect(screen.queryByText("No access requests yet.")).toBeNull();
    expect(listSpy).toHaveBeenCalledWith({ data: { session_id: sessionId } });
  } finally {
    cleanup();
    queryClient.clear();
  }
});