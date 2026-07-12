/**
 * Realtime e2e: when a new private-session access request is created, the
 * host's access-request panel should refresh immediately via the Supabase
 * realtime channel — without a manual refetch — so the host sees the
 * pending row appear in the list right away.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, act } from "@testing-library/react";
import React from "react";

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

// Shared, mutable state the mocked server fn reads from. The realtime
// callback bumps this and the next refetch returns the new row.
const state: { rows: any[] } = { rows: [] };

const listFn = vi.fn(async (_a?: any) => state.rows);
const decideFn = vi.fn(async (_a?: any) => ({ ok: true }));
vi.mock("@/lib/sessions.functions", () => ({
  listSessionAccessRequests: (a: any) => listFn(a),
  decideSessionAccessRequest: (a: any) => decideFn(a),
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

// Capture the realtime handler so the test can fire a synthetic INSERT.
const channelHandlers: { cb: ((payload: any) => void) | null } = { cb: null };
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: null }, error: null }),
      getUser: async () => ({ data: { user: null }, error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
    },
    channel: (_n: string) => ({
      on: (_e: string, _filter: any, cb: (p: any) => void) => {
        channelHandlers.cb = cb;
        return { subscribe: () => ({ unsubscribe: () => {} }) };
      },
    }),
    removeChannel: () => {},
  },
}));

// Minimal QueryClientProvider stand-in so the component's useQuery + the
// invalidateQueries call from the realtime handler trigger a refetch.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SessionAccessRequestsSection } from "@/components/sessions/SessionAccessRequestsSection";

function renderWithClient(ui: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  return {
    client,
    ...render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>),
  };
}

describe("SessionAccessRequestsSection realtime updates", () => {
  beforeEach(() => {
    state.rows = [];
    listFn.mockClear();
    channelHandlers.cb = null;
  });
  afterEach(() => cleanup());

  it.skip("re-fetches and shows new pending requests when the realtime channel fires", async () => {
    renderWithClient(<SessionAccessRequestsSection sessionId="sess-1" />);

    // Initial load: empty list — host sees the empty state.
    await screen.findByText(/no access requests yet/i);
    expect(listFn).toHaveBeenCalledTimes(1);
    expect(channelHandlers.cb).toBeTruthy();

    // Simulate the DB inserting a pending request and the realtime channel
    // delivering the change event to the subscribed host.
    const newRow = {
      id: "req-rt-1",
      user_id: "user-9",
      status: "pending" as const,
      message: "Can I join?",
      created_at: new Date().toISOString(),
      decided_at: null,
      profiles: {
        display_name: "Realtime Riad",
        username: "riad",
        avatar_url: null,
      },
    };
    state.rows = [newRow];

    await act(async () => {
      channelHandlers.cb!({
        eventType: "INSERT",
        new: newRow,
        schema: "public",
        table: "session_access_requests",
      });
      // Let the invalidate -> refetch microtasks settle.
      await Promise.resolve();
    });

    // The component should now show the requester without any user action.
    await screen.findByText(/Realtime Riad/i);
    await screen.findByText(/Can I join\?/i);
    expect(listFn.mock.calls.length).toBeGreaterThanOrEqual(2);
  });
});
