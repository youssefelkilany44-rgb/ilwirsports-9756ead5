import { describe, expect, it } from "vitest";
import { evaluatePushCampaignRecipient } from "@/lib/campaign-delivery-policy";

const quietNow = new Date("2026-10-25T15:30:00.000Z"); // 23:30 MYT
const dayNow = new Date("2026-10-25T02:00:00.000Z"); // 10:00 MYT

describe("push campaign recipient policy", () => {
  it("suppresses a recipient inside their midnight-wrapping quiet window", () => {
    expect(
      evaluatePushCampaignRecipient(
        {
          notif_promos: true,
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

  it.each([
    ["missing preference row", undefined],
    ["missing preference field", {}],
    ["null", { notif_promos: null }],
    ["false", { notif_promos: false }],
  ] as const)("requires explicit promo opt-in for %s", (_label, preferences) => {
    expect(evaluatePushCampaignRecipient(preferences, "promos", dayNow)).toEqual({
      allowed: false,
      reason: "preference_disabled",
    });
  });

  it("allows a promo campaign when the recipient explicitly opted in", () => {
    expect(evaluatePushCampaignRecipient({ notif_promos: true }, "promos", dayNow)).toEqual({
      allowed: true,
      reason: "allowed",
    });
  });

  it.each(["store", "drops"])("requires promo and store-drop opt-in for %s campaigns", (category) => {
    expect(evaluatePushCampaignRecipient({ notif_promos: true }, category, dayNow)).toEqual({
      allowed: false,
      reason: "preference_disabled",
    });
    expect(evaluatePushCampaignRecipient({ notif_drops: true }, category, dayNow)).toEqual({
      allowed: false,
      reason: "preference_disabled",
    });
    expect(
      evaluatePushCampaignRecipient({ notif_promos: true, notif_drops: true }, category, dayNow),
    ).toEqual({ allowed: true, reason: "allowed" });
  });

  it("preserves allow-by-default for missing non-promo preference rows", () => {
    expect(evaluatePushCampaignRecipient(undefined, "messages", dayNow)).toEqual({
      allowed: true,
      reason: "allowed",
    });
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
      evaluatePushCampaignRecipient(
        { notif_promos: true, notif_minimal_mode: true },
        "promos",
        dayNow,
      ),
    ).toEqual({ allowed: false, reason: "minimal_mode" });
  });

  it("fails closed when a saved timezone cannot be evaluated", () => {
    expect(
      evaluatePushCampaignRecipient(
        {
          notif_promos: true,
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
    expect(evaluatePushCampaignRecipient(null, "messages", quietNow)).toEqual({
      allowed: true,
      reason: "allowed",
    });
  });
});
