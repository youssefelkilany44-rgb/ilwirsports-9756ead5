/**
 * The public club page is the destination of 113 indexed URLs. Its two
 * "Apply to join" CTAs pointed at the same route with DIFFERENT params — the
 * vanity slug at the top, the UUID at the bottom — against a loader whose
 * validator was `z.string().uuid()`. The primary gold CTA was rejected before
 * it could load anything.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const PAGE = readFileSync(
  resolve(process.cwd(), "src/components/seo/PublicClubPage.tsx"),
  "utf8",
);
const FNS = readFileSync(resolve(process.cwd(), "src/lib/clubs.functions.ts"), "utf8");

describe("public club page CTAs", () => {
  it("sends every /clubs/$clubId link the same kind of param", () => {
    const params = [...PAGE.matchAll(/to="\/clubs\/\$clubId"[\s\S]{0,420}?params=\{\{\s*clubId:\s*club\.(\w+)/g)]
      .map((m) => m[1]);
    expect(params.length, "expected the page to link into the app").toBeGreaterThanOrEqual(2);
    expect(new Set(params).size, `mixed params: ${params.join(", ")}`).toBe(1);
  });

  it("uses the shareable slug, not the opaque id", () => {
    expect(PAGE).toMatch(/to="\/clubs\/\$clubId"[\s\S]{0,420}?clubId:\s*club\.slug/);
    expect(PAGE).not.toMatch(/to="\/clubs\/\$clubId"[\s\S]{0,420}?clubId:\s*club\.id\b/);
  });
});

describe("getClubPublicPreview", () => {
  const fn = FNS.slice(
    FNS.indexOf("export const getClubPublicPreview"),
    FNS.indexOf("export const", FNS.indexOf("export const getClubPublicPreview") + 10),
  );

  it("no longer rejects a vanity slug outright", () => {
    expect(fn).not.toContain("z.string().uuid()");
  });

  it("looks the club up by whichever key it was given", () => {
    expect(fn).toContain("UUID_RE_CLUB.test(data.id)");
    expect(fn).toContain('.eq("slug", data.id)');
    expect(fn).toContain('.eq("id", data.id)');
  });

  it("still bounds the input — an unbounded string is a scan waiting to happen", () => {
    expect(fn).toMatch(/z\.string\(\)\.min\(1\)\.max\(\d+\)/);
  });
});
