import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { squareCropBox, thumbSide } from "@/lib/image-crop";

describe("squareCropBox", () => {
  it("returns the whole image when already square", () => {
    expect(squareCropBox(800, 800)).toEqual({ x1: 0, y1: 0, x2: 800, y2: 800 });
  });

  it("centres the crop horizontally on a landscape image", () => {
    // 1000x600 -> 600px square, 200px trimmed from each side
    expect(squareCropBox(1000, 600)).toEqual({ x1: 200, y1: 0, x2: 800, y2: 600 });
  });

  it("centres the crop vertically on a portrait image", () => {
    expect(squareCropBox(600, 1000)).toEqual({ x1: 0, y1: 200, x2: 600, y2: 800 });
  });

  it("always produces a genuinely square box, including odd dimensions", () => {
    for (const [w, h] of [
      [1001, 600],
      [601, 1000],
      [999, 999],
      [1, 5000],
    ]) {
      const b = squareCropBox(w, h);
      expect(b.x2 - b.x1).toBe(b.y2 - b.y1);
      expect(b.x2).toBeLessThanOrEqual(w);
      expect(b.y2).toBeLessThanOrEqual(h);
      expect(b.x1).toBeGreaterThanOrEqual(0);
      expect(b.y1).toBeGreaterThanOrEqual(0);
    }
  });
});

describe("thumbSide", () => {
  it("scales a large source down to the 512 target", () => {
    expect(thumbSide(2000, 512)).toBe(512);
  });

  it("never upscales a small source", () => {
    expect(thumbSide(200, 512)).toBe(200);
  });

  it("never returns a zero/negative edge", () => {
    expect(thumbSide(0, 512)).toBe(1);
  });
});

describe("brand-image pipeline — 1:1 WebP thumbnail", () => {
  const src = readFileSync("src/lib/brand-image.server.ts", "utf8");

  it("emits WebP (not JPEG) for the thumbnail", () => {
    expect(src).toContain("get_bytes_webp()");
    expect(src).toContain('contentType: "image/webp"');
    expect(src).toContain(".webp`");
  });

  it("targets 512 and crops the square from the UNBRANDED source", () => {
    expect(src).toContain("const THUMB_TARGET = 512");
    // buildSquareThumb must receive srcBytes, not the padded/framed hero
    expect(src).toMatch(/buildSquareThumb\(srcBytes\)/);
  });

  it("returns thumbUrl/thumbPath and degrades to null instead of throwing", () => {
    expect(src).toContain("thumbUrl: thumb?.publicUrl ?? null");
    expect(src).toContain("thumbPath: thumb?.path ?? null");
    const fn = src.slice(src.indexOf("async function buildSquareThumb"));
    expect(fn).toContain("return null");
  });

  it("frees every photon image it allocates", () => {
    const fn = src.slice(
      src.indexOf("async function buildSquareThumb"),
      src.indexOf("export async function brandImageAssetForStore"),
    );
    for (const handle of ["safeFree(img)", "safeFree(square)", "safeFree(scaled)"]) {
      expect(fn).toContain(handle);
    }
  });
});

describe("importer persists thumb_url", () => {
  const src = readFileSync("src/lib/mcp/tools/import-product-url-as-draft.ts", "utf8");

  it("stores the first image's thumb on the product", () => {
    expect(src).toContain("thumb_url: firstThumbUrl");
    expect(src).toContain("position === 0 && stored.thumbUrl");
  });

  it("tracks the thumb path so a rollback removes it", () => {
    expect(src).toContain("if (stored.thumbPath) storedPaths.push(stored.thumbPath)");
  });
});

describe("migration 20260823170000 — products.thumb_url", () => {
  const sql = readFileSync("supabase/migrations/20260823170000_products_thumb_url.sql", "utf8");

  it("adds the column idempotently and nullable (no backfill break)", () => {
    expect(sql).toContain("ADD COLUMN IF NOT EXISTS thumb_url text");
    expect(sql).not.toMatch(/thumb_url text\s+NOT NULL/i);
  });
});
