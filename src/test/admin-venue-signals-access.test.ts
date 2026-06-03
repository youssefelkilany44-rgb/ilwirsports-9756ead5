/**
 * Regression: only admins can run /admin/venue-signals server fns.
 *
 * `assertAdmin` calls `supabase.rpc("has_role", ...)`; if the result is
 * falsy or errors out, the handler MUST throw "Forbidden: admin role required"
 * BEFORE any data access. Non-admin sessions must be blocked from:
 *   - refreshVenueSignalsFn   (manual refresh)
 *   - previewVenueRerankFn    (rerank preview)
 *   - listVenueSignalsRunsFn  (run history)
 *   - listVenueSignalsAlertsFn (notification log)
 */
import { describe, expect, it, vi, beforeEach } from "vitest";

vi.mock("@/integrations/supabase/auth-middleware", () => ({
  requireSupabaseAuth: { _types: undefined, server: () => ({}) },
}));

vi.mock("@tanstack/react-start", () => {
  const chain: any = {
    middleware: () => chain,
    inputValidator: (v: any) => {
      chain._validator = v;
      return chain;
    },
    handler: (fn: any) => {
      const wrapped = (args: any) => {
        const parsed = chain._validator ? chain._validator(args?.data ?? {}) : args?.data;
        return fn({ ...args, data: parsed });
      };
      return wrapped;
    },
  };
  return { createServerFn: () => ({ ...chain }) };
});

const hasRoleMock = vi.fn();
const fromMock = vi.fn();

function buildSupabaseStub() {
  return {
    rpc: (name: string, args: any) => {
      if (name === "has_role") return hasRoleMock(args);
      return Promise.resolve({ data: 0, error: null });
    },
    from: (...a: any[]) => fromMock(...a),
  };
}

beforeEach(() => {
  hasRoleMock.mockReset();
  fromMock.mockReset();
  fromMock.mockImplementation(() => ({
    select: () => ({
      order: () => ({ limit: () => Promise.resolve({ data: [], error: null }) }),
      eq: () => ({
        order: () => ({ limit: () => Promise.resolve({ data: [], error: null }) }),
      }),
    }),
  }));
});

describe("admin venue-signals access control", () => {
  it("non-admin is blocked from refreshVenueSignalsFn", async () => {
    hasRoleMock.mockResolvedValue({ data: false, error: null });
    const mod = await import("@/lib/venues.functions");
    await expect(
      (mod.refreshVenueSignalsFn as any)({
        data: {},
        context: { supabase: buildSupabaseStub(), userId: "u1" },
      }),
    ).rejects.toThrow(/Forbidden: admin role required/);
  });

  it("non-admin is blocked from previewVenueRerankFn", async () => {
    hasRoleMock.mockResolvedValue({ data: false, error: null });
    const mod = await import("@/lib/venues.functions");
    await expect(
      (mod.previewVenueRerankFn as any)({
        data: { ecosystem: "sea", country: "my", limit: 10 },
        context: { supabase: buildSupabaseStub(), userId: "u1" },
      }),
    ).rejects.toThrow(/Forbidden/);
  });

  it("non-admin is blocked from listVenueSignalsRunsFn", async () => {
    hasRoleMock.mockResolvedValue({ data: false, error: null });
    const mod = await import("@/lib/venues.functions");
    await expect(
      (mod.listVenueSignalsRunsFn as any)({
        data: {},
        context: { supabase: buildSupabaseStub(), userId: "u1" },
      }),
    ).rejects.toThrow(/Forbidden/);
  });

  it("non-admin is blocked from listVenueSignalsAlertsFn", async () => {
    hasRoleMock.mockResolvedValue({ data: false, error: null });
    const mod = await import("@/lib/venues.functions");
    await expect(
      (mod.listVenueSignalsAlertsFn as any)({
        data: {},
        context: { supabase: buildSupabaseStub(), userId: "u1" },
      }),
    ).rejects.toThrow(/Forbidden/);
  });

  it("admin passes the gate on listVenueSignalsRunsFn", async () => {
    hasRoleMock.mockResolvedValue({ data: true, error: null });
    const mod = await import("@/lib/venues.functions");
    const res = await (mod.listVenueSignalsRunsFn as any)({
      data: {},
      context: { supabase: buildSupabaseStub(), userId: "admin-1" },
    });
    expect(res).toEqual({ runs: [] });
  });

  it("rpc error is treated as forbidden (fail-closed)", async () => {
    hasRoleMock.mockResolvedValue({ data: null, error: { message: "boom" } });
    const mod = await import("@/lib/venues.functions");
    await expect(
      (mod.refreshVenueSignalsFn as any)({
        data: {},
        context: { supabase: buildSupabaseStub(), userId: "u1" },
      }),
    ).rejects.toThrow(/Forbidden/);
  });
});
