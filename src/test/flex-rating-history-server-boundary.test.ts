import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  adminRpc: vi.fn(),
  resolveTier: vi.fn(),
  middleware: vi.fn(),
}));

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder: any = {
      middleware: (...args: unknown[]) => {
        state.middleware(...args);
        return builder;
      },
      inputValidator: () => builder,
      handler: (handler: unknown) => {
        builder.__handler = handler;
        return builder;
      },
    };
    return builder;
  },
}));

vi.mock("@/integrations/supabase/auth-middleware", () => ({
  requireSupabaseAuth: { name: "requireSupabaseAuth" },
}));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { rpc: state.adminRpc },
}));

vi.mock("@/lib/membership.functions", () => ({
  resolveActiveMembershipTier: state.resolveTier,
}));

const TARGET = "11111111-1111-4111-8111-111111111111";
const VIEWER = "22222222-2222-4222-8222-222222222222";

describe("public Flex rating history server boundary", () => {
  let getHistory: any;

  beforeEach(async () => {
    vi.clearAllMocks();
    state.resolveTier.mockResolvedValue({ ok: true, tier: "pro" });
    state.adminRpc.mockResolvedValue({
      data: [{ rating_after: 1512, computed_at: "2026-09-15T00:00:00Z", season_id: "season-1" }],
      error: null,
    });
    const mod = await import("@/lib/public-flex-players");
    getHistory = mod.getPublicFlexRatingHistory as any;
  });

  it("registers the authenticated middleware on the full-history function", () => {
    expect(state.middleware).toHaveBeenCalledWith(
      expect.arrayContaining([expect.objectContaining({ name: "requireSupabaseAuth" })]),
    );
  });

  it("resolves the viewer from middleware context, not the requested profile id", async () => {
    const context = { supabase: { rpc: vi.fn() }, userId: VIEWER };

    const rows = await getHistory.__handler({ data: { userId: TARGET }, context });

    expect(rows).toHaveLength(1);
    expect(state.resolveTier).toHaveBeenCalledWith(context.supabase, VIEWER);
    expect(state.resolveTier).not.toHaveBeenCalledWith(expect.anything(), TARGET);
    expect(state.adminRpc).toHaveBeenCalledWith("list_public_flex_rating_history", {
      _user_id: TARGET,
      _limit: 200,
    });
  });

  it.each(["free", "plus"] as const)("refuses %s before the service-role query", async (tier) => {
    state.resolveTier.mockResolvedValue({ ok: true, tier });

    await expect(
      getHistory.__handler({
        data: { userId: TARGET },
        context: { supabase: { rpc: vi.fn() }, userId: VIEWER },
      }),
    ).rejects.toThrow(/Upgrade required: flex rating history needs Pro or Elite/);
    expect(state.adminRpc).not.toHaveBeenCalled();
  });

  it("refuses an unresolved membership without returning an empty premium history", async () => {
    state.resolveTier.mockResolvedValue({ ok: false, reason: "membership RPC unavailable" });

    await expect(
      getHistory.__handler({
        data: { userId: TARGET },
        context: { supabase: { rpc: vi.fn() }, userId: VIEWER },
      }),
    ).rejects.toThrow(/Membership resolution failed \(membership RPC unavailable\)/);
    expect(state.adminRpc).not.toHaveBeenCalled();
  });

  it.each(["pro", "elite"] as const)("allows %s after server-side tier resolution", async (tier) => {
    state.resolveTier.mockResolvedValue({ ok: true, tier });

    await expect(
      getHistory.__handler({
        data: { userId: TARGET },
        context: { supabase: { rpc: vi.fn() }, userId: VIEWER },
      }),
    ).resolves.toHaveLength(1);
    expect(state.adminRpc).toHaveBeenCalledTimes(1);
  });
});
