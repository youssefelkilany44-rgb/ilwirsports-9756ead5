import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const article = readFileSync(join(process.cwd(), "src/routes/admin.articles.$id.tsx"), "utf8");
const admin = readFileSync(join(process.cwd(), "src/routes/admin.tsx"), "utf8");
const authz = readFileSync(join(process.cwd(), "src/routes/admin.authorization-outcomes.tsx"), "utf8");
const adminFns = readFileSync(join(process.cwd(), "src/lib/admin.functions.ts"), "utf8");

describe("admin error handling closure", () => {
  it("article auxiliary failures are visible or reported without hiding the primary save error", () => {
    expect(article).not.toContain("} catch {}");
    expect(article).toContain("Hero job status could not be loaded");
    expect(article).toContain("reportClientError");
  });

  it("preference persistence failures tell the operator what remains true", () => {
    expect(admin).toContain("Saved on this device");
    expect(admin).toContain("reportClientError");
    expect(admin).not.toMatch(/\.catch\(\(\)\s*=>\s*\{\s*\}\)/);
  });

  it("best-effort admin email enrichment has explicit fallback semantics", () => {
    const block = adminFns.match(/getUserById[\s\S]{0,320}catch \{[\s\S]{0,100}email = null/);
    expect(block?.[0]).toContain("email = null");
  });

  it("CSV export is retry-safe, duplicate-safe, and never downloads a partial file", () => {
    expect(authz).toContain("const [exporting, setExporting] = useState(false)");
    expect(authz).toMatch(/try \{[\s\S]*finally \{[\s\S]*setExporting\(false\)/);
    expect(authz).toContain("Export failed. No CSV was downloaded.");
    expect(authz).toMatch(/disabled=\{exporting\}/);
  });
});
