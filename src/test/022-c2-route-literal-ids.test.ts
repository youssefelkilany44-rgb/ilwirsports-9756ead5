/**
 * 022 / C2-01 — build safety guard for TanStack route ids.
 *
 * On 2026-10-24 the Lovable build broke after route files used a variable or an
 * `as any` route id. Every file under src/routes must pass a plain string literal,
 * starting with "/", as the first argument of createFileRoute, so the generated
 * route tree and the Lovable build read the same id that the file declares.
 *
 * Scope: this proves the source text follows the rule. It does not prove a Lovable
 * build or a deployed route (evidence class LOCAL_TESTED, not DEPLOYED_BROWSER_PROVEN).
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROUTES_DIR = "src/routes";
const CALL = "createFileRoute(";
// A plain string literal (no interpolation, no cast) followed by `,` or `)`.
const PLAIN_LITERAL_ARG = /\s*(?:"([^"\\\n]*)"|'([^'\\\n]*)'|`([^`\\$\n]*)`)\s*[,)]/y;
const CAST = /\bas\s+(?:any|unknown)\b|<any>/;

function walk(dir: string, acc: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name).split("\\").join("/");
    if (entry.isDirectory()) walk(p, acc);
    else if (/\.tsx?$/.test(entry.name)) acc.push(p);
  }
  return acc;
}

/** Problems with the createFileRoute calls in one file's source text. Empty = compliant. */
function routeIdProblems(source: string): string[] {
  const problems: string[] = [];
  let from = 0;
  for (;;) {
    const at = source.indexOf(CALL, from);
    if (at === -1) break;
    from = at + CALL.length;
    const line = source.slice(0, at).split("\n").length;
    PLAIN_LITERAL_ARG.lastIndex = at + CALL.length;
    const match = PLAIN_LITERAL_ARG.exec(source);
    if (!match) {
      const close = source.indexOf(")", at + CALL.length);
      const arg = source.slice(at + CALL.length, close === -1 ? at + CALL.length + 80 : close + 1);
      const cast = CAST.test(arg) ? " (type cast found)" : "";
      problems.push(`line ${line}: createFileRoute() first argument must be a plain string literal${cast}`);
      continue;
    }
    const id = match[1] ?? match[2] ?? match[3] ?? "";
    if (!id.startsWith("/")) problems.push(`line ${line}: route id "${id}" must start with "/"`);
  }
  return problems;
}

describe("route id rule: checker negative controls", () => {
  it("accepts plain double-quoted, single-quoted and multi-line literal ids", () => {
    expect(routeIdProblems('export const Route = createFileRoute("/a")({});')).toEqual([]);
    expect(routeIdProblems("export const Route = createFileRoute('/a/$id')({});")).toEqual([]);
    expect(routeIdProblems('createFileRoute(\n  "/a/b",\n)({});')).toEqual([]);
  });

  it("rejects a variable route id", () => {
    expect(routeIdProblems("const id = '/x'; createFileRoute(id)({});")).toHaveLength(1);
  });

  it("rejects an `as any` route id and names the cast", () => {
    const problems = routeIdProblems('createFileRoute("/x" as any)({});');
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/type cast/);
  });

  it("rejects an interpolated template id and a relative id", () => {
    expect(routeIdProblems("createFileRoute(`/x/${y}`)({});")).toHaveLength(1);
    expect(routeIdProblems('createFileRoute("x")({});')).toHaveLength(1);
  });
});

describe("every route file under src/routes", () => {
  const files = walk(ROUTES_DIR);
  const withCalls = files.filter((f) => readFileSync(f, "utf8").includes(CALL));

  it("the scan reaches the real route tree (not an empty or mis-pathed walk)", () => {
    expect(withCalls.length).toBeGreaterThan(300);
  });

  it("passes a plain absolute string literal as the first createFileRoute argument, with no `as any` route id", () => {
    const failures: string[] = [];
    for (const f of withCalls) {
      for (const problem of routeIdProblems(readFileSync(f, "utf8"))) {
        failures.push(`${f}: ${problem}`);
      }
    }
    expect(failures).toEqual([]);
  });
});
