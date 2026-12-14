import { describe, it, expect } from "vitest";
import { resolveSwitchRefusalCode } from "@/lib/membership-billing.functions";

/**
 * The switch is asked for once. A refusal that comes back from the resolver
 * after the POST, when the member has already confirmed, is the switch already
 * in flight - re-asking there sent the member round a loop that ended in the
 * pending-checkout banner.
 */
describe("post-POST switch refusal", () => {
  it("asks when the member has not confirmed", () => {
    expect(resolveSwitchRefusalCode(undefined, "pro")).toBe("switch_required:pro");
    expect(resolveSwitchRefusalCode(false, "elite")).toBe("switch_required:elite");
  });

  it("does not re-ask once the member has confirmed", () => {
    expect(resolveSwitchRefusalCode(true, "pro")).toBe("switch_pending:pro");
    expect(resolveSwitchRefusalCode(true, "plus")).toBe("switch_pending:plus");
  });

  it("only treats an explicit true as confirmation", () => {
    expect(resolveSwitchRefusalCode(true, "pro")).not.toBe("switch_required:pro");
    expect(resolveSwitchRefusalCode(undefined, "pro")).not.toBe("switch_pending:pro");
  });
});
