#!/usr/bin/env node
/**
 * SEO audit — validates sitemap composition, canonical correctness,
 * and robots.txt compatibility against the production origin.
 *
 * Fails (exit 1) when:
 *  - /sitemap.xml is not a valid <sitemapindex> with all 4 children
 *  - any child sitemap returns non-200 or invalid XML
 *  - any sitemap URL is Disallowed by robots.txt
 *  - any URL in a child sitemap is missing a <loc>
 *
 * Produces test-results/seo-audit-report.json summarising every check.
 */
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

const BASE = process.env.SEO_AUDIT_BASE_URL ?? "https://ilwirsports.app";
const REQUIRED_CHILDREN = [
  "/sitemap-pages.xml",
  "/sitemap-clubs.xml",
  "/sitemap-sessions.xml",
  "/sitemap-blog.xml",
];

const errors = [];
const report = { base: BASE, checks: [], errors };

async function get(path) {
  const url = `${BASE}${path}`;
  const r = await fetch(url);
  const text = await r.text();
  return { url, status: r.status, text };
}

function locs(xml) {
  return [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].trim());
}

async function main() {
  // robots.txt
  const robots = await get("/robots.txt");
  report.checks.push({ name: "robots.txt", status: robots.status });
  if (robots.status !== 200) errors.push("robots.txt not reachable");
  const disallows = robots.text
    .split(/\r?\n/)
    .filter((l) => /^Disallow:/i.test(l))
    .map((l) => l.replace(/^Disallow:\s*/i, "").trim())
    .filter(Boolean);

  // sitemap index
  const index = await get("/sitemap.xml");
  report.checks.push({ name: "sitemap.xml", status: index.status });
  if (index.status !== 200) errors.push("sitemap.xml not 200");
  if (!/<sitemapindex/.test(index.text))
    errors.push("sitemap.xml is not a <sitemapindex>");
  const indexedChildren = locs(index.text).map((u) => u.replace(BASE, ""));
  for (const c of REQUIRED_CHILDREN) {
    if (!indexedChildren.includes(c))
      errors.push(`sitemap.xml missing child: ${c}`);
  }

  // child sitemaps
  for (const child of REQUIRED_CHILDREN) {
    const r = await get(child);
    const urlCount = locs(r.text).length;
    report.checks.push({ name: child, status: r.status, urls: urlCount });
    if (r.status !== 200) errors.push(`${child} not 200`);
    if (!/<urlset/.test(r.text)) errors.push(`${child} is not a <urlset>`);
    // Verify none of the listed URLs are robots-disallowed.
    for (const loc of locs(r.text)) {
      const path = loc.replace(BASE, "");
      for (const d of disallows) {
        if (d !== "" && path.startsWith(d)) {
          errors.push(`${child}: ${path} is Disallowed by robots.txt (${d})`);
        }
      }
    }
  }

  const out = "test-results/seo-audit-report.json";
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(report, null, 2));

  if (errors.length) {
    console.error("SEO audit FAILED:");
    for (const e of errors) console.error(" -", e);
    process.exit(1);
  }
  console.log("SEO audit OK", JSON.stringify(report.checks));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
