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

    expect(resolver).toContain('.eq("visibility", "public")');
    expect(preview).toContain('.eq("visibility", "public")');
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
