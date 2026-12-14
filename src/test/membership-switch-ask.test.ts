import { describe, expect, it } from "vitest";
import { parseMembershipSwitchAsk } from "@/lib/membership-switch-ask";

describe("parseMembershipSwitchAsk - what actually reaches the switch dialog", () => {
  it("carries the sibling tier the server named", () => {
    expect(parseMembershipSwitchAsk("switch_required:elite")).toBe("elite");
    expect(parseMembershipSwitchAsk("switch_required:pro")).toBe("pro");
    expect(parseMembershipSwitchAsk("switch_required:plus")).toBe("plus");
  });

  it("does not open the dialog for the wrapped form that used to swallow it", () => {
    expect(parseMembershipSwitchAsk("membership_resolve_unverified:switch_required")).toBeNull();
  });

  it("refuses a tier the app does not sell", () => {
    expect(parseMembershipSwitchAsk("switch_required:gold")).toBeNull();
  });

  it("refuses an empty or unrelated message", () => {
    expect(parseMembershipSwitchAsk("")).toBeNull();
    expect(parseMembershipSwitchAsk("membership_payment_link_pending")).toBeNull();
  });
});
