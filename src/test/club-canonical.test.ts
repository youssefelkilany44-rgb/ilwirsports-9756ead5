/**
 * 72 of the 113 club URLs in the live sitemap were legacy duplicates of the
 * other 41 — same club name, second slug, each page self-canonicalising, all
 * submitted to search engines on the domain under AdSense review. These lock
 * the dedupe so a build can never publish both again.
 *
 * The mangled shapes are real ones taken from the live sitemap.
 */
import { describe, expect, it } from "vitest";
import {
  citySlugPart,
  expectedSlug,
  identityKey,
  isJunkSlug,
  pickCanonicalClubs,
  type ClubRow,
} from "@/lib/club-canonical";

const club = (over: Partial<ClubRow>): ClubRow => ({
  id: "id-1",
  slug: "kuala-lumpur-swimming-club",
  name: "Kuala Lumpur Swimming Club",
  city: "Kuala Lumpur",
  sportSlug: "swimming",
  updatedAt: "2026-08-01T00:00:00.000Z",
  ...over,
});

describe("citySlugPart", () => {
  it("keeps every letter of a multi-word city", () => {
    expect(citySlugPart("Kuala Lumpur")).toBe("kuala-lumpur");
    expect(citySlugPart("New York")).toBe("new-york");
  });

  it("is idempotent on already-slugged input", () => {
    expect(citySlugPart("kuala-lumpur")).toBe("kuala-lumpur");
  });

  it("strips accents rather than dropping the letter", () => {
    expect(citySlugPart("Zürich")).toBe("zurich");
  });
});

describe("expectedSlug", () => {
  it("is city-then-sport", () => {
    expect(expectedSlug({ city: "Kuala Lumpur", sportSlug: "swimming" })).toBe(
      "kuala-lumpur-swimming-club",
    );
  });

  it("is unknown when the club has no city or no sport", () => {
    expect(expectedSlug({ city: null, sportSlug: "swimming" })).toBeNull();
    expect(expectedSlug({ city: "Kuala Lumpur", sportSlug: null })).toBeNull();
    expect(expectedSlug({ city: "   ", sportSlug: "swimming" })).toBeNull();
  });
});

describe("isJunkSlug", () => {
  it("rejects the test-typing slug that reached the live sitemap", () => {
    expect(isJunkSlug("klllllllllllllllllllllllllllllllllllllll")).toBe(true);
  });

  it("keeps every real slug from the live sitemap", () => {
    for (const slug of [
      "kuala-lumpur-football-club",
      "petaling-jaya-volleyball-club",
      "johor-bahru-cycling-club",
      "swimming-uala-umpur-club",
      "volleyball-ingapore-club",
      "shah-alam-running-club",
    ]) {
      expect(isJunkSlug(slug)).toBe(false);
    }
  });
});

describe("pickCanonicalClubs", () => {
  it("publishes one URL when two rows are the same club", () => {
    const rows = [
      club({ id: "new", slug: "kuala-lumpur-swimming-club" }),
      club({ id: "legacy", slug: "swimming-uala-umpur-club" }),
    ];
    const picked = pickCanonicalClubs(rows);
    expect(picked).toHaveLength(1);
    expect(picked[0].slug).toBe("kuala-lumpur-swimming-club");
  });

  it("prefers today's slug shape even when the legacy row is newer", () => {
    const rows = [
      club({ id: "new", slug: "kuala-lumpur-swimming-club", updatedAt: "2026-01-01T00:00:00Z" }),
      club({ id: "legacy", slug: "swimming-uala-umpur-club", updatedAt: "2026-08-27T00:00:00Z" }),
    ];
    expect(pickCanonicalClubs(rows)[0].slug).toBe("kuala-lumpur-swimming-club");
  });

  it("falls back to the newest row when neither slug matches", () => {
    const rows = [
      club({ id: "a", slug: "swimming-uala-umpur-club", updatedAt: "2026-01-01T00:00:00Z" }),
      club({ id: "b", slug: "swim-kl-club", updatedAt: "2026-08-27T00:00:00Z" }),
    ];
    expect(pickCanonicalClubs(rows)[0].slug).toBe("swim-kl-club");
  });

  it("is deterministic when rows are indistinguishable", () => {
    const rows = [
      club({ id: "a", slug: "b-club", updatedAt: null }),
      club({ id: "b", slug: "a-club", updatedAt: null }),
    ];
    expect(pickCanonicalClubs(rows)[0].slug).toBe("a-club");
    expect(pickCanonicalClubs([...rows].reverse())[0].slug).toBe("a-club");
  });

  it("drops the junk slug entirely instead of canonicalising it", () => {
    const rows = [club({ id: "junk", slug: "klllllllllllllllllllll", name: "kl" })];
    expect(pickCanonicalClubs(rows)).toEqual([]);
  });

  it("keeps genuinely different clubs apart", () => {
    const rows = [
      club({ id: "a", name: "Kuala Lumpur Swimming Club", slug: "kuala-lumpur-swimming-club" }),
      club({
        id: "b",
        name: "Kuala Lumpur Football Club",
        slug: "kuala-lumpur-football-club",
        sportSlug: "football",
      }),
    ];
    expect(pickCanonicalClubs(rows)).toHaveLength(2);
  });

  it("does not merge same-named clubs in different cities", () => {
    const rows = [
      club({ id: "a", name: "Riverside FC", city: "Kuala Lumpur", slug: "kl-riverside" }),
      club({ id: "b", name: "Riverside FC", city: "Penang", slug: "penang-riverside" }),
    ];
    expect(pickCanonicalClubs(rows)).toHaveLength(2);
  });

  it("collapses the real 8-city legacy family to one URL per city", () => {
    // Every one of these appeared in the live sitemap alongside its twin.
    const legacy = [
      ["Kuala Lumpur", "uala-umpur"],
      ["Singapore", "ingapore"],
      ["Jakarta", "akarta"],
      ["Dubai", "ubai"],
      ["Riyadh", "iyadh"],
      ["London", "ondon"],
      ["Sydney", "ydney"],
      ["Cairo", "airo"],
    ] as const;
    const rows = legacy.flatMap(([city, mangled], i) => [
      club({ id: `new-${i}`, name: `${city} Swimming Club`, city, slug: `${citySlugPart(city)}-swimming-club` }),
      club({ id: `old-${i}`, name: `${city} Swimming Club`, city, slug: `swimming-${mangled}-club` }),
    ]);
    const picked = pickCanonicalClubs(rows);
    expect(picked).toHaveLength(8);
    for (const p of picked) expect(p.slug).toBe(expectedSlug(p));
  });

  it("keeps a club with no city, rather than silently dropping it", () => {
    const rows = [club({ id: "solo", city: null, slug: "some-real-club" })];
    expect(pickCanonicalClubs(rows)).toHaveLength(1);
  });
});

describe("identityKey", () => {
  it("ignores case and surrounding whitespace", () => {
    expect(identityKey({ name: "  KL Swim Club ", city: "Kuala Lumpur" })).toBe(
      identityKey({ name: "kl swim club", city: "kuala lumpur" }),
    );
  });
});
