/**
 * Slug grammar — the URL gate for every product-add path (manual admin,
 * MCP, and AliExpress/Shopee import all slugify a title). A slug that fails
 * SLUG_REGEX is rejected by the Postgres check constraint, so a bad slug =
 * a failed product create. These lock the contract: whatever slugify emits
 * must satisfy isValidSlug (given >= 3 usable chars).
 */
import { describe, expect, it } from "vitest";
import {
  slugify,
  isValidSlug,
  validateSlugStrict,
  slugErrorMessage,
  uniqueSlugFrom,
  RESERVED_SLUGS,
  SLUG_MAX,
  SLUG_MIN,
} from "@/lib/slug";

describe("slugify", () => {
  it("kebab-cases a normal product title", () => {
    expect(slugify("ILWIR Home Kit")).toBe("ilwir-home-kit");
  });

  it("strips diacritics and apostrophes", () => {
    expect(slugify("Café Player's Kit")).toBe("cafe-players-kit");
  });

  it("collapses runs of separators and trims edge dashes", () => {
    expect(slugify("  --Signal   Jersey!!--  ")).toBe("signal-jersey");
  });

  it("caps length at SLUG_MAX", () => {
    expect(slugify("a".repeat(80)).length).toBe(SLUG_MAX);
  });

  it("REGRESSION: never emits a trailing dash even when the length cap lands on one", () => {
    // 47 'a's + space + 'b' → "aaa…a-b" (49 chars); slice(0,48) would cut to
    // "aaa…a-" (trailing dash) unless we re-trim after the cap.
    const title = "a".repeat(47) + " b";
    const slug = slugify(title);
    expect(slug.endsWith("-")).toBe(false);
    expect(isValidSlug(slug)).toBe(true);
  });

  it("everything slugify emits (with enough chars) passes isValidSlug", () => {
    for (const t of [
      "ILWIR Home Kit",
      "Complete Player System",
      "Momentum 2x XP Boost",
      "Raya 2026 — Limited Drop",
      "a".repeat(60) + " tail word here",
    ]) {
      const s = slugify(t);
      if (s.length >= SLUG_MIN) expect(isValidSlug(s)).toBe(true);
    }
  });
});

describe("isValidSlug", () => {
  it("accepts a well-formed slug", () => {
    expect(isValidSlug("ilwir-home-kit")).toBe(true);
  });
  it.each(["ab", "-lead", "trail-", "UPPER", "has space", "under_score", "a".repeat(49)])(
    "rejects %s",
    (bad) => {
      expect(isValidSlug(bad)).toBe(false);
    },
  );
});

describe("validateSlugStrict", () => {
  it("passes a clean custom slug", () => {
    expect(validateSlugStrict("vanguard-drop")).toEqual({ ok: true, slug: "vanguard-drop" });
  });
  it("flags too short", () => {
    expect(validateSlugStrict("ab")).toEqual({ ok: false, error: "too_short" });
  });
  it("flags too long", () => {
    expect(validateSlugStrict("a".repeat(SLUG_MAX + 1))).toEqual({
      ok: false,
      error: "too_long",
    });
  });
  it("flags invalid characters", () => {
    expect(validateSlugStrict("bad slug")).toEqual({ ok: false, error: "invalid_chars" });
  });
  it("flags a reserved system word (store/cart/checkout)", () => {
    for (const r of ["store", "cart", "checkout", "admin"]) {
      expect(validateSlugStrict(r)).toEqual({ ok: false, error: "reserved" });
    }
  });
  it("flags profanity", () => {
    expect(validateSlugStrict("shit-kit").ok).toBe(false);
  });
  it("lowercases and trims before validating", () => {
    expect(validateSlugStrict("  Vanguard-Drop  ")).toEqual({ ok: true, slug: "vanguard-drop" });
  });
  it("every SlugError has a human message", () => {
    for (const err of ["too_short", "too_long", "invalid_chars", "reserved", "profane"] as const) {
      expect(slugErrorMessage(err).length).toBeGreaterThan(0);
    }
  });
});

describe("uniqueSlugFrom", () => {
  it("returns the base slug when it is free", async () => {
    const s = await uniqueSlugFrom("Signal Jersey", async () => false);
    expect(s).toBe("signal-jersey");
  });

  it("appends a disambiguator when the base is taken", async () => {
    const taken = new Set(["signal-jersey"]);
    const s = await uniqueSlugFrom("Signal Jersey", async (c) => taken.has(c));
    expect(s).not.toBe("signal-jersey");
    expect(s.startsWith("signal-jersey-")).toBe(true);
    expect(isValidSlug(s)).toBe(true);
  });

  it("never returns a reserved slug even if the title slugifies to one", async () => {
    const s = await uniqueSlugFrom("store", async () => false);
    expect(RESERVED_SLUGS.has(s)).toBe(false);
    expect(isValidSlug(s)).toBe(true);
  });

  it("pads a too-short base to the minimum length", async () => {
    const s = await uniqueSlugFrom("A", async () => false);
    expect(s.length).toBeGreaterThanOrEqual(SLUG_MIN);
    expect(isValidSlug(s)).toBe(true);
  });
});
