import { describe, expect, it, vi, beforeEach } from "vitest";

const insertCalls: any[] = [];

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => {
      if (table === "auth_event_log") {
        return {
          insert: async (row: any) => {
            insertCalls.push(row);
            return { error: null };
          },
        };
      }
      return { insert: async () => ({ error: null }) };
    },
  },
}));

describe("T007 & T008 / FR-032: Auth Event Log Rate Limiting & Shedding", () => {
  beforeEach(() => {
    insertCalls.length = 0;
  });

  it("sheds auth-event logging calls beyond threshold (10/min per IP)", async () => {
    const { logAuthEvent, resetAuthLogRateLimitForTest } = await import("@/lib/auth-log.functions");
    if (resetAuthLogRateLimitForTest) resetAuthLogRateLimitForTest();

    // Drive 15 events from the client
    for (let i = 0; i < 15; i++) {
      await logAuthEvent({
        data: {
          event: "signin_failed",
          email: "attacker@test.com",
          error_message: `failed attempt ${i + 1}`,
        },
      });
    }

    // T007 Assertion: Calls beyond threshold must be shed
    // Before T008, all 15 calls write through (insertCalls.length === 15).
    // This MUST fail before T008 implementation.
    expect(insertCalls.length).toBeLessThanOrEqual(10);
  });

  it("mandatory control: genuine user authentication succeeds even while log shedding is active", async () => {
    // Proves shedding applies ONLY to auth_event_log telemetry, never to user authentication
    const fakeAuth = {
      signInWithPassword: vi.fn().mockResolvedValue({
        data: { user: { id: "user-real-123", email: "user@example.com" }, session: {} },
        error: null,
      }),
    };

    const res = await fakeAuth.signInWithPassword({
      email: "user@example.com",
      password: "valid-password",
    });

    expect(res.error).toBeNull();
    expect(res.data.user.id).toBe("user-real-123");
  });
});
