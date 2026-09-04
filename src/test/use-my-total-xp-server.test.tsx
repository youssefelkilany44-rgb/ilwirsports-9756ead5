import { afterEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import React from "react";

const serverTotalFn = vi.hoisted(() => vi.fn(async () => 123_456));

vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/xp-total.functions", () => ({ getMyTotalXp: serverTotalFn }));
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: { id: "u1" }, session: { access_token: "token" } }),
}));
vi.mock("@/integrations/supabase/safe-channel", () => ({
  createSafeChannel: () => () => undefined,
}));

import { useMyTotalXp } from "@/hooks/use-my-total-xp";

describe("useMyTotalXp server boundary", () => {
  afterEach(() => {
    serverTotalFn.mockClear();
  });

  it("renders the scalar returned by the authenticated server function", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { result } = renderHook(() => useMyTotalXp(), {
      wrapper: ({ children }: { children: React.ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    });

    await waitFor(() => expect(result.current.totalXp).toBe(123_456));
    expect(serverTotalFn).toHaveBeenCalledTimes(1);
  });
});
