// Build-time guard: every literal t("les....") key used in LES components,
// routes and styles-adjacent code must exist in lesCopy.en, and every locale
// block must define the same key set. Fails the test suite (and the pre-push
// guard) when a key is missing instead of rendering raw keys on the shop.
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { lesCopy } from "@/lib/i18n/domains/les";
import { LOCALES } from "@/lib/i18n";

const SRC_DIRS = ["src/components/les", "src/routes"];
const KEY_RE = /\bt\(\s*["'`](les\.[A-Za-z0-9_.]+)["'`]/g;

function collectFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) collectFiles(p, out);
    else if (/\.tsx?$/.test(entry.name)) out.push(p);
  }
  return out;
}

describe("LES i18n keys", () => {
  const enKeys = new Set(Object.keys(lesCopy.en));

  it("every literal les.* key referenced in LES code exists in lesCopy.en", () => {
    const used = new Map<string, string[]>();
    for (const dir of SRC_DIRS) {
      for (const file of collectFiles(dir)) {
        const isLesFile = file.includes("/les/") || file.includes("littleegyptshop");
        if (!isLesFile) continue;
        const src = readFileSync(file, "utf8");
        for (const match of src.matchAll(KEY_RE)) {
          const key = match[1];
          if (!used.has(key)) used.set(key, []);
          used.get(key)!.push(file);
        }
      }
    }
    const missing = [...used.keys()].filter((k) => !enKeys.has(k));
    expect(
      missing.map((k) => `${k} (used in ${[...new Set(used.get(k)!)].join(", ")})`),
    ).toEqual([]);
  });

  it("every locale defines the same les.* key set as English", () => {
    const required = Object.keys(lesCopy.en).sort();
    for (const locale of LOCALES) {
      const dict = (lesCopy as Record<string, Record<string, string>>)[locale];
      expect(Object.keys(dict).sort(), locale).toEqual(required);
      expect(required.filter((k) => !dict[k]?.trim()), locale).toEqual([]);
    }
  });
});
