import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const aliases = [
  ["memberships.tsx", "/membership"],
  ["support.tsx", "/contact"],
  ["faq.tsx", "/settings/support/faq"],
] as const;

describe("public compatibility aliases", () => {
  it.each(aliases)("%s redirects to the canonical %s route", (file, target) => {
    const src = readFileSync(join(process.cwd(), "src/routes", file), "utf8");
    expect(src).toContain(`to: "${target}"`);
    expect(src).toContain("replace: true");
    expect(src).toContain("location.search");
    expect(src).toContain("location.hash");
  });
});
