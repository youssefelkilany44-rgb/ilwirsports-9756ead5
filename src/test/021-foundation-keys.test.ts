import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { LOCALES, translate, translationCoverage } from "@/lib/i18n";

const contract = readFileSync(join(__dirname, "../../specs/021-trust-admin-mcp-closure/contracts/i18n-keys.md"), "utf8");
const rows = [...contract.matchAll(/^\| `([^`]+)` \| (.+) \|$/gm)].map(([, key, english]) => ({ key, english }));

describe("021 T006 contracted release keys", () => {
  it("loads all 25 contracted keys rather than testing an empty inventory", () => {
    expect(rows).toHaveLength(25);
  });
  for (const locale of LOCALES) {
    it(`${locale} supplies every release key with the same interpolation names`, () => {
      const missing: string[] = [];
      for (const { key, english } of rows) {
        const text = translate(locale, key);
        if (text === key || !text.trim()) missing.push(key);
        expect([...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort(), key)
          .toEqual([...english.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort());
        if (locale === "en") expect(text, key).toBe(english);
      }
      expect(missing).toEqual([]);
      expect(translationCoverage(locale).missing).toEqual([]);
    });
  }
});
