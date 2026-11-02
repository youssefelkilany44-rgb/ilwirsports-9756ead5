import { beforeEach, describe, expect, it, vi } from "vitest";
import { createSessionCore, SessionCreateInput } from "@/lib/sessions.functions";

const h = vi.hoisted(() => ({
  membership: { ok: true, tier: "free" as const },
  membershipThrow: null as Error | null,
  count: { count: 0 as number | null, error: null as { message: string } | null },
  countThrow: null as Error | null,
  series: {
    data: null as unknown,
    error: null as { message: string; code?: string } | null,
    status: 200,
  },
  seriesThrow: null as Error | null,
  seriesResponseLossAfterCommit: false,
  seriesCommitted: false,
  seriesStarts: [] as string[],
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
vi.mock("@/lib/session-recurrence", () => ({
  additionalOccurrenceStarts: () => h.seriesStarts,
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
    if (name === "create_session_series") {
      if (h.seriesThrow) throw h.seriesThrow;
      if (h.seriesResponseLossAfterCommit) {
        // Model the child rows committing before the response is lost.
        h.seriesCommitted = true;
        return {
          data: null,
          error: { message: "FetchError: network failure after commit", code: "" },
          status: 0,
        };
      }
      return h.series;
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
  h.series = { data: null, error: null, status: 200 };
  h.seriesThrow = null;
  h.seriesResponseLossAfterCommit = false;
  h.seriesCommitted = false;
  h.seriesStarts = [];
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

  it("reports a completed full series alongside the parent", async () => {
    h.seriesStarts = Array.from({ length: 7 }, (_, i) => `2030-11-${String(i + 2).padStart(2, "0")}T20:30:00.000Z`);
    h.series = {
      data: Array.from({ length: 7 }, (_, i) => ({ created_session_id: `occurrence-${i + 1}` })),
      error: null,
      status: 200,
    };
    const sb = supabase();

    const row = await createSessionCore(sb, "host-1", input({ recurrence_rule: "FREQ=WEEKLY" }));

    expect(row.id).toBe("11111111-1111-4111-8111-111111111111");
    expect(row.series_status).toBe("created");
    expect(row.series_created).toBe(7);
    expect(sb.rpc).toHaveBeenCalledWith("create_session_series", {
      p_parent_id: row.id,
      p_starts: expect.any(Array),
    });
  });

  it.each([
    ["28000", 401],
    ["22023", 400],
    ["P0002", 404],
    ["42501", 403],
  ])("reports a definite pre-write series refusal for SQLSTATE %s", async (code, status) => {
    h.seriesStarts = ["2030-11-08T20:30:00.000Z"];
    h.series = {
      data: null,
      error: { message: "private database detail", code },
      status,
    };
    const sb = supabase();

    const row = await createSessionCore(sb, "host-1", input({ recurrence_rule: "FREQ=WEEKLY" }));

    expect(row.id).toBe("11111111-1111-4111-8111-111111111111");
    expect(row.series_status).toBe("failed");
    expect(row.series_created).toBe(0);
    expect(JSON.stringify(row)).not.toContain("private database detail");
    expect(sb.rpc).toHaveBeenCalledTimes(2);
    expect(sb.rpc).toHaveBeenCalledWith("create_session_with_host_participant", expect.any(Object));
    expect(sb.rpc).toHaveBeenCalledWith("create_session_series", expect.any(Object));
  });

  it.each([
    { label: "transaction resolution unknown", code: "08007" },
    { label: "statement completion unknown", code: "40003" },
  ])("keeps $label SQLSTATE $code unconfirmed", async ({ code }) => {
    h.seriesStarts = ["2030-11-08T20:30:00.000Z"];
    h.series = {
      data: null,
      error: { message: "private transaction detail", code },
      status: 500,
    };
    const sb = supabase();

    const row = await createSessionCore(sb, "host-1", input({ recurrence_rule: "FREQ=WEEKLY" }));

    expect(row.id).toBe("11111111-1111-4111-8111-111111111111");
    expect(row.series_status).toBe("unknown");
    expect(row.series_created).toBe(0);
    expect(JSON.stringify(row)).not.toContain("private transaction detail");
    expect(sb.rpc).toHaveBeenCalledTimes(2);
  });

  it("reports the series result as unconfirmed if its response is lost after child rows commit", async () => {
    h.seriesStarts = ["2030-11-08T20:30:00.000Z"];
    h.seriesResponseLossAfterCommit = true;
    const sb = supabase();

    const row = await createSessionCore(sb, "host-1", input({ recurrence_rule: "FREQ=WEEKLY" }));

    expect(h.seriesCommitted).toBe(true);
    expect(row.id).toBe("11111111-1111-4111-8111-111111111111");
    expect(row.series_status).toBe("unknown");
    expect(row.series_created).toBe(0);
    expect(JSON.stringify(row)).not.toContain("network failure after commit");
    expect(sb.rpc).toHaveBeenCalledTimes(2);
  });

  it("marks a valid one-off session as having no requested occurrences", async () => {
    const sb = supabase();

    const row = await createSessionCore(sb, "host-1", input());

    expect(row.id).toBe("11111111-1111-4111-8111-111111111111");
    expect(row.series_status).toBe("not_requested");
    expect(row.series_created).toBe(0);
    expect(sb.rpc).toHaveBeenCalledTimes(1);
    expect(sb.rpc).not.toHaveBeenCalledWith("create_session_series", expect.anything());
  });

  it("reports a recurrence with no calculated future dates without treating it as failure", async () => {
    const sb = supabase();

    const row = await createSessionCore(sb, "host-1", input({ recurrence_rule: "FREQ=WEEKLY" }));

    expect(row.id).toBe("11111111-1111-4111-8111-111111111111");
    expect(row.series_status).toBe("no_additional_occurrences");
    expect(row.series_created).toBe(0);
    expect(sb.rpc).toHaveBeenCalledTimes(1);
    expect(sb.rpc).not.toHaveBeenCalledWith("create_session_series", expect.anything());
  });
});
