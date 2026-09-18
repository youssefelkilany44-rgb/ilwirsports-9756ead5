import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { resolve, join } from "node:path";

/**
 * Catalog-SQL supersession guard (§14).
 *
 * ops/owner-gated/2026-09-16-catalog-launch-correction.sql encodes the WRONG
 * business decision (publish the House Jersey placeholder, archive the
 * Obsidian Energy flagship). It must never be selected as the current owner
 * action. These tests fail if the supersession banner is removed or if any
 * coordination doc names the old file as the action without the new one.
 */
const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const OLD = "ops/owner-gated/2026-09-16-catalog-launch-correction.sql";
const CURRENT = "ops/owner-gated/2026-09-17-catalog-restore-obsidian-flagship.sql";

describe("catalog SQL supersession", () => {
  it("the wrong-decision file carries an unmissable supersession banner", () => {
    const src = read(OLD);
    const head = src.slice(0, 1500);
    expect(head).toMatch(/SUPERSEDED — DO NOT APPLY/);
    expect(head).toContain(CURRENT);
  });

  it("the current file is NOT marked superseded", () => {
    const src = read(CURRENT);
    expect(src.slice(0, 1500)).not.toMatch(/SUPERSEDED/);
  });

  it("no coordination doc names the old file as the action without the new one", () => {
    const offenders: string[] = [];
    const scan = (dir: string) => {
      for (const name of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, name.name);
        if (name.isDirectory()) {
          scan(p);
          continue;
        }
        if (!/\.(md|mdx|txt)$/.test(name.name)) continue;
        const src = readFileSync(p, "utf8");
        if (
          src.includes("2026-09-16-catalog-launch-correction") &&
          !src.includes("2026-09-17-catalog-restore-obsidian-flagship")
        ) {
          offenders.push(p);
        }
      }
    };
    scan(resolve(process.cwd(), "docs"));
    scan(resolve(process.cwd(), "ops"));
    scan(resolve(process.cwd(), "specs"));
    expect(offenders).toEqual([]);
  });
});
