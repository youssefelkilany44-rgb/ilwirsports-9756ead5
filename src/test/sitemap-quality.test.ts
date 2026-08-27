/**
 * Nothing gated the public sitemaps, so anything typed into the app became a
 * URL submitted to Google. Among the 356 live URLs:
 *   /club/klllllllllllllllllllllllllllllllllllllll
 *   /venues/hgfhc-mp9lte66
 *   two /venues/best-bola-challenger-futsal-centre-* pages, identical titles
 * on the domain under AdSense review. These lock the two rules code owns:
 * never publish the same thing twice, never publish keyboard mash.
 */
import { describe, expect, it } from "vitest";
import {
  dedupeByIdentity,
  identityOf,
  isJunkSlug,
  recencyRank,
} from "@/lib/sitemap-quality";

describe("isJunkSlug", () => {
  it("rejects the two junk slugs that reached the live sitemaps", () => {
    expect(isJunkSlug("klllllllllllllllllllllllllllllllllllllll")).toBe(true);
    expect(isJunkSlug("aaaaa")).toBe(true);
  });

  it("keeps real slugs from the live sitemaps", () => {
    for (const slug of [
      "arena-sukan-kuala-lumpur-mqus71ou",
      "best-bola-challenger-futsal-centre-ms36f1v5",
      "stadium-mbpj-kelana-jaya",
      "kuala-lumpur-football-club",
      "swimming-uala-umpur-club",
      "ss13-football-subang",
    ]) {
      expect(isJunkSlug(slug), slug).toBe(false);
    }
  });

  it("does not reject a four-run, which real words can reach", () => {
    expect(isJunkSlug("aaaa")).toBe(false);
  });
});

describe("identityOf", () => {
  it("ignores case and whitespace shape", () => {
    expect(identityOf("  Best Bola   Challenger ", "KL")).toBe(
      identityOf("best bola challenger", "kl"),
    );
  });

  it("keeps same-named venues in different cities apart", () => {
    expect(identityOf("Padang Merbok", "Kuala Lumpur")).not.toBe(
      identityOf("Padang Merbok", "Penang"),
    );
  });

  it("tolerates a missing qualifier", () => {
    expect(identityOf("Solo Venue", null)).toBe(identityOf("Solo Venue", undefined));
  });
});

describe("dedupeByIdentity", () => {
  type Row = { slug: string; name: string; city: string | null; updated_at: string | null };
  const rows: Row[] = [
    {
      slug: "best-bola-challenger-futsal-centre-ms36f1v5",
      name: "Best Bola Challenger Futsal Centre",
      city: "Kuala Lumpur",
      updated_at: "2026-01-01T00:00:00.000Z",
    },
    {
      slug: "best-bola-challenger-futsal-centre-ms36foas",
      name: "Best Bola Challenger Futsal Centre",
      city: "Kuala Lumpur",
      updated_at: "2026-08-01T00:00:00.000Z",
    },
    {
      slug: "padang-merbok-kl",
      name: "Padang Merbok",
      city: "Kuala Lumpur",
      updated_at: "2026-05-01T00:00:00.000Z",
    },
  ];
  const run = (input: Row[]) =>
    dedupeByIdentity(
      input,
      (r) => identityOf(r.name, r.city),
      (r) => recencyRank(r.updated_at),
      (r) => r.slug,
    );

  it("publishes the real duplicate pair once", () => {
    const out = run(rows);
    expect(out).toHaveLength(2);
    expect(out.filter((r) => r.name.startsWith("Best Bola"))).toHaveLength(1);
  });

  it("keeps the most recently updated of a duplicate pair", () => {
    expect(run(rows).find((r) => r.name.startsWith("Best Bola"))!.slug).toBe(
      "best-bola-challenger-futsal-centre-ms36foas",
    );
  });

  it("leaves distinct venues alone", () => {
    expect(run(rows).some((r) => r.slug === "padang-merbok-kl")).toBe(true);
  });

  it("is stable across input order — a sitemap must not reshuffle per build", () => {
    const a = run(rows).map((r) => r.slug).sort();
    const b = run([...rows].reverse()).map((r) => r.slug).sort();
    expect(a).toEqual(b);
  });

  it("is deterministic when timestamps are missing", () => {
    const undated: Row[] = [
      { slug: "z-court", name: "Court", city: null, updated_at: null },
      { slug: "a-court", name: "Court", city: null, updated_at: null },
    ];
    expect(run(undated)[0].slug).toBe("a-court");
    expect(run([...undated].reverse())[0].slug).toBe("a-court");
  });

  it("returns nothing for nothing", () => {
    expect(run([])).toEqual([]);
  });
});

describe("recencyRank", () => {
  it("sorts newer before older", () => {
    expect(recencyRank("2026-08-01T00:00:00Z")).toBeLessThan(recencyRank("2026-01-01T00:00:00Z"));
  });

  it("sorts a missing or unparseable timestamp last", () => {
    expect(recencyRank(null)).toBe(Number.MAX_SAFE_INTEGER);
    expect(recencyRank("not a date")).toBe(Number.MAX_SAFE_INTEGER);
  });
});
