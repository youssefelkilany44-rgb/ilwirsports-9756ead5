/**
 * Every route file under src/routes must actually be mounted.
 *
 * season-close-scheduler.ts exported its handler and never called
 * createFileRoute. It type-checked, carried unit tests over the handler, and
 * passed every gate — while the deployed URL answered 404 to GET and POST
 * alike. A scheduled job posting into that 404 would look identical to a
 * rejected bearer, so nothing would ever have surfaced.
 *
 * src/test/api-hook-routes-registered.test.ts guards the cron hooks directory.
 * This is the whole-app version: it walks all 380+ route files and checks each
 * against the generated router, which is the artefact the server actually
 * serves from. Source that "looks like a route" is not evidence.
 *
 * Scope note: this proves a path is registered, not that the deployed build
 * serves it. Deploy-side proof is S-X01 in spec 006.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROUTES_DIR = "src/routes";
const tree = readFileSync("src/routeTree.gen.ts", "utf8");

function walk(dir: string, acc: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name).split("\\").join("/");
    if (entry.isDirectory()) walk(p, acc);
    else if (/\.tsx?$/.test(entry.name)) acc.push(p);
  }
  return acc;
}

const files = walk(ROUTES_DIR).filter((f) => {
  const base = f.slice(f.lastIndexOf("/") + 1);
  // __root and leading-dash/dot files are layout or excluded-by-convention.
  return !base.startsWith("__root") && !base.startsWith("-") && !base.startsWith(".");
});

/** Matches a createFileRoute CALL, not the import specifier that names it. */
const CALL = /createFileRoute\s*\(\s*["'`]([^"'`]+)["'`]\s*\)/;

describe("route mounting", () => {
  it("control: the generated tree contains a route known to be reachable", () => {
    // publish-scheduled answers 401 in production, so it is genuinely mounted.
    // Without this, a failure to read the tree would make every case below pass
    // vacuously — the exact way the original bug stayed invisible.
    expect(tree).toContain("/api/public/hooks/publish-scheduled");
    expect(files.length).toBeGreaterThan(300);
  });

  it("no route file exports a handler without mounting it", () => {
    const orphans: string[] = [];
    for (const f of files) {
      const src = readFileSync(f, "utf8");
      if (CALL.test(src)) continue;
      const exportsHandler =
        /export\s+(async\s+)?function\s+handle/.test(src) ||
        /export\s+const\s+\w+\s*=\s*createServerFn/.test(src);
      if (exportsHandler) orphans.push(f);
    }
    expect(orphans, `these export a handler but mount no route:\n${orphans.join("\n")}`).toEqual(
      [],
    );
  });

  it("every declared route path exists in the generated router", () => {
    const missing: string[] = [];
    for (const f of files) {
      const m = readFileSync(f, "utf8").match(CALL);
      if (!m) continue;
      const path = m[1];
      if (!tree.includes(`'${path}'`) && !tree.includes(`"${path}"`)) missing.push(`${f} -> ${path}`);
    }
    expect(missing, `declared but absent from routeTree.gen.ts:\n${missing.join("\n")}`).toEqual([]);
  });
});
