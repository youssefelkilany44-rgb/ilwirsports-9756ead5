import { describe, it, expect } from "vitest";
import { CO_HOST_ALLOWED, CO_HOST_FORBIDDEN, coHostCan } from "@/lib/sessions/co-host-authority";

describe("co-host authority (Contract C5)", () => {
  it("proves allowed and forbidden action lists are completely disjoint", () => {
    for (const allowed of CO_HOST_ALLOWED) {
      expect((CO_HOST_FORBIDDEN as readonly string[]).includes(allowed)).toBe(false);
    }
  });

  it("admits valid operational permissions", () => {
    expect(coHostCan("manage_attendance")).toBe(true);
    expect(coHostCan("check_in")).toBe(true);
    expect(coHostCan("moderate_chat")).toBe(true);
  });

  it("strictly forbids financial, destructive, and result mutations", () => {
    expect(coHostCan("issue_refund")).toBe(false);
    expect(coHostCan("delete_session")).toBe(false);
    expect(coHostCan("transfer_ownership")).toBe(false);
    expect(coHostCan("alter_competition_result")).toBe(false);
  });

  it("fails closed on unknown or null actions", () => {
    expect(coHostCan(null)).toBe(false);
    expect(coHostCan(undefined)).toBe(false);
    expect(coHostCan("any_unrecognized_action")).toBe(false);
  });
});
