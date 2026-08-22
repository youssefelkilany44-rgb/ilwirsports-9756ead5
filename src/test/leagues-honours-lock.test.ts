import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

/**
 * ILWIR Honours brand lock (Compete/Leagues).
 *
 * Two hard invariants for every user-facing Leagues surface:
 *   1. The competition is ALWAYS "ILWIR Honours" — the legacy "Kotam" name
 *      must never resurface in client code.
 *   2. No hardcoded "E2E" test labels leak into a shipped screen.
 *
 * Static source guard (readFileSync, no render) so it stays fast and catches
 * drift the moment a new leagues file reintroduces either string. Scoped to the
 * client surfaces below — server/admin-registry guard strings that name "Kotam"
 * only to forbid it are intentionally out of scope.
 */
const LEAGUE_ROOTS = ["src/components/leagues"];
const LEAGUE_ROUTES = [
  "src/routes/leagues.$leagueId.tsx",
  "src/routes/leagues.index.tsx",
  "src/routes/leagues.new.tsx",
  "src/routes/leagues.$leagueId.console.tsx",
  "src/routes/flexmatch.$leagueId.$matchId.tsx",
];

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      out.push(...walk(full));
    } else if (/\.(tsx?|jsx?)$/.test(entry) && !entry.includes(".test.")) {
      out.push(full);
    }
  }
  return out;
}

const files = [...LEAGUE_ROOTS.flatMap(walk), ...LEAGUE_ROUTES];

describe("leagues — ILWIR Honours brand lock", () => {
  it("enumerates the leagues client surfaces", () => {
    // Guard against an accidental empty file list silently passing everything.
    expect(files.length).toBeGreaterThan(8);
  });

  it.each(files.map((f) => [f]))("%s never names legacy 'Kotam'", (file) => {
    const src = readFileSync(file, "utf8");
    expect(src).not.toMatch(/\bKotam\b/i);
  });

  it.each(files.map((f) => [f]))("%s ships no hardcoded 'E2E' label", (file) => {
    const src = readFileSync(file, "utf8");
    // A quoted "E2E"/'E2E' string is a label/mock leaking into the UI.
    expect(src).not.toMatch(/["'`][^"'`]*\bE2E\b/i);
  });
});
