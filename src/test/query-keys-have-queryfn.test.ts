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
const CACHE_ONLY = new Set([
  "cancelQueries",
  "getQueryData",
  "setQueryData",
  "invalidateQueries",
  "removeQueries",
  "refetchQueries",
  "getQueryState",
  "getQueriesData",
  "setQueriesData",
  "resetQueries",
  "isFetching",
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

function findQueryKeyRegistrations(): Hit[] {
  const hits: Hit[] = [];
  const re = /(\w+)\s*\(\s*\{([\s\S]*?)\}\s*\)/g; // greedy enough for our object literals
  for (const file of walk(ROOT)) {
    const src = readFileSync(file, "utf8");
    if (!src.includes("queryKey")) continue;
    let m: RegExpExecArray | null;
    while ((m = re.exec(src))) {
      const fn = m[1];
      const body = m[2];
      if (!body.includes("queryKey")) continue;
      // Skip cache-only helpers and type definitions.
      if (CACHE_ONLY.has(fn)) continue;
      // Skip queryOptions builders that intentionally wrap.
      // We also skip useMutation / mutationFn — they don't use queryKey.
      const hasQueryFn = /\bqueryFn\s*:/.test(body) || /\binitialData\s*:/.test(body);
      if (hasQueryFn) continue;
      // Compute line number of match start
      const before = src.slice(0, m.index);
      const line = before.split("\n").length;
      hits.push({
        file: file.replace(process.cwd() + "/", ""),
        line,
        snippet: `${fn}({ ${body.trim().slice(0, 120)}... })`,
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
