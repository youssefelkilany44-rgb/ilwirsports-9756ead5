/**
 * Wave-3 root fix: the customer-facing billing page must consume the
 * provider-first fail-closed cancel, never the legacy fail-open wrapper.
 *
 * Background: `cancelMyAutoRenew` (membership-admin.functions.ts) flipped the
 * DB first and swallowed provider failure with `{ok:true}` — the customer was
 * told auto-renew was off while HitPay could keep charging. The fail-closed
 * `cancelMyMembershipAtPeriodEnd` (membership-lifecycle-runtime.functions.ts)
 * cancels provider-first and refuses to touch the DB when the provider does
 * not confirm. The billing page was still wired to the fail-open one.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("billing page consumes the fail-closed cancel only", () => {
  const page = readFileSync("src/routes/membership.billing.tsx", "utf8");
  const failOpen =
    readFileSync("src/lib/membership-admin.functions.ts", "utf8");

  it("the page calls cancelMyMembershipAtPeriodEnd, not cancelMyAutoRenew", () => {
    expect(page).toMatch(/cancelMyMembershipAtPeriodEnd/);
    expect(page).not.toMatch(/cancelMyAutoRenew/);
  });

  it("provider refusal surfaces as an explicit auto-renew-still-on message", () => {
    // The toast must distinguish provider failure from a generic error so the
    // customer is never left believing a cancel that did not happen.
    expect(page).toMatch(/provider_cancel_failed/);
    expect(page).toMatch(/could not confirm cancellation/i);
  });

  it("both endpoints delegate to one provider-first authority", () => {
    const fn = readFileSync("src/lib/membership-lifecycle-runtime.functions.ts", "utf8");
    const policy = readFileSync("src/lib/membership-payment-evidence.ts", "utf8");
    expect(fn).toContain("return cancelMembershipAtPeriodEnd");
    expect(failOpen).toContain("return cancelMembershipAtPeriodEnd");
    expect(fn).not.toContain('rpc("cancel_membership_autorenew"');
    expect(failOpen).not.toContain('rpc("cancel_membership_autorenew"');
    expect(policy.indexOf("await deps.cancelProvider")).toBeLessThan(policy.indexOf("await deps.finalize"));
    expect(policy).toContain("provider_cancel_failed");
  });

  it("no route still wires the fail-open cancel into a customer surface", () => {
    // Fail-open wrapper may exist as a server fn, but no route may import it.
    expect(failOpen).toMatch(/export const cancelMyAutoRenew/);
    const routes = readFileSync("src/routes/membership.billing.tsx", "utf8");
    expect(routes).not.toMatch(
      /import[^;]*cancelMyAutoRenew[^;]*from[^;]*membership-admin\.functions/,
    );
  });
});
