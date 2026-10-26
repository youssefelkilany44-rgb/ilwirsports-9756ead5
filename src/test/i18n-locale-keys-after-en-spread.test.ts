import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { DOMAIN_DICTIONARIES } from "@/lib/i18n-domain-resources";

/**
 * 2026-10-26: 33 translated `league.captain.*` keys were inserted ABOVE `...en,` in six locale objects,
 * so the English values silently overwrote every translation (TypeScript flagged 198 TS2783 errors).
 *
 * I18N-SPLIT (2026-10-27): the copy now lives in src/lib/i18n/domains/*.ts and the dictionaries are assembled in
 * src/lib/i18n-domain-resources.ts. The same strictness applies to that structure: each non-English locale is
 * `{ ...en, ...localeOverrides(locale) }` with English first, no domain file may contain a spread that could
 * place English after a translation, and every translation must survive resolution unchanged.
 */
const NON_EN = ["ms", "ar", "id", "tr", "ur", "fr"] as const;
const DOMAIN_DIR = resolve(process.cwd(), "src/lib/i18n/domains");
const domainModules = import.meta.glob("../lib/i18n/domains/*.ts", {
  eager: true,
}) as unknown as Record<string, Record<string, Record<string, Record<string, string>>>>;

describe("locale dictionaries spread English first, then translations", () => {
  const assembler = readFileSync(
    resolve(process.cwd(), "src/lib/i18n-domain-resources.ts"),
    "utf8",
  );

  it.each(NON_EN)(
    "%s is assembled as { ...en, ...localeOverrides } with English first",
    (locale) => {
      expect(assembler, `${locale} resolution order`).toContain(
        `${locale}: { ...en, ...localeOverrides("${locale}") } as DomainDictionary,`,
      );
    },
  );

  it("no domain file contains a spread, so no translation can be declared before English", () => {
    const offenders = readdirSync(DOMAIN_DIR)
      .filter((file) => file.endsWith(".ts"))
      .filter((file) =>
        /^\s*\.\.\.[A-Za-z_]/m.test(readFileSync(resolve(DOMAIN_DIR, file), "utf8")),
      );
    expect(offenders).toEqual([]);
  });

  it.each(NON_EN)(
    "%s: every translation survives resolution, so English never overwrites it",
    (locale) => {
      const resolved = DOMAIN_DICTIONARIES[locale] as Record<string, string>;
      const overwritten: string[] = [];
      for (const mod of Object.values(domainModules)) {
        for (const copy of Object.values(mod)) {
          for (const [key, value] of Object.entries(copy[locale] ?? {})) {
            if (resolved[key] !== value) overwritten.push(key);
          }
        }
      }
      expect(overwritten, `${locale} translations overwritten by English or another layer`).toEqual(
        [],
      );
    },
  );
});
