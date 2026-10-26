import { readFileSync, readdirSync } from "node:fs";
import { basename, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { DOMAIN_DICTIONARIES } from "@/lib/i18n-domain-resources";

/**
 * Structure guard for the per-domain copy in src/lib/i18n/domains/*.ts (I18N-SPLIT).
 *
 * Each domain file owns a disjoint set of keys and exports one object with a block per locale. These checks
 * keep the split safe for parallel lanes: a locale never defines a key twice, every file is wired into the
 * assembler, no file grows past 700 lines, and every translation has an English base and is not overwritten.
 */

const LOCALES = ["en", "ms", "ar", "id", "tr", "ur", "fr"] as const;
const NON_EN = LOCALES.slice(1);
const MAX_LINES = 700;
const DOMAIN_DIR = resolve(process.cwd(), "src/lib/i18n/domains");
const ASSEMBLER_PATH = resolve(process.cwd(), "src/lib/i18n-domain-resources.ts");

type LocaleBlocks = Record<string, Record<string, string>>;
const modules = import.meta.glob("../lib/i18n/domains/*.ts", { eager: true }) as unknown as Record<
  string,
  Record<string, LocaleBlocks>
>;
const domainFiles = readdirSync(DOMAIN_DIR)
  .filter((file) => file.endsWith(".ts"))
  .sort();

type Entry = { file: string; locale: string; key: string };

/** Keys that one locale defines in more than one domain file. */
function duplicateAcrossFiles(entries: Entry[]): string[] {
  const owner = new Map<string, string>();
  const duplicates: string[] = [];
  for (const { file, locale, key } of entries) {
    const id = `${locale}:${key}`;
    const previous = owner.get(id);
    if (previous === undefined) owner.set(id, file);
    else if (previous !== file) duplicates.push(`${locale} ${key} (in ${previous} and ${file})`);
  }
  return duplicates;
}

/** Every locale-block entry in one domain file, read from its text. */
function blockEntries(text: string): Entry[] {
  const entries: Entry[] = [];
  let locale: string | undefined;
  for (const line of text.split("\n")) {
    const open = /^ {2}(en|ms|ar|id|tr|ur|fr): \{$/.exec(line);
    if (open) {
      locale = open[1];
      continue;
    }
    if (/^ {2}\},?$/.test(line)) {
      locale = undefined;
      continue;
    }
    // Prettier writes long entries as `"key":` with the value on the next line, so match the colon alone.
    const key = /^ {4}"([^"]+)":/.exec(line);
    if (key && locale !== undefined) entries.push({ file: "", locale, key: key[1] });
  }
  return entries;
}

/** Keys repeated inside one locale block of one file. An object literal keeps the later value silently. */
function duplicateWithinBlocks(text: string): string[] {
  const seen = new Set<string>();
  const duplicates: string[] = [];
  for (const { locale, key } of blockEntries(text)) {
    const id = `${locale}:${key}`;
    if (seen.has(id)) duplicates.push(`${locale} ${key}`);
    seen.add(id);
  }
  return duplicates;
}

describe("i18n domain files: structure", () => {
  it("finds the domain files, and every file is loaded as a module", () => {
    expect(domainFiles.length).toBeGreaterThan(0);
    expect(
      Object.keys(modules)
        .map((path) => basename(path))
        .sort(),
    ).toEqual(domainFiles);
  });

  it("every file exports exactly one copy object with all seven locales, each a map of strings", () => {
    const problems: string[] = [];
    for (const [path, mod] of Object.entries(modules)) {
      const exported = Object.entries(mod);
      if (exported.length !== 1) problems.push(`${basename(path)}: ${exported.length} exports`);
      for (const [name, copy] of exported) {
        const locales = Object.keys(copy).sort();
        if (JSON.stringify(locales) !== JSON.stringify([...LOCALES].sort())) {
          problems.push(`${basename(path)} ${name}: locales ${locales.join(",")}`);
        }
        for (const [locale, block] of Object.entries(copy)) {
          for (const [key, value] of Object.entries(block)) {
            if (typeof value !== "string")
              problems.push(`${basename(path)} ${locale} ${key}: not a string`);
          }
        }
      }
    }
    expect(problems).toEqual([]);
  });

  it("no key is defined in two domain files for the same locale", () => {
    const entries: Entry[] = [];
    for (const [path, mod] of Object.entries(modules)) {
      for (const copy of Object.values(mod)) {
        for (const locale of LOCALES) {
          for (const key of Object.keys(copy[locale] ?? {}))
            entries.push({ file: basename(path), locale, key });
        }
      }
    }
    expect(duplicateAcrossFiles(entries)).toEqual([]);
  });

  it("the text scan reads every locale entry, so the duplicate check covers every key", () => {
    let fromText = 0;
    let fromModules = 0;
    for (const [path, mod] of Object.entries(modules)) {
      fromText += blockEntries(readFileSync(resolve(DOMAIN_DIR, basename(path)), "utf8")).length;
      for (const copy of Object.values(mod)) {
        for (const locale of LOCALES) fromModules += Object.keys(copy[locale] ?? {}).length;
      }
    }
    expect(fromText).toBeGreaterThan(0);
    expect(fromText).toBe(fromModules);
  });

  it("no locale block repeats a key inside one file", () => {
    const offenders = domainFiles.flatMap((file) =>
      duplicateWithinBlocks(readFileSync(resolve(DOMAIN_DIR, file), "utf8")).map(
        (dup) => `${file}: ${dup}`,
      ),
    );
    expect(offenders).toEqual([]);
  });

  it("no domain file is longer than 700 lines", () => {
    const tooLong = domainFiles
      .map(
        (file) =>
          [file, readFileSync(resolve(DOMAIN_DIR, file), "utf8").split("\n").length] as const,
      )
      .filter(([, lines]) => lines > MAX_LINES);
    expect(tooLong).toEqual([]);
  });

  it("every domain file is imported by the assembler, so no copy is orphaned", () => {
    const assembler = readFileSync(ASSEMBLER_PATH, "utf8");
    const orphans = domainFiles.filter(
      (file) => !assembler.includes(`"@/lib/i18n/domains/${file.replace(/\.ts$/, "")}"`),
    );
    expect(orphans).toEqual([]);
  });

  it("every locale dictionary has exactly the English key set", () => {
    const english = Object.keys(DOMAIN_DICTIONARIES.en).sort();
    for (const locale of LOCALES) {
      expect(Object.keys(DOMAIN_DICTIONARIES[locale]).sort(), locale).toEqual(english);
    }
  });

  it("every translated key has an English base and survives resolution unchanged", () => {
    const missingBase: string[] = [];
    const overwritten: string[] = [];
    for (const mod of Object.values(modules)) {
      for (const copy of Object.values(mod)) {
        for (const locale of NON_EN) {
          const resolved = DOMAIN_DICTIONARIES[locale] as Record<string, string>;
          for (const [key, value] of Object.entries(copy[locale] ?? {})) {
            if (!(key in DOMAIN_DICTIONARIES.en)) missingBase.push(`${locale} ${key}`);
            if (resolved[key] !== value) overwritten.push(`${locale} ${key}`);
          }
        }
      }
    }
    expect(missingBase).toEqual([]);
    expect(overwritten).toEqual([]);
  });

  it("NEGATIVE CONTROL: the duplicate checks detect a repeated key, so they are not vacuous", () => {
    expect(
      duplicateAcrossFiles([
        { file: "a.ts", locale: "ms", key: "x" },
        { file: "b.ts", locale: "ms", key: "x" },
      ]),
    ).toHaveLength(1);
    expect(
      duplicateWithinBlocks(
        'export const c = {\n  ms: {\n    "x": "1",\n    "x": "2",\n  },\n} as const;\n',
      ),
    ).toEqual(["ms x"]);
  });
});
