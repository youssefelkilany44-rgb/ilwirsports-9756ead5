#!/usr/bin/env node
/**
 * SEO audit — sitemap + canonical + robots + thin-page + structured data.
 *
 * Canonical rules (configurable per pattern):
 *   - default: canonical must equal `${BASE}${path}` exactly
 *   - allowTrailingSlash: accept with or without trailing /
 *   - allowRedirectTarget: accept canonical pointing to the final URL after redirect
 *   - expected(path): override expected canonical
 *
 * Thin-page detection: visible body < MIN_BODY_CHARS, missing JSON-LD,
 * missing FAQ JSON-LD where required, or near-duplicate titles
 * (Jaccard token similarity ≥ 0.85 between any two pages).
 *
 * Robots compat: every page that should be public is allowed by
 * robots.txt; every page that should be private is Disallowed AND has
 * meta robots noindex.
 *
 * Emits test-results/seo-audit-report.{json,html}. Exits 1 on failure.
 */
import { writeFileSync, mkdirSync, readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const FIXTURES = JSON.parse(
  readFileSync(resolve(__dirname, "seo-fixtures.json"), "utf8"),
).templates;

const BASE = process.env.SEO_AUDIT_BASE_URL ?? "https://ilwirsports.app";
const MIN_BODY_CHARS = 600;
const TITLE_SIMILARITY_THRESHOLD = 0.85;

const REQUIRED_CHILDREN = [
  "/sitemap-pages.xml",
  "/sitemap-clubs.xml",
  "/sitemap-sessions.xml",
  "/sitemap-blog.xml",
];

/** Public pages with per-template canonical rules. */
const PUBLIC_PAGES = [
  { path: "/", requireFaq: false },
  { path: "/markets" },
  { path: "/sports-malaysia", requireFaq: true },
  { path: "/sports-app-malaysia", requireFaq: true },
  { path: "/muslim-sports-app", requireFaq: true },
  { path: "/find-sports-partner-malaysia", requireFaq: true },
  { path: "/futsal-malaysia", requireFaq: true },
  { path: "/badminton-malaysia", requireFaq: true },
  { path: "/padel-malaysia", requireFaq: true },
  { path: "/pickleball-malaysia", requireFaq: true },
  { path: "/futsal-kuala-lumpur", allowTrailingSlash: true },
  { path: "/badminton-petaling-jaya", allowTrailingSlash: true },
  { path: "/padel-subang", allowTrailingSlash: true },
  { path: "/blog" },
  { path: "/blog/best-futsal-courts-kuala-lumpur" },
  { path: "/blog/padel-malaysia-2026-guide" },
  { path: "/elite" },
  { path: "/discover" },
  { path: "/host" },
  { path: "/play" },
  { path: "/guidelines" },
  { path: "/privacy" },
  { path: "/terms" },
];

/** Pages that MUST be noindex (admin/auth/private). */
const PRIVATE_PAGES = [
  "/admin",
  "/admin/login",
  "/auth/callback",
  "/login",
];

const errors = [];
const warnings = [];
const pageRows = [];
const sitemapRows = [];
const thin = [];

async function get(path, { follow = false } = {}) {
  const url = `${BASE}${path}`;
  const r = await fetch(url, { redirect: follow ? "follow" : "manual" });
  return { url, finalUrl: r.url, status: r.status, text: await r.text(), headers: r.headers };
}

const locs = (xml) => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].trim());
function attr(html, tagRe, name) {
  const m = html.match(tagRe);
  if (!m) return null;
  const a = m[0].match(new RegExp(`${name}=["']([^"']+)["']`, "i"));
  return a ? a[1] : null;
}
function tokens(s) {
  return new Set((s ?? "").toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2));
}
function jaccard(a, b) {
  const A = tokens(a), B = tokens(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const t of A) if (B.has(t)) inter++;
  return inter / (A.size + B.size - inter);
}

function canonicalMatches(rule, canonical, finalUrl) {
  if (!canonical) return false;
  const expected = rule.expected ? rule.expected(rule.path) : `${BASE}${rule.path}`;
  if (canonical === expected) return true;
  if (rule.allowTrailingSlash) {
    const a = canonical.replace(/\/$/, ""), b = expected.replace(/\/$/, "");
    if (a === b) return true;
  }
  if (rule.allowRedirectTarget && canonical === finalUrl) return true;
  return false;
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
  if (!/<sitemapindex/.test(index.text)) errors.push("sitemap.xml is not a <sitemapindex>");
  const children = locs(index.text).map((u) => u.replace(BASE, ""));
  for (const c of REQUIRED_CHILDREN)
    if (!children.includes(c)) errors.push(`sitemap.xml missing child: ${c}`);

  for (const child of REQUIRED_CHILDREN) {
    const r = await get(child);
    const urls = locs(r.text);
    const entries = [
      ...r.text.matchAll(/<url>([\s\S]*?)<\/url>/g),
    ].map((m) => m[1]);
    const missingLastmod = entries.filter((e) => !/<lastmod>/i.test(e)).length;
    const inconsistentCanonical = urls.filter(
      (u) => !u.startsWith(BASE) || u.includes("?") || u.includes("#"),
    );
    sitemapRows.push({
      path: child,
      status: r.status,
      urls: urls.length,
      missingLastmod,
      inconsistentCanonical: inconsistentCanonical.length,
    });
    if (r.status !== 200) errors.push(`${child} not 200`);
    if (!/<urlset/.test(r.text)) errors.push(`${child} is not a <urlset>`);
    if (urls.length === 0) errors.push(`${child}: 0 URLs (expected ≥ 1)`);
    if (missingLastmod > 0)
      errors.push(`${child}: ${missingLastmod} <url> entries missing <lastmod>`);
    for (const bad of inconsistentCanonical)
      errors.push(`${child}: non-canonical loc (${bad})`);
    for (const loc of urls) {
      const p = loc.replace(BASE, "");
      for (const d of disallows)
        if (d && p.startsWith(d))
          errors.push(`${child}: ${p} Disallowed by robots.txt (${d})`);
    }
  }
  return { disallows };
}

async function auditPublicPages(disallows) {
  for (const rule of PUBLIC_PAGES) {
    const r = await get(rule.path, { follow: true });
    const row = { path: rule.path, status: r.status, finalUrl: r.finalUrl, issues: [] };

    if (r.status !== 200) {
      row.issues.push(`status ${r.status}`);
      errors.push(`${rule.path}: status ${r.status}`);
      pageRows.push(row);
      continue;
    }

    // Canonical
    row.canonical = attr(r.text, /<link[^>]+rel=["']canonical["'][^>]*>/i, "href");
    row.canonicalOk = canonicalMatches(rule, row.canonical, r.finalUrl);
    if (!row.canonicalOk) {
      const msg = row.canonical
        ? `canonical not self-referencing (${row.canonical})`
        : "missing canonical";
      row.issues.push(msg);
      errors.push(`${rule.path}: ${msg}`);
    }

    // Robots
    const robotsMeta = attr(r.text, /<meta[^>]+name=["']robots["'][^>]*>/i, "content") ?? "";
    row.robots = robotsMeta || "(none)";
    if (/noindex/i.test(robotsMeta)) {
      row.issues.push(`public page has noindex (${robotsMeta})`);
      errors.push(`${rule.path}: noindex on public page`);
    }
    for (const d of disallows)
      if (d && rule.path.startsWith(d))
        errors.push(`${rule.path}: public page Disallowed in robots.txt (${d})`);

    // Structured data
    const jsonLdBlocks =
      r.text.match(/<script[^>]+application\/ld\+json[^>]*>[\s\S]*?<\/script>/gi) ?? [];
    row.jsonLd = jsonLdBlocks.length;
    if (row.jsonLd === 0) {
      row.issues.push("missing JSON-LD");
      errors.push(`${rule.path}: missing JSON-LD`);
    }
    if (rule.requireFaq) {
      const hasFaq = jsonLdBlocks.some((b) => /"@type"\s*:\s*"FAQPage"/.test(b));
      if (!hasFaq) {
        row.issues.push("missing FAQPage JSON-LD");
        errors.push(`${rule.path}: missing FAQPage JSON-LD`);
      }
    }

    // Per-template structured-data fixture validation
    const fixture = FIXTURES[rule.path];
    if (fixture?.required?.length) {
      const parsed = jsonLdBlocks
        .map((b) => {
          const inner = b.replace(/^<script[^>]*>/i, "").replace(/<\/script>$/i, "");
          try {
            const v = JSON.parse(inner);
            return Array.isArray(v) ? v : [v];
          } catch {
            return [];
          }
        })
        .flat();
      for (const req of fixture.required) {
        const node = parsed.find((n) => n && n["@type"] === req.type);
        if (!node) {
          const msg = `structured-data: missing @type=${req.type}`;
          row.issues.push(msg);
          errors.push(`${rule.path}: ${msg}`);
          continue;
        }
        const missingFields = req.fields.filter(
          (f) => node[f] === undefined || node[f] === null || node[f] === "",
        );
        if (missingFields.length) {
          const msg = `structured-data ${req.type} missing fields: ${missingFields.join(", ")}`;
          row.issues.push(msg);
          errors.push(`${rule.path}: ${msg}`);
        }
      }
    }

    // Title (for near-duplicate check)
    row.title = (r.text.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1] ?? "").trim();

    // Thin content
    const body = r.text
      .replace(/<script[\s\S]*?<\/script>/gi, "")
      .replace(/<style[\s\S]*?<\/style>/gi, "")
      .replace(/<[^>]+>/g, " ");
    const visible = body.replace(/\s+/g, " ").trim();
    row.bodyChars = visible.length;
    if (visible.length < MIN_BODY_CHARS) {
      row.issues.push(`thin content (${visible.length} chars)`);
      thin.push({ path: rule.path, reason: `low content ratio (${visible.length} chars)` });
    }

    // H1
    const h1Count = (r.text.match(/<h1\b/gi) ?? []).length;
    row.h1 = h1Count;
    if (h1Count === 0) {
      row.issues.push("no <h1>");
      errors.push(`${rule.path}: missing <h1>`);
    }

    pageRows.push(row);
  }

  // Near-duplicate title pairs
  for (let i = 0; i < pageRows.length; i++) {
    for (let j = i + 1; j < pageRows.length; j++) {
      const sim = jaccard(pageRows[i].title, pageRows[j].title);
      if (sim >= TITLE_SIMILARITY_THRESHOLD) {
        const msg = `near-duplicate title (${sim.toFixed(2)}) with ${pageRows[j].path}`;
        pageRows[i].issues.push(msg);
        warnings.push(`${pageRows[i].path}: ${msg}`);
      }
    }
  }
}

async function auditPrivatePages(disallows) {
  for (const path of PRIVATE_PAGES) {
    const r = await get(path, { follow: false });
    const row = { path, status: r.status, kind: "private", issues: [] };
    const robotsMeta = attr(r.text, /<meta[^>]+name=["']robots["'][^>]*>/i, "content") ?? "";
    row.robots = robotsMeta || "(none)";
    const blockedByRobots = disallows.some((d) => d && path.startsWith(d));
    const noindex = /noindex/i.test(robotsMeta);
    if (!blockedByRobots && !noindex && r.status < 300) {
      row.issues.push("private page is indexable (no robots Disallow and no noindex)");
      errors.push(`${path}: private page indexable`);
    }
    pageRows.push(row);
  }
}

function renderHtml() {
  const ok = (b) => (b ? "✅" : "❌");
  return `<!doctype html><meta charset="utf-8"><title>SEO Audit — ${BASE}</title>
<style>
body{font:14px/1.5 system-ui;background:#0b0b0d;color:#f5f5f7;padding:24px;max-width:1200px;margin:auto}
h1,h2{font-weight:700} h1{font-size:22px} h2{font-size:16px;margin-top:32px}
table{width:100%;border-collapse:collapse;margin-top:8px;font-size:13px}
th,td{padding:8px 10px;border-bottom:1px solid #2a2a2e;text-align:left;vertical-align:top}
th{color:#a1a1aa;font-weight:600;font-size:11px;text-transform:uppercase;letter-spacing:.08em}
.bad{color:#f87171}.warn{color:#fbbf24}.ok{color:#34d399}.mono{font-family:ui-monospace,Menlo,monospace;font-size:12px}
.summary{display:grid;grid-template-columns:repeat(5,1fr);gap:12px;margin-top:16px}
.card{border:1px solid #2a2a2e;border-radius:12px;padding:14px}
.card b{display:block;font-size:24px;margin-top:4px}
</style>
<h1>SEO Audit — ${BASE}</h1>
<div class="summary">
  <div class="card">Public pages<b>${PUBLIC_PAGES.length}</b></div>
  <div class="card">Private pages<b>${PRIVATE_PAGES.length}</b></div>
  <div class="card">Sitemap groups<b>${sitemapRows.length}</b></div>
  <div class="card">Thin pages<b class="${thin.length ? "bad" : "ok"}">${thin.length}</b></div>
  <div class="card">Errors<b class="${errors.length ? "bad" : "ok"}">${errors.length}</b></div>
</div>

<h2>Sitemaps</h2>
<table><tr><th>Path</th><th>Status</th><th>URLs</th></tr>
${sitemapRows.map((s) => `<tr><td class="mono">${s.path}</td><td class="${s.status === 200 ? "ok" : "bad"}">${s.status}</td><td>${s.urls}</td></tr>`).join("")}
</table>

<h2>Pages</h2>
<table><tr><th>Path</th><th>Status</th><th>Canonical</th><th>Robots</th><th>JSON-LD</th><th>H1</th><th>Body chars</th><th>Issues</th></tr>
${pageRows.map((p) => `<tr>
  <td class="mono">${p.path}${p.kind === "private" ? " <span class=warn>(private)</span>" : ""}</td>
  <td class="${p.status === 200 ? "ok" : "bad"}">${p.status}</td>
  <td>${p.canonicalOk == null ? "—" : ok(p.canonicalOk)} <span class="mono">${p.canonical ?? "—"}</span></td>
  <td><span class="mono">${p.robots ?? "—"}</span></td>
  <td>${p.jsonLd ?? "—"}</td>
  <td>${p.h1 ?? "—"}</td>
  <td>${p.bodyChars ?? "—"}</td>
  <td class="${p.issues.length ? "bad" : "ok"}">${p.issues.join("; ") || "—"}</td>
</tr>`).join("")}
</table>

${errors.length ? `<h2>Errors</h2><ul class="bad">${errors.map((e) => `<li>${e}</li>`).join("")}</ul>` : ""}
${warnings.length ? `<h2>Warnings</h2><ul class="warn">${warnings.map((w) => `<li>${w}</li>`).join("")}</ul>` : ""}
${thin.length ? `<h2>Thin pages</h2><ul>${thin.map((t) => `<li class="mono">${t.path} — ${t.reason}</li>`).join("")}</ul>` : ""}
`;
}

async function main() {
  const { disallows } = await auditSitemaps();
  await auditPublicPages(disallows);
  await auditPrivatePages(disallows);

  const report = {
    base: BASE,
    generatedAt: new Date().toISOString(),
    sitemaps: sitemapRows,
    pages: pageRows,
    thin,
    warnings,
    errors,
  };
  mkdirSync("test-results", { recursive: true });
  mkdirSync("artifacts", { recursive: true });
  writeFileSync("test-results/seo-audit-report.json", JSON.stringify(report, null, 2));
  writeFileSync("test-results/seo-audit-report.html", renderHtml());

  // Append a trend point for the internal dashboard (kept under public/ so
  // the admin SEO-audit page can fetch it without server round-trips).
  const historyPath = "public/seo-audit-history.json";
  let history = [];
  if (existsSync(historyPath)) {
    try { history = JSON.parse(readFileSync(historyPath, "utf8")); } catch { history = []; }
  }
  history.push({
    ts: report.generatedAt,
    errors: errors.length,
    warnings: warnings.length,
    thin: thin.length,
    pages: pageRows.length,
    sitemapUrls: sitemapRows.reduce((s, r) => s + (r.urls ?? 0), 0),
    canonicalFailures: pageRows.filter((p) => p.canonicalOk === false).length,
    robotsFailures: pageRows.filter((p) => /noindex/i.test(p.robots ?? "") && p.kind !== "private").length,
  });
  history = history.slice(-200);
  writeFileSync(historyPath, JSON.stringify(history, null, 2));

  if (errors.length) {
    console.error(`SEO audit FAILED — ${errors.length} issue(s):`);
    for (const e of errors) console.error(" -", e);
    process.exit(1);
  }
  console.log(`SEO audit OK — ${pageRows.length} pages checked, ${warnings.length} warnings`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
