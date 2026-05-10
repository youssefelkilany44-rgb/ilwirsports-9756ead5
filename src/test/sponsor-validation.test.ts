import { describe, it, expect } from "vitest";
import { sponsorSchema, parseSponsorInput } from "@/lib/admin.functions";

const base = { name: "Acme" };

describe("sponsorSchema website field", () => {
  it("accepts missing website", () => {
    const r = sponsorSchema.parse({ ...base });
    expect(r.website ?? null).toBeNull();
  });

  it("coerces blank string to null", () => {
    const r = sponsorSchema.parse({ ...base, website: "" });
    expect(r.website).toBeNull();
  });

  it("coerces whitespace-only to null", () => {
    const r = sponsorSchema.parse({ ...base, website: "   \t " });
    expect(r.website).toBeNull();
  });

  it("accepts null", () => {
    const r = sponsorSchema.parse({ ...base, website: null });
    expect(r.website).toBeNull();
  });

  it("trims a valid URL", () => {
    const r = sponsorSchema.parse({ ...base, website: "  https://ilwir.com  " });
    expect(r.website).toBe("https://ilwir.com");
  });

  it("rejects an invalid URL", () => {
    expect(() => sponsorSchema.parse({ ...base, website: "not-a-url" })).toThrow();
  });
});

describe("parseSponsorInput error formatting", () => {
  it("includes field path and received value", () => {
    try {
      parseSponsorInput({ name: "Acme", website: "nope" });
      throw new Error("should have thrown");
    } catch (e: any) {
      expect(e.message).toContain("website");
      expect(e.message).toContain("nope");
      expect(e.message).toContain("Validation failed");
    }
  });

  it("reports missing name with received: missing", () => {
    try {
      parseSponsorInput({ website: "https://x.com" });
      throw new Error("should have thrown");
    } catch (e: any) {
      expect(e.message).toContain("name");
    }
  });
});
