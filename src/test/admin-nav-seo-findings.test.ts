import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Regression: the Admin Overview nav MUST keep a direct link to
 * /admin/seo-findings labelled "SEO Findings". Removing it hides the SEO
 * audit panel from admins.
 */
describe("admin nav: SEO Findings menu item", () => {
  const adminLayout = readFileSync(
    resolve(process.cwd(), "src/routes/admin.tsx"),
    "utf8",
  );

  it("Overview section contains a /admin/seo-findings link", () => {
    expect(adminLayout).toMatch(
      /to:\s*["']\/admin\/seo-findings["'][\s\S]{0,80}label:\s*["']SEO Findings["']/,
    );
  });

  it("/admin/seo-findings route file exists and registers the route", () => {
    const route = readFileSync(
      resolve(process.cwd(), "src/routes/admin.seo-findings.tsx"),
      "utf8",
    );
    expect(route).toContain('createFileRoute("/admin/seo-findings")');
  });
});
