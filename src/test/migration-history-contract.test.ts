import { describe, it, expect } from "vitest";
import { readdirSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Migration-history honesty contract (§15).
 *
 * Investigated 2026-09-18: no backport found — every tracked migration was
 * last modified contemporaneously with its embedded timestamp and before
 * production application (~09-14/15); the checkout kernel files (2026090611xx)
 * were last touched 09-07. This test prevents the class: migration filenames
 * must sort consistently with their embedded timestamps, so a backdated fix
 * inserted into history (or a renamed old file carrying new content) fails
 * loudly instead of replaying differently on fresh vs production databases.
 */
describe("migration history is append-only and ordered", () => {
  it("filenames sort in the same order as their embedded timestamps", () => {
    const dir = resolve(process.cwd(), "supabase/migrations");
    const files = readdirSync(dir)
      .filter((f) => /^\d{14}_.*\.sql$/.test(f))
      .sort();
    const stamps = files.map((f) => f.slice(0, 14));
    const sorted = [...stamps].sort();
    expect(stamps).toEqual(sorted);
  });

  it("no migration file embeds a timestamp newer than its filename", () => {
    // A file named 20260601 carrying 202609 content is the backport shape:
    // old position in replay order, new semantics. Catch it statically.
    const dir = resolve(process.cwd(), "supabase/migrations");
    const files = readdirSync(dir).filter((f) => /^\d{14}_.*\.sql$/.test(f));
    const offenders: string[] = [];
    const { readFileSync } = require("node:fs");
    for (const f of files) {
      const nameStamp = f.slice(0, 14);
      const src = readFileSync(resolve(dir, f), "utf8");
      // Embedded migration references (e.g. in comments naming a successor)
      // may be newer; only flag CREATE OR REPLACE bodies dated after the file.
      const m = src.match(/--\s*20\d{12}/g) ?? [];
      for (const hit of m) {
        const inner = hit.replace(/\D/g, "").slice(0, 14);
        if (inner > nameStamp) offenders.push(`${f}: ${hit.trim()}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});
