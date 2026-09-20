#!/usr/bin/env node
/**
 * T-014-001 acceptance cross-check (spec-aware).
 *
 * For every task id named in reconciliation.md §1–§8, find the census line in the
 * SAME spec directory and assert the classification matches the ledger's section.
 * Ambiguous bare ids (T013, T005, ...) are resolved by spec, never by substring.
 */
import fs from "node:fs";
import path from "node:path";

const repo = path.resolve(import.meta.dirname, "..");
const REC = path.join(repo, "specs/014-final-public-release-closure/reconciliation.md");
const CEN = path.join(repo, "specs/014-final-public-release-closure/evidence/task-census.md");
const rec = fs.readFileSync(REC, "utf8");
const census = fs.readFileSync(CEN, "utf8");

/* ---- census rows: | Spec | File | Line | Classification | Src | Successor | Why | Task | ---- */
const censusRows = census
  .split(/\r?\n/)
  .filter((l) => /^\|\s*\S+\s*\|/.test(l) && !/^\|\s*Spec\s*\|/.test(l) && !/^\|\s*-/.test(l))
  .map((l) => {
    const c = l.split("|").map((s) => s.trim());
    return { spec: c[1], line: c[3], cls: c[4], src: c[5], text: c[8] ?? "" };
  })
  .filter((r) => /^(REAL_OPEN|STALE|SUPERSEDED|DUPLICATE|OWNER_GATED|EXTERNAL_GATED|POST_LAUNCH)/.test(r.cls));

/* ---- spec mapping ---- */
const specsDir = path.join(repo, "specs");
const SPEC_DIR = {};
for (const d of fs.readdirSync(specsDir)) {
  const m = d.match(/^(\d{3})-/);
  if (m) SPEC_DIR[m[1]] = d;
}
for (const d of ["admin-order-management", "club-page-rebuild", "tier-ranker", "supabase-env-hotfix",
  "store-inventory-reservation", "store-system-audit", "club-model", "store-completion",
  "store-launch-readiness", "one-link-product-importer"]) SPEC_DIR[d] = d;

/* ---- ledger §1–§8 ---- */
const SECTION_CLASS = { 1: "REAL_OPEN_LAUNCH_BLOCKER", 2: "REAL_OPEN_NONBLOCKING", 4: "STALE", 5: "SUPERSEDED", 6: "DUPLICATE", 7: "OWNER_GATED", 8: "POST_LAUNCH" };

function expandIds(cell, full) {
  const out = [];
  const c = cell.replace(/\(.*?\)/g, " ").replace(/<!--.*?-->/g, " ").trim();
  if (/^all\b/i.test(c)) return ["*ALL*"];
  for (const m of c.matchAll(/\b([A-Z]{1,2}-?[A-Z]?\d{2,4}[a-z]?)\s*[–—-]\s*([A-Z]?[A-Z]?-?\d{2,4}[a-z]?)/g)) {
    const pre = m[1].replace(/\d+[a-z]?$/, "");
    const n1 = parseInt(m[1].match(/(\d+)/)[1], 10), n2 = parseInt(m[2].match(/(\d+)/)[1], 10);
    if (Number.isFinite(n1) && Number.isFinite(n2) && n2 > n1 && n2 - n1 < 60) for (let i = n1; i <= n2; i++) out.push(pre + i);
  }
  for (const m of c.matchAll(/\b((?:S-[A-Z]\d{2}[a-z]?|T\d{3}[a-z]?|T\d{3}-\d{3}|C-\d{2}|T\d{2}[a-z]?))\b/g)) out.push(m[1]);
  const base = c.match(/\b(S-[A-Z]\d{2})\b/);
  const suf = full.match(/\(\+([a-z])[–-]([a-z])\)/);
  if (base && suf) for (let ch = suf[1].charCodeAt(0); ch <= suf[2].charCodeAt(0); ch++) out.push(base[1] + String.fromCharCode(ch));
  return [...new Set(out)];
}

const ledgerEntries = [];
const parts = rec.split(/^## /m);
for (const p of parts) {
  const num = parseInt(p.slice(0, 2), 10);
  if (!SECTION_CLASS[num]) continue;
  const extIdx = num === 7 ? p.indexOf("### EXTERNAL_GATED") : -1;
  for (const line of p.split(/\r?\n/)) {
    if (!line.trim().startsWith("|")) continue;
    const c = line.split("|").map((s) => s.trim());
    if (c.length < 4) continue;
    const specDir = SPEC_DIR[c[1]];
    if (!specDir || /^spec$/i.test(c[1]) || /^-+$/.test(c[1])) continue;
    let cls = SECTION_CLASS[num];
    if (num === 7 && extIdx > -1 && p.indexOf(line) > extIdx) cls = "EXTERNAL_GATED";
    for (const id of expandIds(c[2], line)) ledgerEntries.push({ specDir, id, cls, row: c[2] });
  }
}

/* ---- compare ---- */
const results = [];
let matched = 0;
const mismatches = [];
const notFound = [];

for (const [num, cls] of Object.entries(SECTION_CLASS)) {
  const entries = ledgerEntries.filter((e) => e.cls === cls || (num === "7" && (e.cls === "OWNER_GATED" || e.cls === "EXTERNAL_GATED")));
  const secEntries = ledgerEntries.filter((e) => {
    const p = parts.find((x) => x.startsWith(num + ". "));
    return p && p.includes(e.row);
  });
  const uniq = [...new Map(secEntries.map((e) => [`${e.specDir}::${e.id}`, e])).values()];
  let found = 0, miss = 0;
  for (const e of uniq) {
    const rows = censusRows.filter((r) => r.spec === e.specDir);
    const hit = rows.find((r) => r.text.includes(e.id));
    if (!hit) { miss++; notFound.push(`§${num} ${e.specDir} ${e.id}`); continue; }
    found++;
    if (hit.cls !== e.cls) mismatches.push(`§${num} ${e.specDir} ${e.id}: census=${hit.cls} ledger=${e.cls}`);
  }
  matched += found;
  results.push(`§${num}: ledger_ids=${uniq.length} found=${found} not_in_census=${miss}`);
}

console.log(results.join("\n"));
console.log(`\nTOTAL_LEDGER_IDS_MATCHED=${matched}`);
console.log(`CLASSIFICATION_MISMATCHES=${mismatches.length}`);
for (const m of mismatches.slice(0, 40)) console.log("  MISMATCH " + m);
if (notFound.length) {
  console.log(`NOT_IN_CENSUS=${notFound.length}`);
  for (const n of notFound.slice(0, 30)) console.log("  MISSING " + n);
}
