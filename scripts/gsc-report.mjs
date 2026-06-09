#!/usr/bin/env node
/**
 * Search Console ingestion — compares current vs previous index/excluded
 * counts per URL group (pages / clubs / sessions / blog) and emits a
 * markdown delta report.
 *
 * Requires gateway creds (set in CI):
 *   LOVABLE_API_KEY
 *   GOOGLE_SEARCH_CONSOLE_API_KEY
 *
 * Outputs:
 *   test-results/gsc-report.json — current snapshot + previous + deltas
 *   test-results/gsc-report.md   — human-readable summary
 *
 * The previous snapshot is read from artifacts/gsc-previous.json when
 * present (cached between CI runs via actions/cache).
 */
import { writeFileSync, mkdirSync, existsSync, readFileSync } from "node:fs";

const SITE = process.env.GSC_SITE_URL ?? "https://ilwirsports.app/";
const GATEWAY = "https://connector-gateway.lovable.dev/google_search_console";
const LK = process.env.LOVABLE_API_KEY;
const CK = process.env.GOOGLE_SEARCH_CONSOLE_API_KEY;

const GROUPS = {
  pages: (p) => !p.includes("/blog/") && !p.startsWith("/club/") && !p.startsWith("/session/"),
  blog: (p) => p.startsWith("/blog"),
  clubs: (p) => p.startsWith("/club/"),
  sessions: (p) => p.startsWith("/session/"),
};

async function gscFetch(path, body) {
  const r = await fetch(`${GATEWAY}${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${LK}`,
      "X-Connection-Api-Key": CK,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`GSC ${path} ${r.status}: ${await r.text()}`);
  return r.json();
}

async function fetchPerformance() {
  const today = new Date().toISOString().slice(0, 10);
  const start = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
  const data = await gscFetch(
    `/webmasters/v3/sites/${encodeURIComponent(SITE)}/searchAnalytics/query`,
    {
      startDate: start,
      endDate: today,
      dimensions: ["page"],
      rowLimit: 5000,
    },
  );
  return data.rows ?? [];
}

function bucket(rows) {
  const out = { pages: 0, blog: 0, clubs: 0, sessions: 0, other: 0, total: rows.length };
  for (const r of rows) {
    const u = new URL(r.keys[0]);
    let placed = false;
    for (const [k, fn] of Object.entries(GROUPS)) {
      if (fn(u.pathname)) {
        out[k]++;
        placed = true;
        break;
      }
    }
    if (!placed) out.other++;
  }
  return out;
}

function delta(curr, prev) {
  const d = {};
  for (const k of Object.keys(curr)) d[k] = curr[k] - (prev?.[k] ?? 0);
  return d;
}

function md(curr, prev, deltas) {
  const sign = (n) => (n > 0 ? `+${n}` : `${n}`);
  const rows = Object.keys(curr)
    .map((k) => `| ${k} | ${prev?.[k] ?? "—"} | ${curr[k]} | ${sign(deltas[k])} |`)
    .join("\n");
  return `# Search Console — indexable URL groups

Site: \`${SITE}\`
Window: last 7 days

| Group | Previous | Current | Δ |
|---|---:|---:|---:|
${rows}
`;
}

async function main() {
  mkdirSync("test-results", { recursive: true });
  mkdirSync("artifacts", { recursive: true });
  const prevPath = "artifacts/gsc-previous.json";
  const prev = existsSync(prevPath) ? JSON.parse(readFileSync(prevPath, "utf8")) : null;

  // Fallback mode: secrets missing → emit a report based on the cached snapshot
  // so CI still publishes a trend artifact instead of failing hard.
  if (!LK || !CK) {
    const msg =
      "Missing LOVABLE_API_KEY or GOOGLE_SEARCH_CONSOLE_API_KEY — emitting fallback report from cached snapshot.";
    console.warn(msg);
    const curr = prev ?? { pages: 0, blog: 0, clubs: 0, sessions: 0, other: 0, total: 0 };
    const deltas = delta(curr, prev ?? curr);
    writeFileSync(
      "test-results/gsc-report.json",
      JSON.stringify(
        { site: SITE, mode: "fallback", note: msg, current: curr, previous: prev, deltas },
        null,
        2,
      ),
    );
    writeFileSync(
      "test-results/gsc-report.md",
      `# Search Console — FALLBACK MODE\n\n_${msg}_\n\n${md(curr, prev, deltas)}`,
    );
    return; // exit 0
  }

  const rows = await fetchPerformance();
  const curr = bucket(rows);
  const deltas = delta(curr, prev);

  writeFileSync(
    "test-results/gsc-report.json",
    JSON.stringify({ site: SITE, mode: "live", current: curr, previous: prev, deltas }, null, 2),
  );
  writeFileSync("test-results/gsc-report.md", md(curr, prev, deltas));
  writeFileSync("artifacts/gsc-previous.json", JSON.stringify(curr));
  console.log("GSC report written", curr);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
