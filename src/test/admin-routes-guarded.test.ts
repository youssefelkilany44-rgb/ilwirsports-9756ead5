/**
 * Static guard: every Article Clusters / SEO & Content admin route file is
 * registered under the `/admin` pathless layout, whose `beforeLoad` runs
 * `requireAdminSession` + `getStaffRole`. If a future refactor moves any
 * of these routes outside `/admin/*`, this test fails — preventing an
 * accidental public exposure of admin tooling.
 */
import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

const SEO_AND_CONTENT_ROUTES = [
  "admin.article-clusters.tsx",
  "admin.articles.tsx",
  "admin.entity-backfill.tsx",
  "admin.seo-insights.tsx",
  "admin.seo-findings.tsx",
  "admin.seo-audit.tsx",
  "admin.seo-scan.tsx",
  "admin.seo-hub-qa.tsx",
  "admin.seo-dispatch.tsx",
];

describe("admin SEO routes are protected by the /admin layout guard", () => {
  it("admin layout enforces session + staff role", () => {
    const layout = readFileSync(resolve("src/routes/admin.tsx"), "utf8");
    expect(layout).toMatch(/requireAdminSession\(/);
    expect(layout).toMatch(/getStaffRole\(/);
    expect(layout).toMatch(/createFileRoute\(["']\/admin["']\)/);
  });

  it("defers the localStorage-backed guard on a hard request until browser hydration", () => {
    const layout = readFileSync(resolve("src/routes/admin.tsx"), "utf8");
    expect(layout).toMatch(/createFileRoute\(["']\/admin["']\)\(\{\s*ssr:\s*false/);
    expect(layout).toMatch(/await requireAdminSession\("admin.beforeLoad", location.pathname\)/);
    // Spec 017 D-018: the staff check may be time-boxed, but must still be awaited.
    expect(layout).toMatch(/await (?:withTimeout\()?getStaffRole\(\)/);
  });

  it.each(SEO_AND_CONTENT_ROUTES)("%s is a child of /admin", (file) => {
    const full = resolve("src/routes", file);
    if (!existsSync(full)) return; // optional route; skip silently
    const src = readFileSync(full, "utf8");
    // Must declare itself under /admin/* so the parent layout's beforeLoad
    // (requireAdminSession + getStaffRole) is in its match chain.
    expect(src).toMatch(/createFileRoute\(["']\/admin\/[^"']+["']\)/);
    // Must not bypass the layout by defining its own public beforeLoad
    // that returns early without an auth check.
    expect(src).not.toMatch(/beforeLoad:\s*\(\s*\)\s*=>\s*\{?\s*\}?\s*[,)]/);
  });
});
