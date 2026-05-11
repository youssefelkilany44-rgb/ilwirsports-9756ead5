import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

/**
 * Regression test: every `useQuery({ queryKey: ... })` and
 * `qc.prefetchQuery({ queryKey: ... })` registration in the source tree
 * MUST also declare a `queryFn`. Missing queryFn causes the runtime
 * "Missing queryFn" crash that previously broke the Sessions tab.
 *
 * Cache-only helpers (cancelQueries / getQueryData / setQueryData /
 * invalidateQueries / removeQueries / refetchQueries) only need a queryKey
 * — they're allowlisted below.
 */

const ROOT = join(process.cwd(), "src");

// Functions that REQUIRE a queryFn alongside a queryKey.
const REQUIRES_QUERYFN = new Set([
  "useQuery",
  "useSuspenseQuery",
  "useInfiniteQuery",
  "useSuspenseInfiniteQuery",
  "prefetchQuery",
  "prefetchInfiniteQuery",
  "ensureQueryData",
  "ensureInfiniteQueryData",
  "fetchQuery",
  "fetchInfiniteQuery",
  "queryOptions",
  "infiniteQueryOptions",
]);

function* walk(dir: string): Generator<string> {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const s = statSync(full);
    if (s.isDirectory()) {
      if (entry === "node_modules" || entry === "test") continue;
      yield* walk(full);
    } else if (/\.(ts|tsx)$/.test(entry) && !entry.endsWith(".gen.ts")) {
      yield full;
    }
  }
}

type Hit = { file: string; line: number; snippet: string };

/** Extract the balanced object literal starting at `start` (which points at `{`). */
function readObjectLiteral(src: string, start: number): string | null {
  if (src[start] !== "{") return null;
  let depth = 0;
  for (let i = start; i < src.length; i++) {
    const ch = src[i];
    if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) return src.slice(start, i + 1);
    }
  }
  return null;
}

function findOffenders(): Hit[] {
  const hits: Hit[] = [];
  // Match: <fnName>( {  ... }
  const callRe = /\b([A-Za-z_$][\w$]*)\s*\(\s*(\{)/g;
  for (const file of walk(ROOT)) {
    const src = readFileSync(file, "utf8");
    let m: RegExpExecArray | null;
    while ((m = callRe.exec(src))) {
      const fn = m[1];
      if (!REQUIRES_QUERYFN.has(fn)) continue;
      const objStart = m.index + m[0].length - 1;
      const obj = readObjectLiteral(src, objStart);
      if (!obj) continue;
      if (!/\bqueryKey\s*:/.test(obj)) continue; // not the shape we audit
      const hasQueryFn = /\bqueryFn\s*:/.test(obj) || /\binitialData\s*:/.test(obj);
      if (hasQueryFn) continue;
      const line = src.slice(0, m.index).split("\n").length;
      hits.push({
        file: file.replace(process.cwd() + "/", ""),
        line,
        snippet: `${fn}({ ${obj.slice(1, 121).trim()}... })`,
      });
    }
  }
  return hits;
}

describe("query-key registrations", () => {
  it("every queryKey registration declares a queryFn", () => {
    const offenders = findQueryKeyRegistrations();
    if (offenders.length > 0) {
      const msg = offenders
        .map((h) => `  - ${h.file}:${h.line} → ${h.snippet}`)
        .join("\n");
      throw new Error(
        `Found ${offenders.length} queryKey registration(s) missing a queryFn:\n${msg}\n\n` +
          `Add a queryFn or use a cache-only helper (cancelQueries/getQueryData/...) instead.`,
      );
    }
    expect(offenders).toEqual([]);
  });
});
