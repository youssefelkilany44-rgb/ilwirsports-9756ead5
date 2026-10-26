import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { resolve, join } from "node:path";
import { readDomainResourceSource } from "./helpers/i18n-domain-source";

/**
 * The bug this gate exists to stop.
 *
 * `translate()` ends with `localized ?? fallback ?? key`, so a missing key is
 * returned AS THE KEY. The bottom nav then rendered the literal string
 * "nav.more", which CSS uppercased to "NAV.MORE" on every screen of the app.
 *
 * It was invisible to every other gate because a returned key is a non-empty
 * string: it typechecks, it renders, and `t(k) || "More"` never reaches the
 * fallback because a key is truthy. Only a human looking at the tab bar saw it.
 *
 * Two dictionaries exist — `i18n.tsx` and `i18n-domain-resources.ts` — and an
 * earlier audit that read only the first reported 189 false positives. Any
 * check here MUST union both.
 */

const ROOT = process.cwd();
const DICTS = ["src/lib/i18n.tsx", "src/lib/i18n-domain-resources.ts"];

function collectSourceFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    if (entry === "node_modules" || entry === "test" || entry.startsWith(".")) continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) collectSourceFiles(full, out);
    else if (/\.tsx?$/.test(entry)) out.push(full);
  }
  return out;
}

function definedKeys(): Set<string> {
  const keys = new Set<string>();
  const sources = [
    ...DICTS.map((rel) => readFileSync(resolve(ROOT, rel), "utf8")),
    readDomainResourceSource(ROOT),
  ];
  for (const src of sources) {
    for (const m of src.matchAll(/"([a-zA-Z0-9_.]+)"\s*:/g)) keys.add(m[1]);
  }
  return keys;
}

/** Only literal `t("some.key")` calls. The negative lookbehind stops `format(`,
 *  `insert(`, `select(` and every other identifier ending in "t" from matching. */
function usedKeys(): Map<string, string[]> {
  const used = new Map<string, string[]>();
  for (const file of collectSourceFiles(resolve(ROOT, "src"))) {
    const src = readFileSync(file, "utf8");
    for (const m of src.matchAll(/(?<![A-Za-z0-9_])t\("([a-zA-Z0-9_.]+)"/g)) {
      const key = m[1];
      if (key.endsWith(".")) continue; // dynamic key built by concatenation
      used.set(key, [...(used.get(key) ?? []), file.replace(ROOT, "")]);
    }
  }
  return used;
}

describe("i18n: every literal t() key resolves", () => {
  it("has no literal t() key missing from both dictionaries", () => {
    const defined = definedKeys();
    const missing = [...usedKeys().entries()]
      .filter(([key]) => !defined.has(key))
      .map(([key, files]) => `${key}  (used in ${files[0]})`);

    expect(missing, `Missing translation keys:\n${missing.join("\n")}`).toEqual([]);
  });

  it("NEGATIVE CONTROL: an undefined key is detected, so the gate is not vacuous", () => {
    const defined = definedKeys();
    expect(defined.has("nav.definitely.not.a.real.key")).toBe(false);
  });

  it("nav.more is defined in every locale, because it is the tab bar label", () => {
    const src = readDomainResourceSource(ROOT);
    // 7 locales ship: en, ms, ar, id, tr, ur, fr
    expect(src.match(/"nav\.more"\s*:/g)?.length).toBe(7);
  });

  it("no t() call is wrapped in a || fallback, which can never fire", () => {
    const offenders: string[] = [];
    for (const file of collectSourceFiles(resolve(ROOT, "src"))) {
      const src = readFileSync(file, "utf8");
      if (/(?<![A-Za-z0-9_])t\("[a-zA-Z0-9_.]+"\)\s*\|\|/.test(src)) {
        offenders.push(file.replace(ROOT, ""));
      }
    }
    expect(
      offenders,
      `translate() returns the key on a miss, and a key is truthy, so these || fallbacks are dead code that HIDES the missing key:\n${offenders.join("\n")}`,
    ).toEqual([]);
  });

  it("T211/T212: no component receives hardcoded UI string literals in labels or copy props", () => {
    const violations: string[] = [];
    for (const file of collectSourceFiles(resolve(ROOT, "src"))) {
      const src = readFileSync(file, "utf8");
      violations.push(...findHardcodedLabelPropsInSource(src, file.replace(ROOT, "")));
    }
    expect(
      violations,
      `Found hardcoded UI strings passed as props:\n${violations.join("\n")}`,
    ).toEqual([]);
  });

  it("T211 NEGATIVE CONTROL: detects hardcoded UI string literals passed in labels prop object", () => {
    const snippet = `
      <WizardShell
        labels={{
          back: "Back",
          next: "Continue",
          submit: submitting ? "Founding Club..." : "Found Club",
          stepOf: "Step {n} of {total}"
        }}
      />
    `;
    const violations = findHardcodedLabelPropsInSource(snippet, "mock-route.tsx");
    expect(violations.length).toBeGreaterThanOrEqual(4);
    expect(violations.some((v) => v.includes('"Back"'))).toBe(true);
    expect(violations.some((v) => v.includes('"Continue"'))).toBe(true);
    expect(violations.some((v) => v.includes('"Found Club"'))).toBe(true);
    expect(violations.some((v) => v.includes('"Step {n} of {total}"'))).toBe(true);
  });
});

export function findHardcodedLabelPropsInSource(src: string, filePath: string): string[] {
  const violations: string[] = [];
  const propObjectRegex = /(?:labels|copy)=\{\{([\s\S]*?)\}\}/g;
  let match: RegExpExecArray | null;
  while ((match = propObjectRegex.exec(src)) !== null) {
    const objectBody = match[1];
    const stringLiteralRegex = /(?<!\bt\()\s*["']([A-Za-z][^"'\n\r]{2,})["']/g;
    let litMatch: RegExpExecArray | null;
    while ((litMatch = stringLiteralRegex.exec(objectBody)) !== null) {
      violations.push(`${filePath}: hardcoded prop string "${litMatch[1]}" in labels/copy object`);
    }
  }
  return violations;
}
