import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(dir, e.name)) : /\.tsx$/.test(e.name) ? [join(dir, e.name)] : [],
  );
}

describe("srcDoc iframes", () => {
  it("every <iframe srcDoc=...> in the app has a sandbox attribute", () => {
    const bad: string[] = [];
    for (const f of walk(join(__dirname, ".."))) {
      if (f.includes("/test/")) continue;
      const src = readFileSync(f, "utf8");
      for (const m of src.matchAll(/<iframe\b[\s\S]*?\/>/g)) {
        if (/srcDoc=/.test(m[0]) && !/sandbox=/.test(m[0])) bad.push(f);
      }
    }
    expect(bad).toEqual([]);
  });
});
