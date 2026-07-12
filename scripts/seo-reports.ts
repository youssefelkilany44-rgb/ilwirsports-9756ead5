#!/usr/bin/env bun
/**
 * Generate static HTML reports for thin pages and orphan hubs, side
 * by side with the JSON outputs the CI uploads as artifacts. Pure
 * static scan — no GSC, no network, runs in CI without secrets.
 *
 *   - reports/thin-pages-report.json / .html
 *   - reports/orphan-pages-report.json / .html
 */
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { SPORTS, COUNTRIES, sportHubPath, sportCityPath, citySlug } from "../src/lib/seo-taxonomy";

interface ThinRow {
  url: string;
  reason: string;
  severity: "WARNING" | "CRITICAL" | "BLOCKED";
}
interface OrphanRow {
  url: string;
  reason: string;
}

const OUT = "reports";
mkdirSync(OUT, { recursive: true });

// Generate hub URL universe from taxonomy.
const urls: string[] = [];
for (const s of SPORTS) {
  for (const c of COUNTRIES) {
    const sp = sportHubPath(s.slug, c.code);
    if (sp) urls.push(sp);
    for (const city of c.primaryCities) {
      const cp = sportCityPath(s.slug, city, c.code);
      if (cp) urls.push(cp);
    }
  }
}
void citySlug;

// Static thin/orphan signals — route file existence + minimum content gating in src.
const sportFile = existsSync("src/routes/sports.$sport.tsx")
  ? readFileSync("src/routes/sports.$sport.tsx", "utf-8")
  : "";
const cityFile = existsSync("src/routes/sports.$sport.$city.tsx")
  ? readFileSync("src/routes/sports.$sport.$city.tsx", "utf-8")
  : "";
const gated = sportFile.includes("throw notFound()") && cityFile.includes("throw notFound()");

const thin: ThinRow[] = [];
const orphan: OrphanRow[] = [];

if (!gated) {
  thin.push({
    url: "/sports/$sport",
    reason: "hub route missing content gate",
    severity: "BLOCKED",
  });
  thin.push({
    url: "/sports/$sport/$city",
    reason: "hub route missing content gate",
    severity: "BLOCKED",
  });
}

// Anything in the universe with a stub legacy path that no longer routes anywhere → orphan candidate.
for (const u of urls) {
  if (u.startsWith("/sports/")) continue; // gated dynamic route covers these
  // Legacy flat slug — only safe if explicitly enumerated in sitemap-static.
  orphan.push({ url: u, reason: "legacy flat slug — confirm sitemap entry exists" });
}

writeFileSync(
  `${OUT}/thin-pages-report.json`,
  JSON.stringify({ generatedAt: new Date().toISOString(), thin }, null, 2),
);
writeFileSync(
  `${OUT}/orphan-pages-report.json`,
  JSON.stringify({ generatedAt: new Date().toISOString(), orphan }, null, 2),
);

const html = (title: string, rows: Array<Record<string, string>>) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${title}</title>
<style>body{font:14px/1.5 system-ui;margin:24px;background:#0b0b0b;color:#eee}
h1{font-size:20px}table{border-collapse:collapse;width:100%}th,td{border-bottom:1px solid #333;padding:6px 10px;text-align:left}
th{background:#1a1a1a}.WARNING{color:#f59e0b}.CRITICAL{color:#f87171}.BLOCKED{color:#ef4444;font-weight:700}
.meta{color:#888;margin-bottom:16px}</style></head>
<body><h1>${title}</h1>
<p class="meta">Generated ${new Date().toISOString()} · ${rows.length} entries</p>
${
  rows.length === 0
    ? "<p>None detected.</p>"
    : `<table><thead><tr>${Object.keys(rows[0])
        .map((k) => `<th>${k}</th>`)
        .join("")}</tr></thead>
<tbody>${rows
        .map(
          (r) =>
            `<tr>${Object.entries(r)
              .map(([k, v]) => `<td class="${k === "severity" ? v : ""}">${v}</td>`)
              .join("")}</tr>`,
        )
        .join("")}</tbody></table>`
}
</body></html>`;

writeFileSync(
  `${OUT}/thin-pages-report.html`,
  html("Thin Pages Report", thin as unknown as Array<Record<string, string>>),
);
writeFileSync(
  `${OUT}/orphan-pages-report.html`,
  html("Orphan Pages Report", orphan as unknown as Array<Record<string, string>>),
);

console.log(`Reports written to ${OUT}/`);
console.log(`Thin: ${thin.length} · Orphan: ${orphan.length}`);
if (thin.some((t) => t.severity === "BLOCKED")) {
  console.error("BLOCKED severity thin pages — failing CI");
  process.exit(1);
}
