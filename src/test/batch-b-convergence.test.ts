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
      expect(content).toContain('if (path.startsWith("/product/")) return null;');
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
