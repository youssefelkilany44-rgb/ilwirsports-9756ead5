// 021 T053 / FR-046 — locale is correct on the FIRST paint. Store surfaces read the request-owned
// locale from the provider; nothing sets a language after mount, so there is no English flash.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(__dirname, "..", "..");
const read = (f: string) => readFileSync(join(ROOT, f), "utf8");

const SURFACES = [
  "src/routes/_tabs.store.tsx",
  "src/components/store/ProductDetail.tsx",
  "src/components/store/Cart.tsx",
  "src/routes/orders.tsx",
  "src/routes/library.tsx",
  "src/routes/checkout.success.tsx",
];

describe("021 T053 locale on first paint", () => {
  it("every buyer surface translates through the shared provider", () => {
    for (const file of SURFACES) {
      const src = read(file);
      expect(src, file).toMatch(/from "@\/lib\/i18n"/);
      expect(src, file).toMatch(/\bt\(/);
    }
  });

  it("no buyer surface creates its own locale store or default", () => {
    for (const file of SURFACES) {
      const src = read(file);
      expect(src, file).not.toContain("createLocaleStore(");
      expect(src, file).not.toContain("useLocaleStore.setState");
    }
  });

  it("no buyer surface sets the language in an effect after mount", () => {
    // A post-mount locale write is exactly what produces an English flash on first paint.
    for (const file of SURFACES) {
      const src = read(file);
      expect(src, file).not.toMatch(/setLocale\s*\(/);
      expect(src, file).not.toMatch(/setState\(\s*\{\s*locale/);
    }
  });

  it("the document language comes from the request, not from the client store", () => {
    const root = read("src/routes/__root.tsx");
    expect(root).toContain("documentAttributes");
    expect(root).toContain("RootDocumentShell");
  });
});
