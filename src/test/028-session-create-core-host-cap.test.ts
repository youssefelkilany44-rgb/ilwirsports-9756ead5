import { beforeEach, describe, expect, it, vi } from "vitest";
import { createSessionCore, SessionCreateInput } from "@/lib/sessions.functions";

const h = vi.hoisted(() => ({
  membership: { ok: true, tier: "free" as const },
  membershipThrow: null as Error | null,
  count: { count: 0 as number | null, error: null as { message: string } | null },
  countThrow: null as Error | null,
  rpcCalls: [] as Array<{ name: string; args: Record<string, unknown> }>,
}));

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const chain: any = {
      middleware: () => chain,
      inputValidator: () => chain,
      handler: (handler: unknown) => handler,
    };
    return chain;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/membership.functions", () => ({
  resolveActiveMembershipTier: async () => {
    if (h.membershipThrow) throw h.membershipThrow;
    return h.membership;
  },
}));
vi.mock("@/lib/membership-perks", () => ({
  FREE_LIMITS: { hostActiveMax: 2 },
  hasPerk: (tier: string, perk: string) => tier === "elite" && perk === "host.unlimited",
}));
vi.mock("@/lib/sessions/features", () => ({ registerSessionFeatures: vi.fn() }));
vi.mock("@/lib/sessions/hook-runner.server", () => ({
  runSessionHooks: async () => ({ ok: true }),
}));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {} }));
vi.mock("@/lib/session-article/automation.server", () => ({
  createSessionArticleBestEffort: vi.fn(),
}));
vi.mock("@/lib/session-broadcast.server", () => ({ broadcastNewSession: vi.fn() }));
vi.mock("@/lib/edge-cache", () => ({ invalidateEdgeCache: vi.fn() }));
vi.mock("@/lib/notify-best-effort", () => ({ notifyCustomerBestEffort: vi.fn() }));
vi.mock("@/lib/service-notifier.server", () => ({ serviceNotifier: {} }));
vi.mock("@/lib/session-occupancy", () => ({ readSessionOccupancy: vi.fn() }));

const PAID_QR = "https://example.supabase.co/storage/v1/object/public/manual-payments/host/qr.png";

function input(overrides: Record<string, unknown> = {}) {
  return SessionCreateInput.parse({
    title: "Futsal evening",
    start_at: new Date(Date.now() + 86_400_000).toISOString(),
    capacity: 12,
    fee_cents: 0,
    ...overrides,
  });
}

function supabase() {
  const rpc = vi.fn(async (name: string, args: Record<string, unknown>) => {
    h.rpcCalls.push({ name, args });
    if (name === "create_session_with_host_participant") {
      return {
        data: {
          id: "11111111-1111-4111-8111-111111111111",
          slug: "futsal-evening",
          title: "Futsal evening",
          start_at: null,
        },
        error: null,
      };
    }
    return { data: null, error: null };
  });

  return {
    rpc,
    from: (table: string) => {
      if (table === "sessions") {
        const query: any = {
          select: () => query,
          eq: () => query,
          neq: () => query,
          gte: () => query,
          then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) => {
            if (h.countThrow) return Promise.reject(h.countThrow).then(resolve, reject);
            return Promise.resolve(h.count).then(resolve, reject);
          },
        };
        return query;
      }
      if (table === "session_chat_messages") return { insert: async () => ({ error: null }) };
      if (table === "profiles") {
        const query: any = {
          select: () => query,
          eq: () => query,
          maybeSingle: async () => ({ data: { city: null }, error: null }),
        };
        return query;
      }
      throw new Error(`Unexpected table in core test: ${table}`);
    },
  };
}

beforeEach(() => {
  h.membership = { ok: true, tier: "free" };
  h.membershipThrow = null;
  h.count = { count: 0, error: null };
  h.countThrow = null;
  h.rpcCalls = [];
});

describe("028 free-host create preflight", () => {
  it("refuses before the create RPC when membership lookup throws", async () => {
    h.membershipThrow = new Error("membership read unavailable");
    const sb = supabase();

    await expect(createSessionCore(sb, "host-1", input())).rejects.toThrow(
      /^MEMBERSHIP_RESOLUTION_FAILED:/,
    );
    expect(sb.rpc).not.toHaveBeenCalled();
  });

  it("refuses before the create RPC when the active-session count query returns an error", async () => {
    h.count = { count: 0, error: { message: "count read unavailable" } };
    const sb = supabase();

    await expect(createSessionCore(sb, "host-1", input())).rejects.toThrow(
      /^MEMBERSHIP_RESOLUTION_FAILED:/,
    );
    expect(sb.rpc).not.toHaveBeenCalled();
  });

  it("refuses before the create RPC when the active-session count is null", async () => {
    h.count = { count: null, error: null };
    const sb = supabase();

    await expect(createSessionCore(sb, "host-1", input())).rejects.toThrow(
      /^MEMBERSHIP_RESOLUTION_FAILED:/,
    );
    expect(sb.rpc).not.toHaveBeenCalled();
  });

  it("refuses before the create RPC when the active-session count query throws", async () => {
    h.countThrow = new Error("count query rejected");
    const sb = supabase();

    await expect(createSessionCore(sb, "host-1", input())).rejects.toThrow(
      /^MEMBERSHIP_RESOLUTION_FAILED:/,
    );
    expect(sb.rpc).not.toHaveBeenCalled();
  });

  it.each([
    ["valid free", { fee_cents: 0 }, 0, null],
    ["valid paid with QR", { fee_cents: 1500, payment_qr_url: PAID_QR, payment_qr_verified: true }, 1500, PAID_QR],
  ])("allows a %s control through the shared create RPC", async (_label, overrides, fee, qr) => {
    const sb = supabase();

    const row = await createSessionCore(sb, "host-1", input(overrides as Record<string, unknown>));

    expect(row.id).toBe("11111111-1111-4111-8111-111111111111");
    expect(sb.rpc).toHaveBeenCalledWith(
      "create_session_with_host_participant",
      expect.objectContaining({ _fee_cents: fee, _payment_qr_url: qr }),
    );
  });
});
