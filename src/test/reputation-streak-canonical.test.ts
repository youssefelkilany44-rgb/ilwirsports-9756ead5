import { describe, expect, it, vi } from "vitest";
import { computeCanonicalReputation } from "@/lib/reputation-compute.server";

function query(result: { data: unknown; error: unknown }) {
  const q: Record<string, any> = {};
  for (const method of ["select", "eq", "gte", "lte", "order", "not"]) {
    q[method] = vi.fn(() => q);
  }
  q.limit = vi.fn().mockResolvedValue(result);
  q.maybeSingle = vi.fn().mockResolvedValue(result);
  return q;
}

describe("canonical reputation streak", () => {
  it("uses user_streaks longest_days instead of deriving a larger XP-event streak", async () => {
    const now = Date.now();
    const supabase = {
      from: vi
        .fn()
        .mockReturnValueOnce(
          query({
            data: [
              { amount: 10, reason: "session_hosted", created_at: new Date(now).toISOString() },
              {
                amount: 10,
                reason: "session_hosted",
                created_at: new Date(now - 86_400_000).toISOString(),
              },
              {
                amount: 10,
                reason: "session_hosted",
                created_at: new Date(now - 2 * 86_400_000).toISOString(),
              },
            ],
            error: null,
          }),
        )
        .mockReturnValueOnce(query({ data: [{ amount: 30 }], error: null }))
        .mockReturnValueOnce(query({ data: [], error: null }))
        .mockReturnValueOnce(query({ data: [], error: null }))
        .mockReturnValueOnce(query({ data: { current_days: 1, longest_days: 1 }, error: null })),
    };

    const result = await computeCanonicalReputation(supabase, "user-streak-contract", {
      bypassCache: true,
    });

    expect(result.signals.streakCurrent).toBe(1);
    expect(result.signals.best).toBe(1);
  });

  it("fails instead of inventing streak values when the canonical row cannot be read", async () => {
    const unavailable = { data: null, error: { message: "user_streaks unavailable" } };
    const supabase = {
      from: vi
        .fn()
        .mockReturnValueOnce(query({ data: [], error: null }))
        .mockReturnValueOnce(query({ data: [], error: null }))
        .mockReturnValueOnce(query({ data: [], error: null }))
        .mockReturnValueOnce(query({ data: [], error: null }))
        .mockReturnValueOnce(query(unavailable)),
    };

    await expect(
      computeCanonicalReputation(supabase, "user-streak-unavailable", { bypassCache: true }),
    ).rejects.toThrow("Unable to load canonical streak");
  });
});
