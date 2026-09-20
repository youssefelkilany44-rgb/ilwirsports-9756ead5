/**
 * §7 entitlement seam: policy matrix + resolver over real sources.
 *
 * No fake Apple/Google purchases. The resolver reads the membership tier RPC
 * and xp_boosts rows; the policy functions refuse forbidden issuers.
 */
import { describe, it, expect, vi } from "vitest";
import {
  assertIssuableVia,
  issuableVia,
  NATIVE_BILLING_FLAGS,
  resolveEntitlements,
} from "@/lib/entitlements";

describe("§7 native payment policy", () => {
  it("web: HitPay may serve permitted commerce", () => {
    expect(issuableVia("membership", "web")).toContain("hitpay");
    expect(issuableVia("xp_boost", "web")).toContain("hitpay");
    expect(issuableVia("physical_goods", "web")).toContain("hitpay");
  });

  it("native digital: HitPay is forbidden while platform flags are off", () => {
    expect(NATIVE_BILLING_FLAGS.appleEnabled).toBe(false);
    expect(NATIVE_BILLING_FLAGS.googleEnabled).toBe(false);
    expect(issuableVia("membership", "ios")).not.toContain("hitpay");
    expect(issuableVia("membership", "ios")).not.toContain("apple");
    expect(issuableVia("xp_boost", "android")).not.toContain("hitpay");
    expect(issuableVia("xp_boost", "android")).not.toContain("google");
    expect(() => assertIssuableVia("membership", "ios", "hitpay")).toThrow(
      "POLICY_FORBIDDEN_ISSUER",
    );
  });

  it("native physical goods may still use an external provider", () => {
    expect(issuableVia("physical_goods", "ios")).toContain("hitpay");
    expect(issuableVia("service", "android")).toContain("hitpay");
    expect(() =>
      assertIssuableVia("physical_goods", "ios", "hitpay"),
    ).not.toThrow();
  });

  it("manual/admin/promo grants are issuable on every platform", () => {
    for (const platform of ["web", "ios", "android"] as const) {
      for (const kind of ["membership", "xp_boost"] as const) {
        expect(issuableVia(kind, platform)).toContain("manual");
        expect(issuableVia(kind, platform)).toContain("admin");
      }
    }
  });
});

function fakeClient(opts: {
  tier?: string | null;
  tierError?: boolean;
  boosts?: Array<Record<string, unknown>>;
}) {
  return {
    rpc: vi.fn(async (fn: string) => {
      if (fn !== "get_active_membership_tier") throw new Error("unexpected rpc " + fn);
      if (opts.tierError) return { data: null, error: { message: "db down" } };
      return { data: opts.tier ?? "free", error: null };
    }),
    from: vi.fn((table: string) => {
      if (table !== "xp_boosts") throw new Error("unexpected table " + table);
      const chain: any = {
        select: () => chain,
        eq: () => chain,
        gt: async () => ({ data: opts.boosts ?? [], error: null }),
      };
      return chain;
    }),
  };
}

describe("§7 resolveEntitlements over real sources", () => {
  it("maps a paid tier to a hitpay membership entitlement; free yields none", async () => {
    const paid = await resolveEntitlements({
      client: fakeClient({ tier: "pro" }) as any,
      userId: "u1",
    });
    expect(paid).toEqual([
      { kind: "membership", label: "pro", source: "hitpay", active: true, expiresAt: null },
    ]);
    const free = await resolveEntitlements({
      client: fakeClient({ tier: "free" }) as any,
      userId: "u1",
    });
    expect(free).toEqual([]);
  });

  it("maps unexpired boost rows (multiplier label, source passthrough)", async () => {
    const out = await resolveEntitlements({
      client: fakeClient({
        tier: "free",
        boosts: [
          { multiplier: 2, expires_at: "2099-01-01T00:00:00Z", source: "store" },
          { multiplier: 3, expires_at: "2099-06-01T00:00:00Z", source: "promo" },
        ],
      }) as any,
      userId: "u1",
    });
    expect(out).toEqual([
      { kind: "xp_boost", label: "xp_boost_x2", source: "hitpay", active: true, expiresAt: "2099-01-01T00:00:00Z" },
      { kind: "xp_boost", label: "xp_boost_x3", source: "promo", active: true, expiresAt: "2099-06-01T00:00:00Z" },
    ]);
  });

  it("fails closed on RPC error (no phantom entitlements)", async () => {
    const out = await resolveEntitlements({
      client: fakeClient({ tierError: true }) as any,
      userId: "u1",
    });
    expect(out).toEqual([]);
  });
});
