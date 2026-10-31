/**
 * 027 US3 (T021): campaign and notification negative controls.
 *
 * The audience, test-send and FCM action suites already cover scope, preview
 * and plain fallbacks. This suite pins the recipient policy both the preview
 * and the dispatcher must share, including the fail-closed cases: a malformed
 * quiet window or timezone suppresses the push instead of bypassing it.
 */
import { describe, it, expect } from "vitest";
import { evaluatePushCampaignRecipient } from "@/lib/campaign-delivery-policy";

// 15:00 UTC = 23:00 in Asia/Kuala_Lumpur.
const NIGHT_IN_KL = new Date("2026-10-30T15:00:00Z");
// 03:00 UTC = 11:00 in Asia/Kuala_Lumpur.
const DAY_IN_KL = new Date("2026-10-30T03:00:00Z");

describe("027 T021 recipient policy", () => {
  it("keeps allow-by-default only when there is no preference row", () => {
    expect(evaluatePushCampaignRecipient(null, "promos", DAY_IN_KL)).toEqual({
      allowed: true,
      reason: "allowed",
    });
    expect(evaluatePushCampaignRecipient(undefined, "promos", DAY_IN_KL)).toEqual({
      allowed: true,
      reason: "allowed",
    });
  });

  it("refuses an explicit category opt-out", () => {
    expect(evaluatePushCampaignRecipient({ notif_promos: false }, "promos", DAY_IN_KL)).toEqual({
      allowed: false,
      reason: "preference_disabled",
    });
  });

  it("minimal mode blocks marketing but keeps messages, mentions and sessions", () => {
    const prefs = { notif_minimal_mode: true };
    expect(evaluatePushCampaignRecipient(prefs, "promos", DAY_IN_KL)).toEqual({
      allowed: false,
      reason: "minimal_mode",
    });
    for (const category of ["messages", "mentions", "sessions"]) {
      expect(evaluatePushCampaignRecipient(prefs, category, DAY_IN_KL)).toEqual({
        allowed: true,
        reason: "allowed",
      });
    }
  });

  it("suppresses a push inside the user's quiet window and allows it outside", () => {
    const prefs = { notif_quiet_start: "22:00", notif_quiet_end: "07:00" };
    expect(evaluatePushCampaignRecipient(prefs, "promos", NIGHT_IN_KL)).toEqual({
      allowed: false,
      reason: "quiet_hours",
    });
    expect(evaluatePushCampaignRecipient(prefs, "promos", DAY_IN_KL)).toEqual({
      allowed: true,
      reason: "allowed",
    });
  });

  it("fails closed on a malformed quiet window instead of ignoring it", () => {
    expect(
      evaluatePushCampaignRecipient(
        { notif_quiet_start: "10pm", notif_quiet_end: "07:00" },
        "promos",
        DAY_IN_KL,
      ),
    ).toEqual({ allowed: false, reason: "invalid_quiet_hours" });
    expect(
      evaluatePushCampaignRecipient(
        { notif_quiet_start: "22:00", notif_quiet_end: "25:00" },
        "promos",
        DAY_IN_KL,
      ),
    ).toEqual({ allowed: false, reason: "invalid_quiet_hours" });
  });

  it("fails closed on a malformed timezone instead of bypassing quiet hours", () => {
    expect(
      evaluatePushCampaignRecipient(
        {
          notif_quiet_start: "22:00",
          notif_quiet_end: "07:00",
          reminder_timezone: "Mars/Olympus_Mons",
        },
        "promos",
        DAY_IN_KL,
      ),
    ).toEqual({ allowed: false, reason: "invalid_timezone" });
  });
});
