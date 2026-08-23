import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it, expect } from "vitest";
import { normalizeToE164, describeNormalizeError } from "@/lib/phone-e164";

describe("normalizeToE164 — Malaysian default (MY +60)", () => {
  it("converts a bare national mobile number", () => {
    const r = normalizeToE164("0123456789");
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.e164).toBe("+60123456789");
  });

  it("strips spaces, dashes, parentheses and dots", () => {
    const r = normalizeToE164("+60 12-345 6789");
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.e164).toBe("+60123456789");
  });

  it("handles bracketed formats like +(60)12-3456789", () => {
    const r = normalizeToE164("(+60)12-3456789");
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.e164).toBe("+60123456789");
  });

  it("converts the 00 international prefix", () => {
    const r = normalizeToE164("0060123456789");
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.e164).toBe("+60123456789");
  });
});

describe("normalizeToE164 — ILWIR footprint country bounds", () => {
  it("accepts SG (+65) 8-digit numbers", () => {
    const r = normalizeToE164("+6591234567");
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.country).toBe("SG");
  });

  it("rejects SG (+65) wrong digit count", () => {
    const r = normalizeToE164("+659123456");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe("invalid_prefix");
  });

  it("accepts ID (+62) mobile within 8–12 national digits", () => {
    const r = normalizeToE164("+628123456789");
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.country).toBe("ID");
  });

  it("rejects BN (+673) with an 8-digit national part (exactly 7 allowed)", () => {
    const r = normalizeToE164("+67312345678");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe("invalid_prefix");
  });

  it("accepts BN (+673) 7-digit national part", () => {
    const r = normalizeToE164("+6732124567");
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.country).toBe("BN");
  });

  it("accepts TH (+66) mobile within bounds", () => {
    const r = normalizeToE164("+66812345678");
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.country).toBe("TH");
  });

  it("rejects a MY national number too short for any MY line plan", () => {
    const r = normalizeToE164("+6012345");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(["too_short", "invalid_prefix"]).toContain(r.reason);
  });
});

describe("normalizeToE164 — junk rejection (Bland cost protection)", () => {
  it("rejects empty input", () => {
    expect(normalizeToE164("").ok).toBe(false);
    expect(normalizeToE164(null).ok).toBe(false);
    expect(normalizeToE164(undefined).ok).toBe(false);
    expect(normalizeToE164("   ").ok).toBe(false);
  });

  it("rejects letters and words", () => {
    const r = normalizeToE164("call me maybe");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe("invalid_chars");
  });

  it("rejects symbol soup", () => {
    expect(normalizeToE164("++---()").ok).toBe(false);
  });
});

describe("normalizeToE164 — unknown countries fall back to generic E.168", () => {
  it("accepts a plausible UK number without a footprint rule", () => {
    const r = normalizeToE164("+441632960901");
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.e164).toBe("+441632960901");
  });
});

describe("bland-calls.functions.ts — static cost guards", () => {
  it.each([
    ["../lib/bland-calls.functions.ts"],
    ["../lib/ai-call-admin.functions.ts"],
  ])("%s normalizes before any Bland API call", (file) => {
    // Static guard: both call paths import the canonical normalizer.
    const src = readFileSync(
      resolve(process.cwd(), "src/lib", file.replace(/^(\.\.\/lib\/|\.\/)/, "")),
      "utf8",
    );
    expect(src).toContain('from "@/lib/phone-e164"');
    expect(src).toContain("normalizeToE164(");
  });
});

describe("describeNormalizeError — every reason maps to copy", () => {
  it("never returns undefined for known reasons", () => {
    for (const reason of [
      "empty",
      "too_short",
      "too_long",
      "invalid_chars",
      "no_country",
      "invalid_prefix",
      "invalid_format",
    ] as const) {
      expect(describeNormalizeError({ ok: false, reason })).toBeTruthy();
    }
  });
});
