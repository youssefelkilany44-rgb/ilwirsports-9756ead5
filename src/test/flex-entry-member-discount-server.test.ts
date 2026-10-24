/**
 * MEM-04 — Flex League entry applies the member discount SERVER-side.
 *
 * Invokes the real startFlexEntryCheckout handler with stubbed Supabase and
 * HitPay. Asserts: tier resolved on the server (fail closed), the league perk
 * table (Pro 10 / Elite 25) applied, and the SAME discounted amount written to
 * the order, the fulfilment binding (with discount snapshot), the payments row,
 * and the HitPay payment request. The webhook compares binding == order ==
 * captured amount, so all four must agree.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { expectedConductHash } from "@/lib/league-conduct";

const tierMock = vi.fn();
const inserts: Record<string, any[]> = {};

vi.mock("@tanstack/react-start", () => {
  const chain: any = {
    middleware: () => chain,
    inputValidator: () => chain,
    handler: (fn: any) => fn,
  };
  return { createServerFn: () => chain };
});
vi.mock("@tanstack/react-start/server", () => ({
  getRequestHeader: () => null,
  getRequestIP: () => null,
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/membership.functions", () => ({
  resolveActiveMembershipTier: (...args: unknown[]) => tierMock(...args),
}));
vi.mock("@/lib/hitpay-mode", () => ({
  resolveHitpayMode: () => "sandbox",
  assertHitpayReady: () => ({ apiKey: "test-key" }),
  hitpayPaymentRequestsUrl: () => "https://hitpay.test/payment-requests",
  hitpayExpiryDateFromNow: () => "2026-01-01 00:00:00",
}));
// C2-05: flex entry resolves mode and key through the runtime resolver. Same sandbox fixture as before.
vi.mock("@/lib/hitpay-runtime.server", () => ({
  resolveHitpayRuntime: async () => ({
    mode: "sandbox", apiKey: "test-key", salt: "test-salt",
    modeSource: "settings", credentialSource: "env",
  }),
}));
vi.mock("@/lib/payment-mode", () => ({ stampOrderPaymentMode: async () => undefined }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    auth: { admin: { getUserById: async () => ({ data: { user: { email: "p@x.test" } } }) } },
    from(table: string) {
      inserts[table] ??= [];
      return {
        insert(row: any) {
          inserts[table].push(row);
          const res = { data: { id: "order-1" }, error: null };
          return {
            select: () => ({ single: async () => res }),
            then: (r: any) => Promise.resolve({ error: null }).then(r),
          };
        },
      };
    },
  },
}));

const SEASON = "11111111-1111-4111-8111-111111111111";
const USER = "22222222-2222-4222-8222-222222222222";

function userClient(entryFee: number) {
  return {
    // FR-040 conduct gate (T031, bb4a09d95): the handler records acceptance via this RPC.
    rpc: async () => ({ data: null, error: null }),
    from(table: string) {
      const q: any = {
        select: () => q,
        eq: () => q,
        maybeSingle: async () =>
          table === "league_seasons"
            ? {
                data: {
                  id: SEASON,
                  league_id: "33333333-3333-4333-8333-333333333333",
                  entry_fee_cents: entryFee,
                  currency: "MYR",
                  name: "S1",
                  leagues: { name: "Flex" },
                },
              }
            : { data: null },
      };
      return q;
    },
  };
}

let fetchBodies: URLSearchParams[] = [];

beforeEach(() => {
  for (const k of Object.keys(inserts)) delete inserts[k];
  fetchBodies = [];
  tierMock.mockReset();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init: any) => {
      fetchBodies.push(init.body as URLSearchParams);
      return new Response(JSON.stringify({ id: "pr-1", url: "https://pay.test/pr-1" }), {
        status: 200,
      });
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

async function run(entryFee: number) {
  const mod = await import("@/lib/flex-leagues.functions");
  return (mod.startFlexEntryCheckout as any)({
    data: {
      season_id: SEASON,
      division_code: "B",
      conduct_version_hash: await expectedConductHash(null),
    },
    context: { supabase: userClient(entryFee), userId: USER, claims: { email: "p@x.test" } },
  });
}

describe("startFlexEntryCheckout — server-side member discount (MEM-04)", () => {
  it.each([
    ["elite", 5_000, 25, "elite", 3_750, "37.50"],
    ["pro", 5_000, 10, "pro", 4_500, "45.00"],
    ["plus", 5_000, 0, null, 5_000, "50.00"],
    ["free", 5_000, 0, null, 5_000, "50.00"],
    ["elite", 1_001, 25, "elite", 751, "7.51"],
  ])(
    "%s on %i cents charges the discounted amount everywhere",
    async (tier, fee, pct, source, charged, hitpayAmount) => {
      tierMock.mockResolvedValue({ ok: true, tier });
      const res = await run(fee);

      // Tier resolved on the server for the authenticated caller.
      expect(tierMock).toHaveBeenCalledWith(expect.anything(), USER);

      expect(inserts.orders[0].total_cents).toBe(charged);
      expect(inserts.orders[0].subtotal_cents).toBe(charged);
      const binding = inserts.order_entitlements[0];
      expect(binding.amount_cents).toBe(charged);
      expect(binding.discount_pct).toBe(pct);
      expect(binding.discount_source_tier).toBe(source);
      expect(inserts.payments[0].amount_cents).toBe(charged);
      expect(fetchBodies[0].get("amount")).toBe(hitpayAmount);

      // Webhook invariant: binding == order total (captured amount == order total).
      expect(binding.amount_cents).toBe(inserts.orders[0].total_cents);
      expect(res.amount_cents).toBe(charged);
      expect(res.discount_pct).toBe(pct);
    },
  );

  it("fails closed when membership cannot be verified — no order, no HitPay call", async () => {
    tierMock.mockResolvedValue({ ok: false, reason: "unavailable" });
    await expect(run(5_000)).rejects.toThrow(/MEMBERSHIP_RESOLUTION_FAILED/);
    expect(inserts.orders ?? []).toHaveLength(0);
    expect(fetchBodies).toHaveLength(0);
  });
});
