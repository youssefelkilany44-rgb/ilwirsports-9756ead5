/**
 * Every notification deep link must name a route that exists.
 *
 * A notification url is a plain string on both sides of the wall — TypeScript
 * and plpgsql. Nothing type-checks it against the router, and a mocked unit
 * test never navigates, so a link to a route that has never existed ships
 * silently and only fails in a real person's hand.
 *
 * That is exactly what happened to the Flex ladder: nine sites pointed at
 * `/leagues/season/<id>`, a path with no route, so every flex notification
 * opened not-found. The organizer payout alert did the same with
 * `/profile/earnings`. This test is the sweep that would have caught both.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const read = (p: string) => readFileSync(resolve(root, p), "utf8");

/** `/leagues/$leagueId/console` → `/leagues/$p/console`. */
function normalise(path: string): string {
  return path
    .split("?")[0]!
    .split("#")[0]!
    .replace(/\$\{[^}]*\}/g, "$p") // TS template holes
    .replace(/\$[A-Za-z_][A-Za-z0-9_]*/g, "$p") // route params
    .replace(/\/+$/, "");
}

const ROUTES: ReadonlySet<string> = new Set(
  (read("src/routeTree.gen.ts").match(/^ {2}'\/[^']*'/gm) ?? [])
    .map((m) => m.trim().slice(1, -1))
    .map(normalise),
);

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== "test" && entry.name !== "node_modules") walk(p, out);
    } else if (/\.tsx?$/.test(entry.name)) {
      out.push(p);
    }
  }
  return out;
}

/** `url: "/x"` / `link: `/x`` — only values that open with a literal slash. */
const LINK_RE = /\b(?:url|link|deepLink):\s*[`"'](\/[^`"']*)[`"']/g;

describe("notification deep links resolve to real routes", () => {
  it("every url:/link: path literal in src names a route", () => {
    const dead: string[] = [];
    for (const file of walk(resolve(root, "src"))) {
      const src = readFileSync(file, "utf8");
      for (const m of src.matchAll(LINK_RE)) {
        const path = normalise(m[1]!);
        if (path === "" || ROUTES.has(path)) continue;
        dead.push(`${file.slice(root.length + 1)} → ${m[1]}`);
      }
    }
    expect(dead).toEqual([]);
  });

  // The SQL side is not swept here: migrations build links by concatenation
  // ('/flexmatch/' || v_league::text || '/' || r.match_id::text) and a regex
  // that guesses at segment counts is a flaky ratchet, which is worse than
  // none. The current definitions are pinned by name in flex-links.test.ts.

  it("the sweep can actually fail (guards against a regex that matches nothing)", () => {
    const src = 'const a = { url: "/leagues/$p/console" };\nconst b = { link: `/nope/${x}` };';
    const found = [...src.matchAll(LINK_RE)].map((m) => normalise(m[1]!));
    expect(found).toEqual(["/leagues/$p/console", "/nope/$p"]);
    expect(ROUTES.has(found[0]!)).toBe(true);
    expect(ROUTES.has(found[1]!)).toBe(false);
  });
});
