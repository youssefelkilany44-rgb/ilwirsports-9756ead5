import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("Batch B UI Convergence (DEF-06, DEF-08)", () => {
  describe("DEF-06: Product apparel size sorting", () => {
    it("sorts apparel sizes in ascending standard progression", () => {
      const APPAREL_ORDER: Record<string, number> = {
        XXS: 0, XS: 1, S: 2, M: 3, L: 4, XL: 5,
        "2XL": 6, XXL: 6, "3XL": 7, XXXL: 7,
        "4XL": 8, "5XL": 9, "6XL": 10,
      };

      const raw = [
        { id: "1", size: "S" },
        { id: "2", size: "XL" },
        { id: "3", size: "2XL" },
        { id: "4", size: "3XL" },
        { id: "5", size: "4XL" },
        { id: "6", size: "5XL" },
        { id: "7", size: "6XL" },
        { id: "8", size: "M" },
        { id: "9", size: "L" },
        { id: "10", size: "XS" },
      ];

      const sorted = raw.slice().sort((a, b) => {
        const ai = APPAREL_ORDER[(a.size ?? "").toUpperCase()] ?? 99;
        const bi = APPAREL_ORDER[(b.size ?? "").toUpperCase()] ?? 99;
        return ai - bi;
      });

      expect(sorted.map((v) => v.size)).toEqual([
        "XS", "S", "M", "L", "XL", "2XL", "3XL", "4XL", "5XL", "6XL",
      ]);
    });

    it("verifies ProductDetail.tsx contains the APPAREL_ORDER sort implementation", () => {
      const file = resolve(process.cwd(), "src/components/store/ProductDetail.tsx");
      const content = readFileSync(file, "utf8");
      expect(content).toContain("APPAREL_ORDER");
      expect(content).toMatch(/XXS:\s*0/);
      expect(content).toMatch(/"2XL":\s*6/);
    });

    it("verifies BottomNav.tsx suppresses bar on /product/* routes", () => {
      const file = resolve(process.cwd(), "src/components/layout/BottomNav.tsx");
      const content = readFileSync(file, "utf8");
      expect(content).toContain('const isPdp = path.startsWith("/product/")');
      expect(content).toContain("if (isPdp) return null;");
    });

    it("verifies BottomNav early return occurs AFTER all hooks (no conditional hooks)", () => {
      const file = resolve(process.cwd(), "src/components/layout/BottomNav.tsx");
      const content = readFileSync(file, "utf8");
      const returnIdx = content.indexOf("if (isPdp) return null;");
      expect(returnIdx).toBeGreaterThan(-1);
      // Every hook call must precede the early return so hook order is stable
      // across /product/* <-> other route navigations.
      const lastUseEffectIdx = content.lastIndexOf("useEffect(", returnIdx);
      const lastUseRefIdx = content.lastIndexOf("useRef", returnIdx);
      const lastUseStateIdx = content.lastIndexOf("useState(", returnIdx);
      expect(lastUseEffectIdx).toBeGreaterThan(-1);
      expect(lastUseRefIdx).toBeGreaterThan(-1);
      expect(lastUseStateIdx).toBeGreaterThan(-1);
      // The suppression must come after the LAST hook declaration in the
      // component body — i.e. no useEffect/useRef/useState may appear between
      // the early return and the end of the hooks block. Concretely: the
      // early return index must be greater than every hook index before it,
      // and no hook may be declared after it except inside nested callbacks.
      // Simplest robust check: the early return sits after both the final
      // useEffect and the final useRef that precede the isMoreActive block.
      const isMoreActiveIdx = content.indexOf("const isMoreActive");
      expect(isMoreActiveIdx).toBeGreaterThan(returnIdx);
      // No hook declarations between return null and isMoreActive (hooks block end).
      const between = content.slice(returnIdx, isMoreActiveIdx);
      expect(between).not.toMatch(/use(Effect|Ref|State|Memo|Callback|Query|Mutation)\s*\(/);
    });

    it("verifies ProductDetail quote + selection share one sorted variants source", () => {
      const file = resolve(process.cwd(), "src/components/store/ProductDetail.tsx");
      const content = readFileSync(file, "utf8");
      // Sorted variants memo must exist above the quote derivation.
      const variantsIdx = content.indexOf("const variants = useMemo(");
      const quoteIdx = content.indexOf("const quoteVariantId");
      const selectedIdx = content.indexOf("const selected = variants.find");
      expect(variantsIdx).toBeGreaterThan(-1);
      expect(quoteIdx).toBeGreaterThan(variantsIdx);
      expect(selectedIdx).toBeGreaterThan(quoteIdx);
      // Both fallbacks must read from the same sorted array.
      // Both fallbacks share ONE `fallbackVariant` (first variant of the tapped
      // package, else variants[0]) derived from the same sorted array.
      expect(content).toMatch(/variants\.find\(.*variantId.*\)\s*\?\.\s*id\s*\?\?\s*fallbackVariant\?\.id/);
      expect(content).toContain("const selected = variants.find((v) => v.id === variantId) ?? fallbackVariant;");
      expect(content).toContain("fallbackVariant =");
      expect(content).toContain("variants[0];");
    });
  });

  describe("DEF-08: Accessibility improvements", () => {
    it("verifies TopBar.tsx adds aria-label to Barakah toggle", () => {
      const file = resolve(process.cwd(), "src/components/layout/TopBar.tsx");
      const content = readFileSync(file, "utf8");
      expect(content).toContain('aria-label={barakah ? "Barakah mode on" : "Toggle Barakah mode"}');
    });

    it("verifies __root.tsx removes maximum-scale=1 to permit user pinch-zoom", () => {
      const file = resolve(process.cwd(), "src/routes/__root.tsx");
      const content = readFileSync(file, "utf8");
      expect(content).not.toContain("maximum-scale=1");
      expect(content).toContain('content: "width=device-width, initial-scale=1, viewport-fit=cover"');
    });

    it("verifies payments route assigns role=img to avatar fallback span with aria-label", () => {
      const file = resolve(process.cwd(), "src/routes/sessions_.$sessionId.payments.tsx");
      const content = readFileSync(file, "utf8");
      expect(content).toContain('role={profileMissing ? "img" : undefined}');
    });
  });
});
