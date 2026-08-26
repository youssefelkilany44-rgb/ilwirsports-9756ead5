import { describe, it, expect } from "vitest";
import { normalizeToE164 } from "@/lib/phone-e164";

/**
 * REGRESSION: the MY rule required a national part of >= 9 digits, which is
 * only true for mobile (01x) and for Klang Valley landlines (03 + 8-digit
 * subscriber). Every other state's fixed line has a 7-digit subscriber, so its
 * national part is 8 digits — and real users in Penang, Perak, Johor and
 * Kelantan were told their own landline was invalid during the required
 * onboarding phone step.
 */
describe("normalizeToE164 — MY fixed-line numbers (8-digit national part)", () => {
  const landlines: Array<[string, string, string]> = [
    ["Kelantan/Terengganu/Pahang", "09-123 4567", "+6091234567"],
    ["Penang/Kedah", "04-123 4567", "+6041234567"],
    ["Perak", "05-123 4567", "+6051234567"],
    ["Johor", "07-123 4567", "+6071234567"],
    ["Melaka/NS", "06-123 4567", "+6061234567"],
  ];

  for (const [state, input, expected] of landlines) {
    it(`accepts a ${state} landline (${input})`, () => {
      const r = normalizeToE164(input);
      expect(r.ok).toBe(true);
      if (r.ok) expect(r.e164).toBe(expected);
    });
  }

  it("still accepts a Klang Valley landline (9-digit national part)", () => {
    const r = normalizeToE164("03-1234 5678");
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.e164).toBe("+60312345678");
  });
});

describe("normalizeToE164 — mobile stays strict after the landline widening", () => {
  it("still rejects a too-short 01x mobile number", () => {
    // 8-digit national starting with 1 — allowed by the widened bounds, but
    // must still fail because no MY mobile is this short.
    const r = normalizeToE164("+6012345678".slice(0, 11));
    // "+6012345678" -> national "12345678" (8) -> mobile guard rejects.
    expect(r.ok).toBe(false);
  });

  it("still accepts a normal 10-digit mobile", () => {
    const r = normalizeToE164("012-345 6789");
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.e164).toBe("+60123456789");
  });
});
