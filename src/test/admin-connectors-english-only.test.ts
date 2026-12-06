import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { translate } from "@/lib/i18n";

describe("admin Connectors is English-only", () => {
  it("the page and its sidebar label do not follow the visitor's locale", () => {
    const page = readFileSync("src/routes/admin.connectors.tsx", "utf8");
    expect(page).not.toContain("useI18n");
    expect(page).toContain('translate("en", key, values)');
    expect(readFileSync("src/routes/admin.tsx", "utf8")).toContain('translate("en", "admin.connectors.nav")');
  });
  it("English strings exist for every connectors key the page uses", () => {
    const page = readFileSync("src/routes/admin.connectors.tsx", "utf8");
    const keys = new Set([...page.matchAll(/["'`](admin\.connectors\.[A-Za-z0-9_.]+)["'`]/g)].map((m) => m[1]));
    expect(keys.size).toBeGreaterThan(10);
    for (const k of keys) expect(translate("en", k), k).not.toBe(k);
  });
});
