/**
 * Positive + negative role/permission coverage for Article Clusters and
 * SEO & Content admin routes.
 *
 * - Negative: every route file is registered under `/admin/*` so the
 *   parent layout's beforeLoad (requireAdminSession + getStaffRole) runs.
 *   A route that bypasses the layout would be reachable anonymously.
 * - Positive: every route is linked from the admin sidebar NAV_SECTIONS
 *   so a signed-in admin can actually reach it (not orphaned).
 *
 * This is the static counterpart to the runtime e2e specs
 * `admin-seo-routes-unauth.spec.ts` (anonymous reject) and
 * `admin-auth-roles.spec.ts` (non-staff reject + staff accept).
 */
import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

const ROUTES = [
  { file: "admin.article-clusters.tsx", url: "/admin/article-clusters" },
  { file: "admin.articles.tsx",         url: "/admin/articles" },
  { file: "admin.entity-backfill.tsx",  url: "/admin/entity-backfill" },
  { file: "admin.seo-insights.tsx",     url: "/admin/seo-insights" },
  { file: "admin.seo-findings.tsx",     url: "/admin/seo-findings" },
  { file: "admin.seo-audit.tsx",        url: "/admin/seo-audit" },
  { file: "admin.seo-scan.tsx",         url: "/admin/seo-scan" },
  { file: "admin.seo-hub-qa.tsx",       url: "/admin/seo-hub-qa" },
  { file: "admin.seo-dispatch.tsx",     url: "/admin/seo-dispatch" },
];

const layoutSrc = readFileSync(resolve("src/routes/admin.tsx"), "utf8");

describe("admin SEO routes — role access", () => {
  it("negative: layout enforces session + staff role and blocks unauth", () => {
    expect(layoutSrc).toMatch(/requireAdminSession\(/);
    expect(layoutSrc).toMatch(/getStaffRole\(/);
    expect(layoutSrc).toMatch(/createFileRoute\(["']\/admin["']\)/);
  });

  it.each(ROUTES)("negative: $file inherits guard via /admin/*", ({ file }) => {
    const full = resolve("src/routes", file);
    if (!existsSync(full)) return;
    const src = readFileSync(full, "utf8");
    expect(src).toMatch(/createFileRoute\(["']\/admin\/[^"']+["']\)/);
    // Must not override beforeLoad with an empty/public stub.
    expect(src).not.toMatch(/beforeLoad:\s*\(\s*\)\s*=>\s*\{?\s*\}?\s*[,)]/);
  });

  it.each(ROUTES)("positive: $url is linked from the admin sidebar", ({ file, url }) => {
    const full = resolve("src/routes", file);
    if (!existsSync(full)) return;
    // A signed-in admin must be able to reach the route without typing the
    // URL — assert it appears in the sidebar nav config.
    expect(layoutSrc.includes(url)).toBe(true);
  });
});
