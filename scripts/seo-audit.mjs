#!/usr/bin/env node
/**
 * SEO audit — validates:
 *  - /sitemap.xml is a <sitemapindex> with all 4 children
 *  - every child sitemap is reachable, valid <urlset>
 *  - no URL listed in any sitemap is Disallowed by robots.txt
 *  - every representative public page has:
 *      • self-referencing <link rel="canonical"> (matches request URL)
 *      • meta robots NOT noindex
 *      • at least one application/ld+json structured-data block
 *
 * Emits:
 *   test-results/seo-audit-report.json
 *   test-results/seo-audit-report.html
 *
 * Exits 1 on any failure.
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

/** Representative canonical-page set (edge cases included). */
const REP_PAGES = [
  "/",
  "/markets",
  "/sports-malaysia",
  "/sports-app-malaysia",
  "/muslim-sports-app",
  "/find-sports-partner-malaysia",
  "/futsal-malaysia",
  "/badminton-malaysia",
  "/padel-malaysia",
  "/pickleball-malaysia",
  "/futsal-kuala-lumpur",
  "/badminton-petaling-jaya",
  "/padel-subang",
  "/blog",
  "/blog/best-futsal-courts-kuala-lumpur",
  "/blog/padel-malaysia-2026-guide",
  "/elite",
  "/discover",
  "/host",
  "/play",
  "/guidelines",
  "/privacy",
  "/terms",
];

const errors = [];
const thin = [];
const pageRows = [];
const sitemapRows = [];

async function get(path) {
  const url = `${BASE}${path}`;
  const r = await fetch(url, { redirect: "manual" });
  const text = await r.text();
  return { url, status: r.status, text, headers: r.headers };
}

function locs(xml) {
  return [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].trim());
}

function pickAttr(html, tagRe, attr) {
  const m = html.match(tagRe);
  if (!m) return null;
  const a = m[0].match(new RegExp(`${attr}=["']([^"']+)["']`, "i"));
  return a ? a[1] : null;
}

async function auditSitemaps() {
  const robots = await get("/robots.txt");
  if (robots.status !== 200) errors.push("robots.txt not reachable");
  const disallows = robots.text
    .split(/\r?\n/)
    .filter((l) => /^Disallow:/i.test(l))
    .map((l) => l.replace(/^Disallow:\s*/i, "").trim())
    .filter(Boolean);

  const index = await get("/sitemap.xml");
  sitemapRows.push({ path: "/sitemap.xml", status: index.status, urls: 0 });
  if (index.status !== 200) errors.push("sitemap.xml not 200");
  if (!/<sitemapindex/.test(index.text))
    errors.push("sitemap.xml is not a <sitemapindex>");
  const children = locs(index.text).map((u) => u.replace(BASE, ""));
  for (const c of REQUIRED_CHILDREN) {
    if (!children.includes(c)) errors.push(`sitemap.xml missing child: ${c}`);
  }

  for (const child of REQUIRED_CHILDREN) {
    const r = await get(child);
    const urls = locs(r.text);
    sitemapRows.push({ path: child, status: r.status, urls: urls.length });
    if (r.status !== 200) errors.push(`${child} not 200`);
    if (!/<urlset/.test(r.text)) errors.push(`${child} is not a <urlset>`);
    for (const loc of urls) {
      const path = loc.replace(BASE, "");
      for (const d of disallows) {
        if (d && path.startsWith(d))
          errors.push(`${child}: ${path} Disallowed by robots.txt (${d})`);
      }
    }
  }
}

async function auditPages() {
  for (const path of REP_PAGES) {
    const r = await get(path);
    const row = {
      path,
      status: r.status,
      canonical: null,
      canonicalOk: false,
      robots: null,
      robotsOk: false,
      jsonLd: 0,
      issues: [],
    };

    if (r.status !== 200) {
      row.issues.push(`status ${r.status}`);
      errors.push(`${path}: status ${r.status}`);
      pageRows.push(row);
      continue;
    }

    row.canonical = pickAttr(
      r.text,
      /<link[^>]+rel=["']canonical["'][^>]*>/i,
      "href",
    );
    const expected = `${BASE}${path}`;
    row.canonicalOk = row.canonical === expected;
    if (!row.canonical) {
      row.issues.push("missing canonical");
      errors.push(`${path}: missing canonical`);
    } else if (!row.canonicalOk) {
      row.issues.push(`canonical ${row.canonical} ≠ ${expected}`);
      errors.push(`${path}: canonical not self-referencing (${row.canonical})`);
    }

    const robotsMeta =
      pickAttr(
        r.text,
        /<meta[^>]+name=["']robots["'][^>]*>/i,
        "content",
      ) ?? "";
    row.robots = robotsMeta || "(none)";
    row.robotsOk = !/noindex/i.test(robotsMeta);
    if (!row.robotsOk) {
      row.issues.push(`robots=${robotsMeta}`);
      errors.push(`${path}: public page has noindex (${robotsMeta})`);
    }

    row.jsonLd = (
      r.text.match(/<script[^>]+application\/ld\+json[^>]*>/gi) ?? []
    ).length;
    if (row.jsonLd === 0) {
      row.issues.push("no JSON-LD");
      errors.push(`${path}: missing structured data`);
    }

    // Thin-page heuristic: < 600 bytes of visible body text.
    const body = r.text.replace(/<script[\s\S]*?<\/script>/gi, "").replace(/<[^>]+>/g, " ");
    if (body.replace(/\s+/g, " ").trim().length < 600) {
      thin.push(path);
      row.issues.push("thin content");
    }

    pageRows.push(row);
  }
}

function renderHtml() {
  const ok = (b) => (b ? "✅" : "❌");
  return `<!doctype html><meta charset="utf-8"><title>SEO Audit — ${BASE}</title>
<style>
body{font:14px/1.5 system-ui;background:#0b0b0d;color:#f5f5f7;padding:24px;max-width:1100px;margin:auto}
h1,h2{font-weight:700} h1{font-size:22px} h2{font-size:16px;margin-top:32px}
table{width:100%;border-collapse:collapse;margin-top:8px;font-size:13px}
th,td{padding:8px 10px;border-bottom:1px solid #2a2a2e;text-align:left;vertical-align:top}
th{color:#a1a1aa;font-weight:600;font-size:11px;text-transform:uppercase;letter-spacing:.08em}
.bad{color:#f87171}.ok{color:#34d399}.mono{font-family:ui-monospace,Menlo,monospace;font-size:12px}
.summary{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin-top:16px}
.card{border:1px solid #2a2a2e;border-radius:12px;padding:14px}
.card b{display:block;font-size:24px;margin-top:4px}
</style>
<h1>SEO Audit — ${BASE}</h1>
<div class="summary">
  <div class="card">Pages checked<b>${pageRows.length}</b></div>
  <div class="card">Sitemap groups<b>${sitemapRows.length}</b></div>
  <div class="card">Thin pages<b class="${thin.length ? "bad" : "ok"}">${thin.length}</b></div>
  <div class="card">Errors<b class="${errors.length ? "bad" : "ok"}">${errors.length}</b></div>
</div>

<h2>Sitemaps</h2>
<table><tr><th>Path</th><th>Status</th><th>URLs</th></tr>
${sitemapRows.map((s) => `<tr><td class="mono">${s.path}</td><td class="${s.status === 200 ? "ok" : "bad"}">${s.status}</td><td>${s.urls}</td></tr>`).join("")}
</table>

<h2>Pages</h2>
<table><tr><th>Path</th><th>Status</th><th>Canonical</th><th>Robots</th><th>JSON-LD</th><th>Issues</th></tr>
${pageRows
  .map(
    (p) => `<tr>
  <td class="mono">${p.path}</td>
  <td class="${p.status === 200 ? "ok" : "bad"}">${p.status}</td>
  <td>${ok(p.canonicalOk)} <span class="mono">${p.canonical ?? "—"}</span></td>
  <td>${ok(p.robotsOk)} <span class="mono">${p.robots}</span></td>
  <td>${ok(p.jsonLd > 0)} ${p.jsonLd}</td>
  <td class="${p.issues.length ? "bad" : "ok"}">${p.issues.join("; ") || "—"}</td>
</tr>`,
  )
  .join("")}
</table>

${errors.length ? `<h2>Errors</h2><ul class="bad">${errors.map((e) => `<li>${e}</li>`).join("")}</ul>` : ""}
${thin.length ? `<h2>Thin pages</h2><ul>${thin.map((t) => `<li class="mono">${t}</li>`).join("")}</ul>` : ""}
`;
}

async function main() {
  await auditSitemaps();
  await auditPages();

  const report = {
    base: BASE,
    generatedAt: new Date().toISOString(),
    sitemaps: sitemapRows,
    pages: pageRows,
    thin,
    errors,
  };
  mkdirSync("test-results", { recursive: true });
  writeFileSync(
    "test-results/seo-audit-report.json",
    JSON.stringify(report, null, 2),
  );
  writeFileSync("test-results/seo-audit-report.html", renderHtml());

  if (errors.length) {
    console.error(`SEO audit FAILED — ${errors.length} issue(s):`);
    for (const e of errors) console.error(" -", e);
    process.exit(1);
  }
  console.log(
    `SEO audit OK — ${pageRows.length} pages, ${sitemapRows.length} sitemaps`,
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
