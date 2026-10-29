/**
 * 026 T046 — the wiring, not just the helper.
 *
 * `026-connect-status-scope.test.ts` proves `resetQueryCacheForSignOut()`
 * empties a cache. That test stayed green when the call was commented out of
 * `auth-boot.ts`, which means it never proved the sign-out path actually uses
 * it. This file drives the real `onAuthStateChange` callback instead.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { QueryClient } from "@tanstack/react-query";

type Handler = (event: string, session: unknown) => void;
const handlers: Handler[] = [];

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: null }, error: null }),
      getUser: async () => ({ data: { user: null }, error: null }),
      onAuthStateChange: (cb: Handler) => {
        handlers.push(cb);
        return { data: { subscription: { unsubscribe() {} } } };
      },
    },
  },
}));

vi.mock("@/lib/error-reporter", () => ({
  reportClientError: vi.fn(async () => {}),
}));

beforeEach(() => {
  handlers.length = 0;
});

describe("026 T046 — SIGNED_OUT reaches the query cache", () => {
  it("empties a registered cache when the auth client reports SIGNED_OUT", async () => {
    const { registerQueryClient } = await import("@/lib/query-client-registry");

    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: Infinity } },
    });
    registerQueryClient(qc);
    qc.setQueryData(["mcp", "assistant-status", "user-a"], { connected: true });
    qc.setQueryData(["profile", "user-a"], { name: "A" });
    expect(qc.getQueryCache().getAll().length).toBe(2);

    // Importing auth-boot starts the boot; it subscribes here.
    await import("@/lib/auth-boot");
    await Promise.resolve();
    await Promise.resolve();

    expect(handlers.length).toBeGreaterThan(0);

    for (const h of handlers) h("SIGNED_OUT", null);

    expect(qc.getQueryCache().getAll()).toHaveLength(0);
  });

  it("NEGATIVE CONTROL: a SIGNED_IN event leaves the cache alone", async () => {
    const { registerQueryClient } = await import("@/lib/query-client-registry");

    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: Infinity } },
    });
    registerQueryClient(qc);
    qc.setQueryData(["sessions", "public"], [{ id: 1 }]);

    await import("@/lib/auth-boot");
    await Promise.resolve();
    await Promise.resolve();

    for (const h of handlers) h("SIGNED_IN", { user: { id: "user-b" } });

    expect(qc.getQueryCache().getAll().length).toBe(1);
  });
});
