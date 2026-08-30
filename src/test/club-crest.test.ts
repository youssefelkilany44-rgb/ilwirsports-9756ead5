import { describe, expect, it } from "vitest";
import {
  CREST_PALETTES,
  CREST_SHAPES,
  clubBannerGradient,
  clubCrest,
  clubInitials,
  crestPath,
  crestSeed,
} from "@/lib/club-crest";

describe("clubInitials", () => {
  it("takes the first letter of the first two meaningful words", () => {
    expect(clubInitials("Subang Jaya Futsal")).toBe("SJ");
  });

  it("skips the club-type noise a person would skip when abbreviating", () => {
    // "FC Damansara" is DA, not FD -- nobody calls it "Eff-Dee".
    expect(clubInitials("FC Damansara")).toBe("DA");
    expect(clubInitials("Kelab Sukan Bangsar")).toBe("BA");
    expect(clubInitials("The Sports Club")).toBe("TS");
  });

  it("uses two letters of a single-word name", () => {
    expect(clubInitials("Titans")).toBe("TI");
  });

  it("keeps a one-character name rather than padding it", () => {
    expect(clubInitials("X")).toBe("X");
  });

  it("splits on the punctuation clubs actually use", () => {
    expect(clubInitials("Kota-Damansara")).toBe("KD");
    expect(clubInitials("Padel & Pickle")).toBe("PP");
    expect(clubInitials("KL / PJ United")).toBe("KP");
  });

  it("strips accents so an accented name still yields a plain letter", () => {
    expect(clubInitials("Émile Rovers")).toBe("ER");
  });

  it("never renders an empty crest for a name with no letters", () => {
    expect(clubInitials("⚽️")).toBe("•");
    expect(clubInitials("   ")).toBe("•");
    expect(clubInitials("")).toBe("•");
    expect(clubInitials(null)).toBe("•");
    expect(clubInitials(undefined)).toBe("•");
  });

  it("falls back to the noise words when the name is nothing but noise", () => {
    // "Sports Club" must still get a mark, not a bullet.
    expect(clubInitials("Sports Club")).toBe("SC");
  });
});

describe("crestSeed", () => {
  it("is stable for the same input", () => {
    expect(crestSeed("abc")).toBe(crestSeed("abc"));
  });

  it("stays inside unsigned 32-bit range", () => {
    for (const s of ["", "a", "club", "0".repeat(200)]) {
      const h = crestSeed(s);
      expect(Number.isInteger(h)).toBe(true);
      expect(h).toBeGreaterThanOrEqual(0);
      expect(h).toBeLessThan(2 ** 32);
    }
  });

  it("separates uuids that share a long prefix", () => {
    // Supabase ids differ late. A weak hash clumps them onto one colour, which
    // is exactly the wall-of-identical-squares this module exists to prevent.
    const a = crestSeed("2f6b1c9e-0000-4000-8000-00000000000a");
    const b = crestSeed("2f6b1c9e-0000-4000-8000-00000000000b");
    expect(a % CREST_PALETTES.length).not.toBe(b % CREST_PALETTES.length);
  });
});

describe("clubCrest", () => {
  it("keys on the id, so renaming a club does not change its badge", () => {
    const before = clubCrest({ id: "club-1", name: "Old Name" });
    const after = clubCrest({ id: "club-1", name: "Brand New Name" });
    expect(after.palette.id).toBe(before.palette.id);
    expect(after.shape).toBe(before.shape);
    expect(after.initials).not.toBe(before.initials);
  });

  it("falls back to the name when there is no id", () => {
    expect(clubCrest({ name: "Titans" }).palette.id).toBe(
      clubCrest({ id: "Titans" }).palette.id,
    );
  });

  it("always returns a palette and a shape from the declared sets", () => {
    for (let i = 0; i < 200; i++) {
      const c = clubCrest({ id: `club-${i}` });
      expect(CREST_PALETTES).toContain(c.palette);
      expect(CREST_SHAPES).toContain(c.shape);
    }
  });

  it("spreads a directory across the whole palette set", () => {
    // The 113 public hubs must not all land on emerald.
    const seen = new Set(
      Array.from({ length: 113 }, (_, i) => clubCrest({ id: `hub-${i}` }).palette.id),
    );
    expect(seen.size).toBe(CREST_PALETTES.length);
  });

  it("spreads a directory across the shapes too", () => {
    const seen = new Set(
      Array.from({ length: 113 }, (_, i) => clubCrest({ id: `hub-${i}` }).shape),
    );
    expect(seen.size).toBe(CREST_SHAPES.length);
  });

  it("does not tie shape to palette -- two clubs sharing a colour differ in silhouette", () => {
    const pairs = new Set(
      Array.from(
        { length: 300 },
        (_, i) => {
          const c = clubCrest({ id: `c-${i}` });
          return `${c.palette.id}:${c.shape}`;
        },
      ),
    );
    expect(pairs.size).toBe(CREST_PALETTES.length * CREST_SHAPES.length);
  });

  it("handles a club with neither id nor name without throwing", () => {
    const c = clubCrest({});
    expect(c.initials).toBe("•");
    expect(CREST_PALETTES).toContain(c.palette);
  });
});

describe("palette set", () => {
  it("has unique ids", () => {
    expect(new Set(CREST_PALETTES.map((p) => p.id)).size).toBe(CREST_PALETTES.length);
  });

  it("is all valid six-digit hex, so an SVG stop can never be empty", () => {
    for (const p of CREST_PALETTES) {
      for (const c of [p.from, p.to, p.rim]) {
        expect(c).toMatch(/^#[0-9A-F]{6}$/);
      }
    }
  });

  it("stays inside the brand world -- no hue wheel", () => {
    // A generated hue rotation produces lilac/magenta/mustard, which appear
    // nowhere else in ILWIR. Guard the rim hues against that band.
    for (const p of CREST_PALETTES) {
      const r = parseInt(p.rim.slice(1, 3), 16);
      const g = parseInt(p.rim.slice(3, 5), 16);
      const b = parseInt(p.rim.slice(5, 7), 16);
      const isMagenta = b > g + 40 && r > g + 40;
      expect(isMagenta, `${p.id} rim ${p.rim} is a magenta`).toBe(false);
    }
  });
});

describe("crestPath", () => {
  it("returns a closed path for every shape", () => {
    for (const shape of CREST_SHAPES) {
      const d = crestPath(shape);
      expect(d.startsWith("M")).toBe(true);
      expect(d.trimEnd().endsWith("Z")).toBe(true);
    }
  });

  it("gives each shape its own silhouette", () => {
    expect(new Set(CREST_SHAPES.map(crestPath)).size).toBe(CREST_SHAPES.length);
  });
});

describe("clubBannerGradient", () => {
  it("replaces the one hardcoded green every club used to share", () => {
    const a = clubBannerGradient({ id: "club-a" });
    const b = clubBannerGradient({ id: "club-b" });
    expect(a).toMatch(/^linear-gradient\(135deg, #[0-9A-F]{6} 0%, #[0-9A-F]{6} 100%\)$/);
    expect(a).not.toBe(b);
  });

  it("matches the club's own crest colours", () => {
    const { palette } = clubCrest({ id: "club-a" });
    expect(clubBannerGradient({ id: "club-a" })).toContain(palette.from);
    expect(clubBannerGradient({ id: "club-a" })).toContain(palette.to);
  });
});

describe("no club renders the old identical fallback", () => {
  it("keeps the hardcoded green banner out of the source", async () => {
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    for (const file of [
      "src/routes/clubs.$clubId.tsx",
      "src/components/seo/PublicClubPage.tsx",
      "src/components/clubs/ClubCard.tsx",
    ]) {
      const src = readFileSync(resolve(process.cwd(), file), "utf8");
      expect(src, `${file} still hardcodes one banner for every club`).not.toContain(
        "#0e3a2c",
      );
    }
  });
});
