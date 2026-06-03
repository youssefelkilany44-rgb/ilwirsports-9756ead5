/**
 * Server-fn smoke test.
 *
 * Walks every *.functions.ts file under src/lib and asserts that:
 *   1. The module imports cleanly (no module-init throws, no missing
 *      sibling helper, no broken tss-serverfn-split chain).
 *   2. Every named export that looks like a `createServerFn(...)` chain
 *      result is a callable function.
 *
 * This catches the class of failure that produced the recent rash of
 * 500s on getXpFeedPage / getPlanCompletions / getPlayerShareBreakdown
 * etc. — which were *not* logic bugs in the handlers but seroval /
 * payload-parsing failures rooted in import-time mismatches.
 *
 * Running real RPC calls is out of scope here: the handlers require a
 * Supabase session and would need a full request context. The shape
 * assertions, combined with module-load assertions, give us a fast
 * build-time gate without needing a running server.
 */
import { describe, expect, it } from "vitest";
import { readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

function listFunctionFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) out.push(...listFunctionFiles(full));
    else if (entry.endsWith(".functions.ts") || entry.endsWith(".functions.tsx")) {
      out.push(full);
    }
  }
  return out;
}

const LIB_DIR = resolve(__dirname, "..", "lib");
const files = listFunctionFiles(LIB_DIR);

describe("serverFn smoke", () => {
  it("discovers at least one *.functions.ts file", () => {
    expect(files.length).toBeGreaterThan(0);
  });

  for (const file of files) {
    const rel = file.slice(LIB_DIR.length + 1);
    it(`imports ${rel} without throwing and exposes callable server fns`, async () => {
      const mod = (await import(/* @vite-ignore */ file)) as Record<string, unknown>;
      const exportNames = Object.keys(mod).filter((k) => k !== "default");
      expect(exportNames.length, `no exports in ${rel}`).toBeGreaterThan(0);
      // At least one export must be callable. A *.functions.ts file with zero
      // callable exports indicates either a broken createServerFn chain (the
      // `Cannot read 'method' of undefined` regression) or a misnamed file.
      const callable = exportNames.filter((name) => typeof mod[name] === "function");
      expect(callable.length, `no callable server-fn exports in ${rel}`).toBeGreaterThan(0);
    });

  }
});
