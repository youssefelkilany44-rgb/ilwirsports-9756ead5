import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
const file = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");

describe("Spec 036 A44: five SEO tabs + actual public scan targets", () => {
  it("provides all five working internal route targets from every tab", () => {
    const source = file("src/components/admin/SeoTabsQuickLinks.tsx");
    for(const page of ["articles", "seo-insights", "seo-findings", "seo-audit", "seo-scan"]) {
      expect(source).toContain(`to: "/admin/${page}"`);
      expect(file(`src/routes/admin.${page}.tsx`)).toContain('SeoTabsQuickLinks');
    }
    expect(source).toContain('aria-label="SEO operations tabs"');
    expect(source).toContain('to="/admin/article-agent"');
    expect(source).toContain('to="/admin/seo-dispatch"');
    expect(source).toContain("These tabs do not themselves");
  });
  it("removes known HTTP 404s from SEO scan and all previously linked public pages", () => {
    const scan = file("src/routes/api/public/seo-coverage.ts");
    for (const correct of ["/pickleball-malaysia", "/padel-malaysia"]) {
      expect(scan).toContain(correct);
      expect(file("src/routes/__root.tsx")).toContain(correct);
    }
    const footer = file("src/routes/__root.tsx");
    const advice = file("src/routes/blog.sports-near-me-malaysia.tsx");
    const pill = file("src/components/ask-ilwir/FloatingAskPill.tsx");
    for (const broken of ["/pickleball-shah-alam", "/padel-mont-kiara"]) {
      expect(scan).not.toContain(`path: "${broken}"`);
      expect(footer).not.toContain(`href: "${broken}"`);
      expect(advice).not.toContain(broken);
      expect(pill).not.toContain(broken);
    }
    expect(scan).toContain('kind: "static", path: "/padel-malaysia"');
  });
  it("keeps scan outcomes real and SEO analytics separate from publish mutations", () => {
    const scan = file("src/routes/admin.seo-scan.tsx");
    const insights = file("src/routes/admin.seo-insights.tsx");
    const findings = file("src/routes/admin.seo-findings.tsx");
    const audit = file("src/routes/admin.seo-audit.tsx");
    expect(scan).toContain("/api/public/seo-coverage");
    expect(scan).toContain("Scan failed");
    expect(insights).toContain("getGscTrend");
    expect(findings).toContain("listSeoFindings");
    expect(audit).toContain("/seo-audit-history.json");
    expect(audit).toContain("exportSeoHistoryCsv");
  });
});
