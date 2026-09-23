import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * RT-08 — axe aria-required-parent, statically pinned.
 *
 * axe flagged role="tab" nodes without a tablist parent (critical) on the
 * audit candidate. The login sign-in/sign-up switcher was the live instance:
 * two role="tab" buttons inside a plain div. Every role="tab" in this repo
 * is co-located with its role="tablist" in the same file, so a file that
 * renders tabs but no tablist is a certain violation.
 */
const SRC = join(process.cwd(), "src");

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      if (entry === "node_modules" || entry === "test") continue;
      out.push(...walk(full));
    } else if (entry.endsWith(".tsx")) {
      out.push(full);
    }
  }
  return out;
}

describe("RT-08 · every role=tab file provides a role=tablist", () => {
  it("no tsx renders tabs without a tablist in the same file", () => {
    const offenders: string[] = [];
    for (const file of walk(SRC)) {
      const src = readFileSync(file, "utf8");
      if (src.includes('role="tab"') && !src.includes('role="tablist"')) {
        offenders.push(relative(SRC, file).replace(/\\/g, "/"));
      }
    }
    expect(offenders, `tab(s) without tablist:\n${offenders.join("\n")}`).toEqual([]);
  });

  it("login switcher keeps its tablist parent (regression canary)", () => {
    const src = readFileSync(join(SRC, "routes/login.tsx"), "utf8");
    expect(src).toMatch(/role="tablist"[\s\S]{0,400}?role="tab"/);
  });
});
