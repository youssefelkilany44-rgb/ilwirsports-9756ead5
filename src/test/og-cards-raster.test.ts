/**
 * Link-preview crawlers (WhatsApp, Facebook, X, iMessage, Telegram) accept
 * PNG/JPEG only and drop an `og:image` that serves `image/svg+xml` without
 * any visible error. Every `/og/*` and `/api/public/og/*` endpoint in this
 * app returns SVG, so pointing `og:image` at one renders a preview with no
 * image at all.
 *
 * That is exactly what buildCitySeoHead did — live-confirmed 2026-08-27:
 *   GET https://ilwirsports.app/og/padel-kuala-lumpur
 *     -> 200  content-type: image/svg+xml
 * while every /sports/<sport>/my/<city> hub named it as its og:image.
 *
 * These tests lock the whole class shut, not just that one line.
 */
import { readFileSync, existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  isOgCardPath,
  OG_CARD_HEIGHT,
  OG_CARD_SLUGS,
  OG_CARD_TYPE,
  OG_CARD_WIDTH,
  ogCardPath,
  ogCardUrl,
} from "@/lib/og-cards";

const ROOT = path.resolve(__dirname, "..", "..");
const CARD_DIR = path.join(ROOT, "public", "og", "cards");

/** PNG signature + IHDR width/height, without pulling in an image library. */
function readPng(file: string): { isPng: boolean; width: number; height: number } {
  const buf = readFileSync(file);
  const isPng =
    buf.length > 24 &&
    buf[0] === 0x89 &&
    buf.toString("ascii", 1, 4) === "PNG" &&
    buf.toString("ascii", 12, 16) === "IHDR";
  return {
    isPng,
    width: isPng ? buf.readUInt32BE(16) : 0,
    height: isPng ? buf.readUInt32BE(20) : 0,
  };
}

describe("og card assets", () => {
  it("ships a real PNG for every advertised slug, plus the fallback", () => {
    for (const slug of [...OG_CARD_SLUGS, "default"]) {
      const file = path.join(CARD_DIR, `${slug}.png`);
      expect(existsSync(file), `missing card: ${slug}.png`).toBe(true);
      const png = readPng(file);
      expect(png.isPng, `${slug}.png is not a PNG`).toBe(true);
      expect([png.width, png.height], `${slug}.png wrong size`).toEqual([
        OG_CARD_WIDTH,
        OG_CARD_HEIGHT,
      ]);
    }
  });

  it("declares the media type crawlers actually accept", () => {
    expect(OG_CARD_TYPE).toBe("image/png");
  });

  it("has no card on disk that the module forgot to advertise", () => {
    const onDisk = readdirSync(CARD_DIR)
      .filter((f) => f.endsWith(".png"))
      .map((f) => f.replace(/\.png$/, ""))
      .filter((s) => s !== "default");
    expect([...onDisk].sort()).toEqual([...OG_CARD_SLUGS].sort());
  });
});

describe("ogCardPath", () => {
  it("returns the sport's own card when one exists", () => {
    expect(ogCardPath("padel")).toBe("/og/cards/padel.png");
    expect(ogCardPath("PADEL")).toBe("/og/cards/padel.png");
    expect(ogCardPath("  futsal ")).toBe("/og/cards/futsal.png");
  });

  it("falls back for sports without a card, and for nothing at all", () => {
    // The sitemap serves sports that are not in SUPPORTED_SPORT_SLUGS, so
    // this fallback is load-bearing, not defensive decoration.
    expect(ogCardPath("underwater-hockey")).toBe("/og/cards/default.png");
    expect(ogCardPath(null)).toBe("/og/cards/default.png");
    expect(ogCardPath(undefined)).toBe("/og/cards/default.png");
    expect(ogCardPath("")).toBe("/og/cards/default.png");
  });

  it("never returns an SVG path", () => {
    for (const slug of [...OG_CARD_SLUGS, "nope", ""]) {
      expect(ogCardPath(slug).endsWith(".png")).toBe(true);
    }
  });

  it("builds an absolute URL — crawlers reject a root-relative og:image", () => {
    expect(ogCardUrl("https://ilwirsports.app", "padel")).toBe(
      "https://ilwirsports.app/og/cards/padel.png",
    );
  });
});

describe("isOgCardPath", () => {
  it("recognises our own cards", () => {
    expect(isOgCardPath("https://ilwirsports.app/og/cards/padel.png")).toBe(true);
  });

  it("rejects arbitrary uploads, whose real size we do not know", () => {
    expect(isOgCardPath("https://cdn.example.com/club-banner.jpg")).toBe(false);
    expect(isOgCardPath("https://ilwirsports.app/og-default.jpg")).toBe(false);
    expect(isOgCardPath("https://ilwirsports.app/og/padel-kuala-lumpur")).toBe(false);
  });
});

describe("no meta builder may advertise an SVG share image", () => {
  const metaFiles = [
    "src/lib/seo-public-meta.ts",
    "src/lib/seo-article-meta.ts",
    "src/lib/seo-jsonld.ts",
  ];

  it("never points og:image at a dynamic SVG endpoint", () => {
    for (const rel of metaFiles) {
      const src = readFileSync(path.join(ROOT, rel), "utf8");
      // `${APP_ORIGIN}/og/<something>` with no .png is the SVG endpoint.
      const svgEndpoint = /APP_ORIGIN\}\/(?:api\/public\/)?og\/(?!cards\/)[^`"']*/g;
      const hits = [...src.matchAll(svgEndpoint)].map((m) => m[0]);
      expect(hits, `${rel} points a share image at an SVG endpoint`).toEqual([]);
    }
  });

  it("guards og:image dimensions behind isOgCardPath", () => {
    const src = readFileSync(path.join(ROOT, "src/lib/seo-public-meta.ts"), "utf8");
    const dimsAt = src.indexOf('property: "og:image:width"');
    const guardAt = src.indexOf("isOgCardPath(image)");
    expect(dimsAt, "og:image:width is not declared at all").toBeGreaterThan(-1);
    expect(guardAt, "dimensions are declared without the card guard").toBeGreaterThan(-1);
    expect(guardAt).toBeLessThan(dimsAt);
  });
});

describe("share images on the pages people actually share", () => {
  it("gives a club with no banner and no logo a real share image", async () => {
    const { buildClubSeoHead } = await import("@/lib/seo-public-meta");
    const head = buildClubSeoHead({
      slug: "kuala-lumpur-swimming-club",
      name: "Kuala Lumpur Swimming Club",
      description: null,
      city: "Kuala Lumpur",
      sport: "Swimming",
      logo: null,
      banner: null,
      memberCount: 2,
    });
    const image = head.meta.find((m) => m.property === "og:image")?.content;
    expect(image).toBe("https://ilwirsports.app/og/cards/swimming.png");
    // ...and because it IS our card, its size is stated as fact.
    expect(head.meta.find((m) => m.property === "og:image:width")?.content).toBe("1200");
  });

  it("still prefers the club's own banner, and then makes no size claim", async () => {
    const { buildClubSeoHead } = await import("@/lib/seo-public-meta");
    const head = buildClubSeoHead({
      slug: "x",
      name: "X",
      description: null,
      city: null,
      sport: "Futsal",
      logo: null,
      banner: "https://cdn.example.com/banner.jpg",
      memberCount: 1,
    });
    expect(head.meta.find((m) => m.property === "og:image")?.content).toBe(
      "https://cdn.example.com/banner.jpg",
    );
    expect(head.meta.find((m) => m.property === "og:image:width")).toBeUndefined();
    expect(head.meta.find((m) => m.property === "og:image:height")).toBeUndefined();
  });

  it("gives a tournament with no banner a real share image", async () => {
    const { buildTournamentSeoHead } = await import("@/lib/seo-public-meta");
    const head = buildTournamentSeoHead({
      id: "t1",
      name: "KL Cup",
      description: null,
      city: "Kuala Lumpur",
      startsAt: null,
      endsAt: null,
      banner: null,
      feeCents: 0,
      clubName: null,
    });
    expect(head.meta.find((m) => m.property === "og:image")?.content).toBe(
      "https://ilwirsports.app/og/cards/default.png",
    );
  });

  it("declares a per-sport card on the live sport hubs", () => {
    // These routes' heads can't run in unit tests (their loaders need service
    // keys), so assert at the source level that they stopped relying on the
    // root default. Both declared no og:image at all before this change.
    for (const rel of ["src/routes/sports.$sport.$city.tsx", "src/routes/sports.$sport.tsx"]) {
      const src = readFileSync(path.join(ROOT, rel), "utf8");
      expect(src, `${rel} does not build a share card`).toContain(
        "ogCardUrl(APP_ORIGIN, params.sport)",
      );
      expect(src, `${rel} does not declare og:image`).toContain('property: "og:image"');
    }
  });

  it("no longer lets a club page fall back to no image at all", () => {
    const src = readFileSync(path.join(ROOT, "src/routes/clubs.$clubId.tsx"), "utf8");
    // The old form emitted og:image only when a logo existed.
    expect(src).not.toContain('p?.logoUrl ? [{ property: "og:image"');
    expect(src).toContain("p?.bannerUrl || p?.logoUrl || ogCardUrl(");
  });

  it("selects the columns the club share image needs", () => {
    // Live-found projection gap: banner_url and the sport were never selected,
    // so the public club page could not use them however the head was written.
    const src = readFileSync(path.join(ROOT, "src/lib/clubs.functions.ts"), "utf8");
    const preview = src.slice(
      src.indexOf("getClubPublicPreview"),
      src.indexOf("const slugRe"),
    );
    expect(preview).toContain("banner_url");
    expect(preview).toContain("sport:sports(slug, name)");
  });
});
