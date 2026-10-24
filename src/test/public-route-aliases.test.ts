import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const aliases = [
  ["memberships.tsx", "/membership"],
  ["support.tsx", "/contact"],
] as const;

describe("public compatibility aliases", () => {
  it.each(aliases)("%s redirects to the canonical %s route", (file, target) => {
    const src = readFileSync(join(process.cwd(), "src/routes", file), "utf8");
    expect(src).toContain(`to: "${target}"`);
    expect(src).toContain("replace: true");
    expect(src).toContain("location.search");
    expect(src).toContain("location.hash");
  });

  // Phase C merge (2026-10-24): /faq stopped being an alias. It is the canonical public FAQ
  // (a redirect into auth-gated /settings cannot be crawled), so it must NOT redirect.
  it("faq.tsx is a canonical public page, not a redirect into settings", () => {
    const src = readFileSync(join(process.cwd(), "src/routes", "faq.tsx"), "utf8");
    expect(src).not.toContain('to: "/settings/support/faq"');
    expect(src).not.toMatch(/beforeLoad|redirect\(/);
    expect(src).toContain('rel: "canonical"');
  });
});
