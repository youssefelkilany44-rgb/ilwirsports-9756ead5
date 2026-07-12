/**
 * Static SEO regression: every route file that renders <InternalLinkGraph />
 * MUST also pass `hubs={buildGraphHubs(...)}` (per project convention) and
 * at least one of clubs/athletes/sessions/tournaments. Fails CI if a route
 * mounts an empty graph that ships zero internal-link surface area.
 */
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) out.push(...walk(p));
    else if (/\.(ts|tsx)$/.test(name)) out.push(p);
  }
  return out;
}

const ROUTE_FILES = walk("src/routes");

function extractGraphProps(src: string): string[] {
  const out: string[] = [];
  const re = /<InternalLinkGraph\b/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    // Walk forward counting JSX braces to find the matching `/>` or `</InternalLinkGraph>`
    let i = m.index;
    let depth = 0;
    while (i < src.length) {
      const ch = src[i];
      if (ch === "{") depth++;
      else if (ch === "}") depth--;
      else if (
        depth === 0 &&
        (src.startsWith("/>", i) || src.startsWith("</InternalLinkGraph>", i))
      ) {
        out.push(src.slice(m.index, i));
        break;
      }
      i++;
    }
  }
  return out;
}

describe("InternalLinkGraph wiring validator", () => {
  const usages: { file: string; jsx: string }[] = [];
  for (const file of ROUTE_FILES) {
    const src = readFileSync(file, "utf8");
    for (const jsx of extractGraphProps(src)) usages.push({ file, jsx });
  }

  it("at least one route mounts <InternalLinkGraph />", () => {
    expect(usages.length).toBeGreaterThan(0);
  });

  it.each(usages.map((u) => [u.file.split("/src/")[1], u.jsx] as const))(
    "%s passes hubs={buildGraphHubs(...)} + at least one of clubs/athletes/sessions/tournaments",
    (_label, jsx) => {
      expect(jsx, "must call buildGraphHubs for hubs").toMatch(/hubs=\{buildGraphHubs\(/);
      const hasOne =
        /\bclubs=\{/.test(jsx) ||
        /\bathletes=\{/.test(jsx) ||
        /\bsessions=\{/.test(jsx) ||
        /\btournaments=\{/.test(jsx);
      expect(hasOne, "must pass at least one of clubs/athletes/sessions/tournaments").toBe(true);
    },
  );
});
