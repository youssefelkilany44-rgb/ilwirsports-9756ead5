// 021 PIP 09-03 / FR-031 — the static success and playbook copy does not advertise an unbuilt perk as live. These two
// pages render their unlocked and overview lists straight from the literal arrays in their source, so the literals are
// the rendered copy. Comments are stripped first, so a note that records a removal is not copy.
// Scope: the perks the perk map marks unbuilt (Featured, spotlight, missions, top of the Sessions list, top of Home,
// priority support, VIP / concierge, featured communities). Claims that cannot be tied to a perk key (for example
// "Advanced AI insights" or "25% off platform fees") are not asserted here and are recorded as unverified in tasks.md.
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const FILES = ["src/routes/membership.success.tsx", "src/routes/membership.playbook.tsx"];

const UNBUILT_CLAIMS = [
  /Featured badge/i,
  /featured by default/i,
  /7-day spotlight/i,
  /Unlimited hosting \+ Featured/i,
  /missions|streak freeze/i,
  /top of the list|top-of-list|ride the top/i,
  /sit on top of Home|top of Home|very top of the Home/i,
  /priority support|priority match slot|priority slot/i,
  /Concierge VIP|VIP support/i,
];

function withoutComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
}

describe("021 PIP 09-03 static success and playbook copy does not advertise unbuilt perks", () => {
  it.each(FILES)("%s advertises no unbuilt perk", (file) => {
    const code = withoutComments(fs.readFileSync(path.resolve(file), "utf8"));
    for (const claim of UNBUILT_CLAIMS) {
      expect(code, `${file} must not match ${claim}`).not.toMatch(claim);
    }
  });

  it("the comment stripper keeps the literals, so the check cannot pass vacuously", () => {
    const sample = withoutComments("// Featured badge\nconst x = 'Members-only missions'; /* VIP support */");
    expect(sample).toContain("Members-only missions");
    expect(sample).not.toMatch(/VIP support/);
  });
});
