/**
 * Structural regression for PlayerChip's three render slots
 * (avatar / name / full) and stacked vs row layout. Source-grep style
 * matches the existing chatbubble / home-top-movers exception tests so
 * the suite stays cheap and dependency-free.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const src = readFileSync(
  resolve(__dirname, "../components/identity/PlayerChip.tsx"),
  "utf8",
);

describe("PlayerChip slot + layout contract", () => {
  it("exposes the avatar / name / full slot union", () => {
    expect(src).toMatch(/slot\?:\s*"full"\s*\|\s*"avatar"\s*\|\s*"name"/);
  });

  it("exposes the row / stacked layout union", () => {
    expect(src).toMatch(/layout\?:\s*"row"\s*\|\s*"stacked"/);
  });

  it("renders avatar-only via AvatarTier when slot=avatar (no name line)", () => {
    expect(src).toMatch(/slot === "avatar"[\s\S]{0,200}\{avatarEl\}/);
  });

  it("renders name-only via TierName when slot=name (no avatar)", () => {
    expect(src).toMatch(/slot === "name"[\s\S]{0,200}\{nameEl\}/);
  });

  it("stacked layout centers content for vertical cards", () => {
    expect(src).toMatch(/layout === "stacked"[\s\S]{0,400}items-center[\s\S]{0,80}text-center/);
  });

  it("row layout (default) is horizontal flex with truncating name column", () => {
    expect(src).toMatch(/flex min-w-0 items-center gap-3/);
    expect(src).toMatch(/min-w-0 flex-1/);
  });

  it("size map covers xs → hero (mobile-safe avatar sizing)", () => {
    expect(src).toMatch(/xs:\s*24/);
    expect(src).toMatch(/sm:\s*32/);
    expect(src).toMatch(/md:\s*40/);
    expect(src).toMatch(/lg:\s*56/);
    expect(src).toMatch(/hero:\s*88/);
  });

  it("documents every bespoke exception (10 numbered entries)", () => {
    for (let n = 1; n <= 10; n++) {
      expect(src).toMatch(new RegExp(`^\\s\\*\\s+${n}\\.\\s`, "m"));
    }
  });

  it("href branch wraps body in a router Link", () => {
    expect(src).toMatch(/if \(href\)[\s\S]{0,200}<Link/);
  });
});
