import { describe, it, expect } from "vitest";
import { stampMembershipPaymentMode } from "@/lib/membership-billing.functions";

/**
 * Phase C review (Kim): stampMembershipPaymentMode used to console.warn and
 * return void on a failed UPDATE. The webhook wraps it in try/catch ->
 * reportNonFatal, but a function that never throws can never reach that catch,
 * so a failed stamp left memberships.payment_mode NULL with no record anywhere.
 * It now returns the failure so the caller can record it.
 */

type Result = { error: { code?: string; message?: string } | null };

/** Minimal chainable stand-in for supabaseAdmin.from("memberships").update(...).eq...is/eq */
function fakeAdmin(results: Result[]) {
  const calls: string[] = [];
  let i = 0;
  const builder = (): any => {
    const res = results[i++] ?? { error: null };
    const chain: any = {
      eq: () => chain,
      is: () => chain,
      then: (resolve: (r: Result) => unknown) => resolve(res),
    };
    return chain;
  };
  return {
    calls,
    from: (table: string) => {
      calls.push(table);
      return { update: () => builder() };
    },
  };
}

describe("S-019 Phase C: membership payment_mode stamp failures are reportable", () => {
  it("returns null when both updates succeed", async () => {
    const admin = fakeAdmin([{ error: null }, { error: null }]);
    const out = await stampMembershipPaymentMode(admin, "u1", "pro", "sandbox", "rb_1");
    expect(out).toBeNull();
    expect(admin.calls).toEqual(["memberships", "memberships"]);
  });

  it("returns null and skips the re-bind when no recurring id is given", async () => {
    const admin = fakeAdmin([{ error: null }]);
    const out = await stampMembershipPaymentMode(admin, "u1", "pro", "sandbox", null);
    expect(out).toBeNull();
    expect(admin.calls).toEqual(["memberships"]);
  });

  describe("NEGATIVE CONTROL", () => {
    it("MUST return the failure when the first stamp UPDATE fails (no recurring id)", async () => {
      const admin = fakeAdmin([{ error: { code: "42501", message: "permission denied" } }]);
      const out = await stampMembershipPaymentMode(admin, "u1", "pro", "sandbox", null);
      expect(out).not.toBeNull();
      expect(out).toContain("42501");
    });

    it("MUST return the failure when only the re-bind UPDATE fails", async () => {
      const admin = fakeAdmin([{ error: null }, { error: { code: "42703", message: "column does not exist" } }]);
      const out = await stampMembershipPaymentMode(admin, "u1", "pro", "live", "rb_9");
      expect(out).not.toBeNull();
      expect(out).toContain("re-bind");
      expect(out).toContain("42703");
    });

    it("MUST NOT throw on failure (the return page must still send the receipt)", async () => {
      const admin = fakeAdmin([{ error: { message: "boom" } }, { error: { message: "boom2" } }]);
      await expect(stampMembershipPaymentMode(admin, "u1", "pro", "sandbox", "rb_1")).resolves.toBeTypeOf("string");
    });
  });
});
