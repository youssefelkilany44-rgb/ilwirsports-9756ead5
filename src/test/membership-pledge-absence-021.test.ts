// 021 T049 / FR-031 — pledge absence. The Barakah charitable pledge and charity copy appear in neither the perk
// metadata nor the rendered membership copy. Comments are stripped first: the pages keep a comment that records the
// removal, and that comment is not copy a member can read.
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const FILES = [
  "src/lib/membership-perks.ts",
  "src/routes/membership.tsx",
  "src/routes/membership.overview.tsx",
  "src/routes/membership.success.tsx",
  "src/routes/membership.playbook.tsx",
  "src/components/membership/MembershipEntry.tsx",
];

function withoutComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");
}

describe("021 T049 pledge absence from membership metadata and copy", () => {
  it.each(FILES)("%s has no Barakah or charity copy outside comments", (file) => {
    const code = withoutComments(fs.readFileSync(path.resolve(file), "utf8"));
    expect(code).not.toMatch(/barakah|charit/i);
  });

  it("the comment stripper keeps real code, so the absence check cannot pass vacuously", () => {
    const sample = withoutComments("const a = 1; /* Barakah */\n// charity\nconst b = 'Coming soon';");
    expect(sample).toContain("const a = 1;");
    expect(sample).toContain("Coming soon");
    expect(sample).not.toMatch(/barakah|charit/i);
  });
});
