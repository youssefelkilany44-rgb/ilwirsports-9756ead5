/**
 * Spec 014 T-014-045 — preview redaction.
 *
 * A support message can contain anything a frightened customer types: an OTP
 * they were told to read out, a card number, a password. FD-6 requires that
 * none of it reaches a push or email preview.
 *
 * The design is ALLOW-LIST based: the preview never echoes body content at all.
 * It carries a fixed summary plus a sensitivity flag. That is the only way to
 * guarantee the requirement — a deny-list regex will always miss a format.
 *
 * The negative control is the important one: disable the detector and confirm
 * the test actually fails, proving the assertion has teeth.
 */
import { describe, it, expect } from "vitest";
import { bodyLooksSensitive, supportPreview } from "@/components/support/SupportChat";

describe("T-014-045: credential-shaped bodies are detected", () => {
  const SENSITIVE = [
    ["OTP-shaped 6 digits", "my code is 483920 please help"],
    ["labelled otp", "otp: 991122"],
    ["card-shaped PAN", "card 4111111111111111 was declined"],
    ["labelled cvv", "cvv 123"],
    ["labelled password", "password: hunter2"],
    ["email address", "reach me at ahmad@example.com"],
    ["phone-shaped", "call me on 012 345 6789"],
    ["passcode", "passcode=8842"],
  ] as const;

  for (const [label, body] of SENSITIVE) {
    it(`detects ${label}`, () => {
      expect(bodyLooksSensitive(body), body).toBe(true);
    });
  }

  it("NEGATIVE CONTROL: the detector is not a rubber stamp", () => {
    // If this fails, the detector matches everything and proves nothing.
    expect(bodyLooksSensitive("the jersey runs small, should I size up?")).toBe(false);
    expect(bodyLooksSensitive("when will my order ship?")).toBe(false);
    expect(bodyLooksSensitive("salaam, is the match kit back in stock?")).toBe(false);
  });
});

describe("T-014-045: the preview never carries body content", () => {
  it("a sensitive body produces a preview containing none of it", () => {
    const body = "my otp is 483920 and card 4111111111111111 cvv 123";
    const preview = supportPreview("user", bodyLooksSensitive(body));

    for (const secret of ["483920", "4111111111111111", "123", "otp"]) {
      expect(preview, `leaked: ${secret}`).not.toContain(secret);
    }
    expect(preview).toMatch(/sensitive/i);
  });

  it("a benign body also carries no body content (allow-list, not deny-list)", () => {
    const body = "when will my order ship?";
    const preview = supportPreview("user", bodyLooksSensitive(body));
    expect(preview).not.toContain(body);
  });

  it("admin reply previews are equally redacted", () => {
    const preview = supportPreview("admin", true);
    expect(preview).toMatch(/open in app/i);
    expect(preview.length).toBeGreaterThan(5);
  });
});
