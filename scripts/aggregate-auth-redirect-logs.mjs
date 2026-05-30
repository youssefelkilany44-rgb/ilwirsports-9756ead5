#!/usr/bin/env node
/**
 * Aggregates every `auth-redirect-log.json` Playwright test attachment
 * under `test-results/` into a single JSON + HTML report:
 *
 *   test-results/auth-redirect-aggregate.json
 *   test-results/auth-redirect-aggregate.html
 *
 * The CI workflow uploads these alongside the raw artifacts so a
 * regression can be reviewed without expanding each individual test
 * folder.
 *
 * Usage:
 *   node scripts/aggregate-auth-redirect-logs.mjs [results-dir]
 *
 * Default results-dir is `test-results`.
 */
import { readdirSync, readFileSync, statSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join } from "node:path";

const root = process.argv[2] ?? "test-results";

if (!existsSync(root)) {
  console.warn(`[aggregate] ${root} not found — nothing to aggregate`);
  process.exit(0);
}

/** Recursively find all auth-redirect-log.json files. */
function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const s = statSync(full);
    if (s.isDirectory()) out.push(...walk(full));
    else if (name === "auth-redirect-log.json") out.push(full);
  }
  return out;
}

const files = walk(root);
const reports = [];
for (const f of files) {
  try {
    const raw = readFileSync(f, "utf8");
    const parsed = JSON.parse(raw);
    reports.push({ source: f, ...parsed });
  } catch (e) {
    reports.push({ source: f, error: String(e) });
  }
}

const summary = {
  generatedAt: new Date().toISOString(),
  totalFailedTests: reports.length,
  totalEntries: reports.reduce(
    (n, r) => n + (Array.isArray(r.entries) ? r.entries.length : 0),
    0,
  ),
  reports,
};

mkdirSync(root, { recursive: true });
const jsonPath = join(root, "auth-redirect-aggregate.json");
writeFileSync(jsonPath, JSON.stringify(summary, null, 2));

const htmlPath = join(root, "auth-redirect-aggregate.html");
const esc = (s) =>
  String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
const html = `<!doctype html>
<html><head><meta charset="utf-8"><title>Auth Redirect Aggregate</title>
<style>
  body { font: 14px/1.4 -apple-system, system-ui, sans-serif; margin: 24px; color: #111; }
  h1 { font-size: 20px; }
  h2 { font-size: 15px; margin-top: 28px; border-bottom: 1px solid #ddd; padding-bottom: 4px; }
  .meta { color: #666; font-size: 12px; margin-bottom: 18px; }
  table { border-collapse: collapse; width: 100%; font-size: 12px; }
  th, td { border: 1px solid #e2e2e2; padding: 6px 8px; text-align: left; vertical-align: top; }
  th { background: #f7f7f7; }
  code { background: #f3f3f3; padding: 1px 4px; border-radius: 3px; }
  .source { color: #888; font-size: 11px; }
  .empty { color: #999; font-style: italic; }
</style></head><body>
<h1>Auth Redirect Aggregate Report</h1>
<div class="meta">
  Generated ${esc(summary.generatedAt)} ·
  ${summary.totalFailedTests} failing tests with redirect logs ·
  ${summary.totalEntries} total redirect entries
</div>
${
  reports.length === 0
    ? '<p class="empty">No auth-redirect-log.json attachments found. All tests passed (or none ran).</p>'
    : reports
        .map(
          (r) => `
<h2>${esc(r.test ?? "(unknown test)")}</h2>
<div class="source">${esc(r.source)} · status=${esc(r.status)} · url=${esc(r.url)}</div>
${
  Array.isArray(r.entries) && r.entries.length
    ? `<table>
  <thead><tr><th>#</th><th>ts</th><th>pathname</th><th>source</th><th>target</th><th>ctx</th></tr></thead>
  <tbody>${r.entries
    .map(
      (e, i) =>
        `<tr><td>${i + 1}</td><td>${esc(e.ts)}</td><td><code>${esc(e.pathname)}</code></td><td>${esc(e.source)}</td><td><code>${esc(e.target)}</code></td><td><code>${esc(JSON.stringify(e.ctx ?? {}))}</code></td></tr>`,
    )
    .join("")}</tbody></table>`
    : '<p class="empty">No entries.</p>'
}`,
        )
        .join("\n")
}
</body></html>`;
writeFileSync(htmlPath, html);

console.log(
  `[aggregate] wrote ${jsonPath} and ${htmlPath} (${reports.length} failing tests, ${summary.totalEntries} entries)`,
);
