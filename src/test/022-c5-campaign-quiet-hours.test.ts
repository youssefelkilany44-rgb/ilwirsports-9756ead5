import { describe, expect, it } from "vitest";
import { evaluatePushCampaignRecipient } from "@/lib/campaign-delivery-policy";

const quietNow = new Date("2026-10-25T15:30:00.000Z"); // 23:30 MYT
const dayNow = new Date("2026-10-25T02:00:00.000Z"); // 10:00 MYT

describe("push campaign recipient policy", () => {
  it("suppresses a recipient inside their midnight-wrapping quiet window", () => {
    expect(
      evaluatePushCampaignRecipient(
        {
          notif_quiet_start: "22:00",
          notif_quiet_end: "07:00",
          reminder_timezone: "Asia/Kuala_Lumpur",
        },
        "promos",
        quietNow,
      ),
    ).toEqual({ allowed: false, reason: "quiet_hours" });
  });

  it("suppresses an opted-out category outside quiet hours", () => {
    expect(
      evaluatePushCampaignRecipient({ notif_promos: false }, "promos", dayNow),
    ).toEqual({ allowed: false, reason: "preference_disabled" });
  });

  it("suppresses a one-user messages push when that user disabled messages", () => {
    expect(
      evaluatePushCampaignRecipient({ notif_messages: false }, "messages", dayNow),
    ).toEqual({ allowed: false, reason: "preference_disabled" });
  });

  it("keeps the existing minimal-mode critical-category exception", () => {
    expect(
      evaluatePushCampaignRecipient({ notif_minimal_mode: true }, "messages", dayNow),
    ).toEqual({ allowed: true, reason: "allowed" });
    expect(
      evaluatePushCampaignRecipient({ notif_minimal_mode: true }, "promos", dayNow),
    ).toEqual({ allowed: false, reason: "minimal_mode" });
  });

  it("fails closed when a saved timezone cannot be evaluated", () => {
    expect(
      evaluatePushCampaignRecipient(
        {
          notif_quiet_start: "22:00",
          notif_quiet_end: "07:00",
          reminder_timezone: "Not/A_Real_Zone",
        },
        "promos",
        dayNow,
      ),
    ).toEqual({ allowed: false, reason: "invalid_timezone" });
  });

  it("allows defaults when no preference row or quiet window exists", () => {
    expect(evaluatePushCampaignRecipient(null, "promos", quietNow)).toEqual({
      allowed: true,
      reason: "allowed",
    });
  });
});
