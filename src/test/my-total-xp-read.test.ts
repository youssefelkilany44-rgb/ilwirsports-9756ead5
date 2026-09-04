import { beforeEach, describe, expect, it, vi } from "vitest";

const query = vi.hoisted(() => ({ result: { data: [], error: null as { message: string } | null } }));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: vi.fn(() => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          not: vi.fn(() => ({ limit: vi.fn(async () => query.result) })),
        })),
      })),
    })),
  },
}));

vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: null, session: null }) }));

describe("readMyTotalXp", () => {
  beforeEach(() => {
    query.result = { data: [], error: null };
  });

  it("returns an exact zero only for a successful empty read", async () => {
    const { readMyTotalXp } = await import("@/hooks/use-my-total-xp");
    await expect(readMyTotalXp("user-1")).resolves.toBe(0);
  });

  it("rejects a failed read instead of converting it to zero", async () => {
    query.result = { data: null as never, error: { message: "permission denied" } };
    const { readMyTotalXp } = await import("@/hooks/use-my-total-xp");
    await expect(readMyTotalXp("user-1")).rejects.toThrow("permission denied");
  });
});
