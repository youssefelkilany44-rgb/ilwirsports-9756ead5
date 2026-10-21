/**
 * 022 / lane SE / T021 — internal scaffold copy must not reach a player (PD D5-F2).
 *
 * /sessions/<id>/info and /recap shipped literal build notes to users:
 * "SOURCE PENDING", "FRESHNESS — Unknown", "DO NEXT — Audit this surface".
 * A player reading "DO NEXT" is looking at our to-do list, not their session.
 */
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const LITERALS = ["SOURCE PENDING", "FRESHNESS — Unknown", "FRESHNESS - Unknown", "DO NEXT — Audit this surface", "DO NEXT - Audit this surface"];

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      if (["test", "node_modules"].includes(entry)) continue;
      walk(full, out);
    } else if (/\.(ts|tsx)$/.test(entry)) out.push(full);
  }
  return out;
}

const files = walk("src");

describe("no scaffold copy in shipped source", () => {
  it("scans a plausible number of files (negative control)", () => {
    expect(files.length).toBeGreaterThan(200);
  });

  it.each(LITERALS)("no file contains %s", (literal) => {
    const offenders = files.filter((f) => readFileSync(f, "utf8").includes(literal));
    expect(offenders, `scaffold copy reached a player surface:/n${offenders.join("/n")}`).toEqual([]);
  });
});
