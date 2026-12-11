import { describe, expect, it } from "vitest";
import { classifyCreateRefusal, createRefusalText } from "@/lib/session-create-refusal";
import { sessionCreateWizardCopy } from "@/lib/i18n/domains/session-create-wizard";
import { PAID_SESSION_NEEDS_QR_MESSAGE } from "@/lib/session-payment-rules";

const en = sessionCreateWizardCopy.en as Record<string, string>;
const t = (key: string, params?: Record<string, string | number>) =>
  (en[key] ?? key).replace(/\{(\w+)\}/g, (_m, name: string) => String(params?.[name] ?? ""));
const shown = (message: string) => {
  const refusal = classifyCreateRefusal(message);
  return refusal ? { code: refusal.code, action: refusal.action, text: createRefusalText(refusal, t) } : null;
};

describe("session create refusals are shown in plain language", () => {
  it("free host at the limit: says the free plan includes two active sessions and points to ILWIR+ with no price", () => {
    const out = shown(
      "MEMBERSHIP_REQUIRED:host.unlimited:Free hosts can have 2 active sessions. Upgrade to ILWIR+ for unlimited hosting.",
    );
    expect(out?.code).toBe("MEMBERSHIP_REQUIRED:host.unlimited");
    expect(out?.action).toBe("membership");
    expect(out?.text).toContain("The free plan includes 2 active sessions");
    expect(out?.text).toContain("ILWIR+");
    expect(out?.text).not.toMatch(/MYR|RM\s?\d|\d+\s?\/\s?month|MEMBERSHIP_REQUIRED/i);
  });

  it.each([
    ["MEMBERSHIP_RESOLUTION_FAILED: membership could not be verified", "MEMBERSHIP_RESOLUTION_FAILED"],
    ["Membership resolution failed: unavailable", "MEMBERSHIP_RESOLUTION_FAILED"],
    ["HOST_CAP_BUSY_RETRY", "HOST_CAP_BUSY_RETRY"],
    ["HOST_CAP_READ_COMMITTED_REQUIRED", "HOST_CAP_READ_COMMITTED_REQUIRED"],
    ["SPLIT_HALVES_NOT_RELEASED: package joining and payment validation are not available yet.", "SPLIT_HALVES_NOT_RELEASED"],
    ["SPLIT_HALVES_MIXED_PAYMENT_UNSUPPORTED: each package must be paid, or all must be free.", "SPLIT_HALVES_MIXED_PAYMENT_UNSUPPORTED"],
    ["SPLIT_HALVES_HOSTING_DISABLED: ILWIR has temporarily hidden the mode.", "SPLIT_HALVES_HOSTING_DISABLED"],
    ["SPLIT_HALVES_PRICE_MISMATCH: full-match price must match the stored session fee in MYR.", "SPLIT_HALVES_PRICE_MISMATCH"],
    ["SPLIT_HALVES_SERIES_PENDING: weekly/recurring packages require verified series inheritance.", "SPLIT_HALVES_SERIES_PENDING"],
    ["SPLIT_HALVES_INVALID_CONFIG", "SPLIT_HALVES_INVALID_CONFIG"],
    ["SPLIT_HALVES_QR_ATTESTATION_REQUIRED", "SPLIT_HALVES_QR_ATTESTATION_REQUIRED"],
    ["SPLIT_HALVES_ATTESTATION_INPUT_INVALID", "SPLIT_HALVES_ATTESTATION_INPUT_INVALID"],
    ["SPLIT_HALVES_ATTESTATION_UNAVAILABLE", "SPLIT_HALVES_ATTESTATION_UNAVAILABLE"],
    ["SPLIT_HALVES_QR_UNTRUSTED: x", "SPLIT_HALVES_QR_UNTRUSTED"],
    ["SPLIT_HALVES_QR_UNREADABLE: x", "SPLIT_HALVES_QR_UNREADABLE"],
    ["SPLIT_HALVES_QR_NOT_REUSABLE: x", "SPLIT_HALVES_QR_NOT_REUSABLE"],
    ["SPLIT_HALVES_QR_STORAGE_UNAVAILABLE: x", "SPLIT_HALVES_QR_STORAGE_UNAVAILABLE"],
    ["SPLIT_HALVES_QR_SERVER_UNAVAILABLE: x", "SPLIT_HALVES_QR_SERVER_UNAVAILABLE"],
    ["SPLIT_HALVES_QR_IMAGE_TOO_LARGE: x", "SPLIT_HALVES_QR_IMAGE_TOO_LARGE"],
    ["Invalid sport settings: Pick a ball type that suits this format.", "INVALID_SPORT_SETTINGS"],
    [PAID_SESSION_NEEDS_QR_MESSAGE, "PAID_SESSION_NEEDS_QR"],
    ["A club challenge needs BOTH home_club_id and away_club_id.", "CLUB_CHALLENGE_INVALID"],
    ["A club cannot challenge itself.", "CLUB_CHALLENGE_INVALID"],
    ["Unknown club in challenge fixture.", "CLUB_CHALLENGE_INVALID"],
    ["Only an owner or admin of one of the two clubs can create the challenge.", "CLUB_ROLE_REQUIRED"],
    ["You can only assign sessions to clubs you own or admin.", "CLUB_ROLE_REQUIRED"],
    ["Not authenticated", "NOT_SIGNED_IN"],
    ["UNAUTHORIZED", "NOT_SIGNED_IN"],
    ["Unauthorized: Invalid token", "NOT_SIGNED_IN"],
    [JSON.stringify([{ code: "too_small", path: ["title"], message: "Too small" }]), "INVALID_INPUT:title"],
    [JSON.stringify([{ code: "too_big", path: ["capacity"], message: "Too big" }]), "INVALID_INPUT:capacity"],
    [JSON.stringify([{ code: "too_big", path: ["fee_cents"], message: "Too big" }]), "INVALID_INPUT:fee_cents"],
    [JSON.stringify([{ code: "invalid_type", path: ["lat"], message: "Invalid" }]), "INVALID_INPUT"],
  ])("%s is shown as a sentence, never as a code", (message, code) => {
    const out = shown(message);
    expect(out?.code).toBe(code);
    expect(out?.text.length).toBeGreaterThan(30);
    // A translated sentence, not a missing key and not a raw server code.
    expect(out?.text).not.toMatch(/^sessions\.create\./);
    expect(out?.text).not.toMatch(/[A-Z]{4,}_[A-Z_]{3,}|home_club_id|fee_cents/);
  });

  it.each([
    "Failed to fetch",
    "HOST_CAP_BUSY_RETRY_EXTRA",
    "duplicate key value violates unique constraint",
    "Session creation failed before host seating completed",
    "[not json",
    "[]",
  ])("%s stays unknown so the host is never invited to create twice", (message) => {
    expect(classifyCreateRefusal(message)).toBeNull();
  });

  it("every locale carries every refusal sentence", () => {
    const keys = Object.keys(en).filter((key) => key.startsWith("sessions.create.refusal."));
    expect(keys.length).toBe(21);
    for (const [locale, copy] of Object.entries(sessionCreateWizardCopy)) {
      for (const key of keys) {
        expect((copy as Record<string, string>)[key], `${locale}:${key}`).toBeTruthy();
      }
      expect((copy as Record<string, string>)["sessions.create.refusal.membership"]).toContain("{max}");
      expect((copy as Record<string, string>)["sessions.create.refusal.membership"]).toContain("ILWIR+");
    }
  });
});
