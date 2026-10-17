// 021 T002 — lock the locale cutover surface. Production code must not import a
// module-level locale store singleton; it must go through the request-owned provider.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { inventory, sourceSites } from "./support/021-source-inventory";

const ROOT = join(__dirname, "..", "..");

// Parse executable syntax instead of matching comments in test-support files.

describe("021 T002 locale cutover surface", () => {
  it("detects executable singleton calls, not comments or strings", () => {
    const sites = sourceSites("fixture.ts", `
      // useLocaleStore.setState({locale: "en"});
      const label = "useLocaleStore.getState()";
      useLocaleStore.setState({locale: "ar"});
      useLocaleStore.getState();
      useLocaleStore.persist.rehydrate();
      useLocaleStore.subscribe(() => {});
    `);
    expect(sites.filter((site) => site.kind === "locale-static-access")).toHaveLength(4);
  });

  it("detects aliased locale imports and module singleton creation", () => {
    const sites = sourceSites("fixture.tsx", `
      import { useLocaleStore as locale, createLocaleStore } from "@/lib/i18n";
      export const useLocaleStore = createLocaleStore();
      locale.getState();
    `);
    expect(sites.filter((site) => site.kind === "locale-static-access")).toHaveLength(1);
    expect(sites.filter((site) => site.kind === "locale-import")).toHaveLength(2);
    expect(sites.filter((site) => site.kind === "locale-instance")).toHaveLength(1);
  });
  it("no production file calls the module-level singleton", () => {
    const sites = inventory(ROOT);
    expect(sites.filter((site) => ["locale-static-access", "locale-instance"].includes(site.kind))).toEqual([]);
    expect(sites.some((site) => site.file === "src/components/settings/LanguageSettings.tsx" && site.kind === "locale-import")).toBe(true);
    expect(sites.some((site) => site.file.startsWith("src/test/"))).toBe(false);
  });

  it("i18n no longer exports a module-level store instance", () => {
    const text = readFileSync(join(ROOT, "src/lib/i18n.tsx"), "utf8");
    expect(text).not.toMatch(/export const useLocaleStore = createLocaleStore\(\)/);
  });

  it("exports the request-owned provider entry point", () => {
    const text = readFileSync(join(ROOT, "src/lib/i18n.tsx"), "utf8");
    expect(text).toMatch(/export function LocaleStoreProvider/);
  });
});
