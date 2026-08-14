import { describe, expect, it } from "vitest";
import { APP_ORIGIN } from "@/lib/routes";
import { buildReferralInviteUrl } from "@/lib/referral-link";

describe("buildReferralInviteUrl", () => {
  it("creates the canonical referral URL consumed by ReferralBridge", () => {
    expect(buildReferralInviteUrl("3ce53d69-d6e3-42b7-a299-a966aa9b8b98")).toBe(
      `${APP_ORIGIN}/?ref=3ce53d69-d6e3-42b7-a299-a966aa9b8b98`,
    );
  });

  it("refuses malformed ids instead of shipping a broken referral link", () => {
    expect(buildReferralInviteUrl("not-a-user-id")).toBeNull();
  });
});
