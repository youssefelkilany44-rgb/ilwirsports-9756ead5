import { describe, it, expect } from "vitest";
import { PHONE_E164_RE, isValidE164Phone, normalizePhoneInput } from "@/lib/phone-input";

describe("normalizePhoneInput", () => {
  it("keeps an empty string empty (clearing the field is allowed)", () => {
    expect(normalizePhoneInput("")).toBe("");
    expect(normalizePhoneInput("   ")).toBe("");
    expect(normalizePhoneInput("()- ")).toBe("");
  });

  it("strips spaces, dashes, and parentheses while preserving the leading '+'", () => {
    expect(normalizePhoneInput("+60 12-345 6789")).toBe("+60123456789");
    expect(normalizePhoneInput("+1 (415) 555-2671")).toBe("+14155552671");
    expect(normalizePhoneInput("+44 20 7946 0958")).toBe("+442079460958");
  });

  it("prepends '+' when the user forgets it (so the tick can validate country code)", () => {
    expect(normalizePhoneInput("60123456789")).toBe("+60123456789");
    expect(normalizePhoneInput("14155552671")).toBe("+14155552671");
  });
});

describe("isValidE164Phone / PHONE_E164_RE", () => {
  it("accepts real E.164 numbers from many countries", () => {
    const valid = [
      "+60123456789",   // Malaysia
      "+6591234567",    // Singapore
      "+14155552671",   // United States
      "+442079460958",  // United Kingdom
      "+61412345678",   // Australia
      "+819012345678",  // Japan
      "+971501234567",  // UAE
      "+919876543210",  // India
      "+8613912345678", // China
      "+491512345678",  // Germany
    ];
    for (const n of valid) {
      expect(isValidE164Phone(n), `${n} should be valid`).toBe(true);
      expect(PHONE_E164_RE.test(n)).toBe(true);
    }
  });

  it("rejects malformed or out-of-range numbers", () => {
    const invalid = [
      "",              // empty
      "123456",        // no '+' and too short
      "+0123456789",   // country code cannot start with 0
      "+1",            // too short
      "+1234567890123456", // too long (>15 digits)
      "+44 20 7946 0958",  // spaces not allowed post-normalize
      "+1-415-555-2671",   // dashes not allowed post-normalize
      "notaphone",     // letters
      "++60123456789", // double plus
    ];
    for (const n of invalid) {
      expect(isValidE164Phone(n), `${n} should be invalid`).toBe(false);
    }
  });

  it("normalize + validate flow ticks green for typical user typing across countries", () => {
    const cases: Array<[string, boolean]> = [
      ["+60 12 345 6789", true],
      ["60123456789", true],
      ["+1 (415) 555-2671", true],
      ["+44 20 7946 0958", true],
      ["0", false],
      ["+", false],
      ["+0 1234567", false],
    ];
    for (const [input, expected] of cases) {
      const normalized = normalizePhoneInput(input);
      expect(isValidE164Phone(normalized), `${input} → ${normalized}`).toBe(expected);
    }
  });
});
