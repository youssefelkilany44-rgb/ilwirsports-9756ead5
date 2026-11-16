/**
 * Signed invite tokens — pure client-safe helpers.
 *
 * Covers URL parsing, code alphabet hygiene, and round-trip formatting.
 * Signature math is server-side (HMAC over a DB secret) and is exercised
 * by integration tests against the deployed worker.
 */
import { describe, it, expect } from "vitest";
import {
  parseInviteToken,
  formatInviteToken,
  generateRawInviteCode,
  isInviteCode,
  isInviteSignature,
} from "@/lib/invite-tokens";

describe("invite token parsing", () => {
  it("parses a well-formed CODE-SIG token", () => {
    expect(parseInviteToken("A7K9QX-V8M3K2")).toEqual({
      code: "A7K9QX",
      signature: "V8M3K2",
    });
  });

  it("upper-cases lowercased URLs", () => {
    expect(parseInviteToken("a7k9qx-v8m3k2")).toEqual({
      code: "A7K9QX",
      signature: "V8M3K2",
    });
  });

  it("rejects confusing characters (0, O, 1, I, L) in the code", () => {
    expect(parseInviteToken("A7K0QX-V8M3K2")).toBeNull();
    expect(parseInviteToken("A7KIQX-V8M3K2")).toBeNull();
    expect(parseInviteToken("A7KLQX-V8M3K2")).toBeNull();
  });

  it("rejects malformed shapes", () => {
    expect(parseInviteToken("")).toBeNull();
    expect(parseInviteToken("ABCDEF")).toBeNull();
    expect(parseInviteToken("ABCDEFG-XYZ123")).toBeNull(); // 7-char code
    expect(parseInviteToken("A7K9QX-V8M3K")).toBeNull(); // short sig
    expect(parseInviteToken("../../etc/passwd")).toBeNull();
  });

  it("format + parse round-trip", () => {
    const code = generateRawInviteCode();
    expect(isInviteCode(code)).toBe(true);
    const token = formatInviteToken(code, "ABCDEF");
    const parsed = parseInviteToken(token);
    expect(parsed?.code).toBe(code);
    expect(parsed?.signature).toBe("ABCDEF");
  });

  it("generated codes contain only the safe alphabet", () => {
    for (let i = 0; i < 100; i++) {
      const c = generateRawInviteCode();
      expect(c).toMatch(/^[A-HJ-NP-Z2-9]{16}$/);
    }
  });

  it("signature validator accepts base32 alphabet only", () => {
    expect(isInviteSignature("ABCDEF")).toBe(true);
    expect(isInviteSignature("234567")).toBe(true);
    expect(isInviteSignature("11111A")).toBe(false); // 1 not allowed
    expect(isInviteSignature("abcdef")).toBe(false); // must be upper
  });
});
