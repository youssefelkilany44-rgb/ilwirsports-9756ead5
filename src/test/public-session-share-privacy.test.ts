import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

function source(path: string) {
  return readFileSync(resolve(process.cwd(), path), "utf8");
}

describe("public session share privacy", () => {
  it("resolves public slugs only", () => {
    const functions = source("src/lib/slug.functions.ts");
    const resolver = functions.split("export const resolveSessionSlug")[1].split("/**")[0];
    const preview = functions
      .split("export const previewSessionBySlug")[1]
      .split("export const claimSessionSlug")[0];

    // Spec 017: both resolvers go through findPublicSessionBySlug, which
    // enforces visibility=public on the direct slug lookup AND on the alias
    // (old-link) lookup.
    expect(resolver).toContain("findPublicSessionBySlug(");
    expect(preview).toContain("findPublicSessionBySlug(");
    const helper = functions.split("async function findPublicSessionBySlug")[1].split("export const resolveSessionSlug")[0];
    expect(helper.match(/\.eq\("visibility", "public"\)/g)?.length).toBe(2);
    expect(functions).toContain("private, club, and unlisted sessions are shared through invite");
  });

  it("does not disclose non-public sessions through public OG endpoints", () => {
    for (const path of [
      "src/routes/api.public.og.join.$slug.ts",
      "src/routes/api.public.og.session-slug.$slug.ts",
      "src/routes/api.public.og.session.$sessionId.ts",
    ]) {
      expect(source(path)).toContain('.eq("visibility", "public")');
    }
  });
});
