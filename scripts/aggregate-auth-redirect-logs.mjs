#!/usr/bin/env node
/**
 * Aggregates every `auth-redirect-log.json` Playwright test attachment
 * under `test-results/` into a single JSON + HTML report:
 *
 *   test-results/auth-redirect-aggregate.json
 *   test-results/auth-redirect-aggregate.html
 *
 * The HTML report includes:
 *   - A summary table of failing tests + entry counts.
 *   - One interactive Mermaid graph per failing test that visualizes
 *     the redirect chain as nodes (routes) + edges (source -> target).
 *     Mermaid is loaded from a CDN so the report renders standalone.
 *
 * When `GITHUB_ACTIONS=true`, the script also emits `::error file=...::`
 * annotations that link to the corresponding section in the aggregate
 * HTML via `#test-<index>` anchors, so the GitHub Actions UI surfaces a
 * direct link to each failing route's redirect chain.
 *
 * Usage:
 *   node scripts/aggregate-auth-redirect-logs.mjs [results-dir]
 */
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";

const root = process.argv[2] ?? "test-results";

if (!existsSync(root)) {
  console.warn(`[aggregate] ${root} not found — nothing to aggregate`);
  process.exit(0);
}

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

const esc = (s) =>
  String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");

// Sanitize a path / source string into a valid Mermaid node id.
const mmid = (s) =>
  "n_" + String(s ?? "").replace(/[^a-zA-Z0-9]/g, "_").slice(0, 40);

function mermaidFor(entries) {
  if (!Array.isArray(entries) || entries.length === 0) return "graph LR\n  empty[No entries]";
  const lines = ["graph LR"];
  const seen = new Set();
  const node = (label) => {
    const id = mmid(label);
    if (!seen.has(id)) {
      seen.add(id);
      lines.push(`  ${id}["${esc(label)}"]`);
    }
    return id;
  };
  for (const e of entries) {
    const from = node(e.pathname ?? "<ssr>");
    const to = node(e.target ?? "?");
    const label = [e.source, e.ctx?.reason].filter(Boolean).join(" / ");
    lines.push(`  ${from} -- "${esc(label || "redirect")}" --> ${to}`);
  }
  return lines.join("\n");
}

const htmlPath = join(root, "auth-redirect-aggregate.html");
const html = `<!doctype html>
<html><head><meta charset="utf-8"><title>Auth Redirect Aggregate</title>
<script type="module">
  import mermaid from "https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.esm.min.mjs";
  mermaid.initialize({ startOnLoad: true, theme: "default", securityLevel: "loose" });
</script>
<style>
  body { font: 14px/1.4 -apple-system, system-ui, sans-serif; margin: 24px; color: #111; }
  h1 { font-size: 20px; }
  h2 { font-size: 15px; margin-top: 28px; border-bottom: 1px solid #ddd; padding-bottom: 4px; }
  .meta { color: #666; font-size: 12px; margin-bottom: 18px; }
  table { border-collapse: collapse; width: 100%; font-size: 12px; margin-top: 6px; }
  th, td { border: 1px solid #e2e2e2; padding: 6px 8px; text-align: left; vertical-align: top; }
  th { background: #f7f7f7; }
  code { background: #f3f3f3; padding: 1px 4px; border-radius: 3px; }
  .source { color: #888; font-size: 11px; }
  .empty { color: #999; font-style: italic; }
  .toc { background: #fafafa; border: 1px solid #eee; padding: 10px 14px; border-radius: 4px; }
  .toc a { display: inline-block; margin-right: 12px; }
  .mermaid { background: #fcfcfc; border: 1px solid #eee; padding: 12px; border-radius: 4px; margin-top: 10px; }
  section { scroll-margin-top: 60px; }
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
    : `<div class="toc"><strong>Failing tests:</strong> ${reports
        .map((r, i) => `<a href="#test-${i}">${esc(r.test ?? "(unknown)")}</a>`)
        .join("")}</div>`
}
${reports
  .map(
    (r, i) => `
<section id="test-${i}">
<h2>${esc(r.test ?? "(unknown test)")}</h2>
<div class="source">${esc(r.source)} · status=${esc(r.status)} · url=${esc(r.url)}</div>
${
  Array.isArray(r.entries) && r.entries.length
    ? `<div class="mermaid">
${mermaidFor(r.entries)}
</div>
<table>
  <thead><tr><th>#</th><th>ts</th><th>pathname</th><th>source</th><th>target</th><th>ctx</th></tr></thead>
  <tbody>${r.entries
    .map(
      (e, j) =>
        `<tr><td>${j + 1}</td><td>${esc(e.ts)}</td><td><code>${esc(e.pathname)}</code></td><td>${esc(e.source)}</td><td><code>${esc(e.target)}</code></td><td><code>${esc(JSON.stringify(e.ctx ?? {}))}</code></td></tr>`,
    )
    .join("")}</tbody></table>`
    : '<p class="empty">No entries.</p>'
}
</section>`,
  )
  .join("\n")}
</body></html>`;
writeFileSync(htmlPath, html);

// GitHub Actions step annotations — one per failing test, linking to the
// HTML aggregate via #test-<index> anchor. The annotation `file` field
// points at the report so clicking it opens the right section.
if (process.env.GITHUB_ACTIONS === "true") {
  const repoUrl = process.env.GITHUB_SERVER_URL && process.env.GITHUB_REPOSITORY && process.env.GITHUB_RUN_ID
    ? `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}#artifacts`
    : null;
  reports.forEach((r, i) => {
    const anchor = `${htmlPath}#test-${i}`;
    const chain = Array.isArray(r.entries)
      ? r.entries.map((e) => `${e.pathname}->${e.target}`).join(" | ")
      : "(no entries)";
    const msg =
      `Admin redirect failure: ${r.test ?? "(unknown)"} — chain: ${chain}. ` +
      `See ${anchor}` +
      (repoUrl ? ` (download artifact: ${repoUrl})` : "");
    // file= path is relative to repo root; line=1 because the aggregate
    // is the canonical source the annotation links to.
    console.log(`::error file=${htmlPath},line=1::${msg.replaceAll("\n", " ")}`);
  });
}

console.log(
  `[aggregate] wrote ${jsonPath} and ${htmlPath} (${reports.length} failing tests, ${summary.totalEntries} entries)`,
);
