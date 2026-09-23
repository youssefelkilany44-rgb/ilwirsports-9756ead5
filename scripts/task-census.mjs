#!/usr/bin/env node
/**
 * T-014-001 — task-debt census generator (ledger-authoritative).
 *
 * reconciliation.md §9 instructs: run the census command, diff against §1–§8,
 * and "classify only the lines this ledger does not already name."
 * So: §1–§8 classifications are AUTHORITATIVE for the lines they name;
 * the §9 deterministic rules apply ONLY to the residue.
 *
 * Read-only. Writes specs/014-final-public-release-closure/evidence/task-census.md
 */
import fs from "node:fs";
import path from "node:path";

const repo = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(import.meta.dirname, "..");
const specsDir = path.join(repo, "specs");
const REC = path.join(repo, "specs/014-final-public-release-closure/reconciliation.md");

/* ---------- 1. collect unchecked boxes ---------- */
function collect(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (/^014-/.test(entry.name)) continue;
      collect(full, out);
    } else if (/^tasks.*\.md$/.test(entry.name)) out.push(full);
  }
  return out;
}
const files = fs.existsSync(specsDir) ? collect(specsDir) : [];
const rows = [];
for (const f of files) {
  const rel = path.relative(repo, f).split(path.sep).join("/");
  const spec = rel.split("/")[1] ?? "(root)";
  fs.readFileSync(f, "utf8").split(/\r?\n/).forEach((line, i) => {
    if (!/^\s*-\s*\[ \]/.test(line)) return;
    rows.push({ spec, file: rel, line: i + 1, text: line.replace(/^\s*-\s*\[ \]\s*/, "").trim() });
  });
}

/* ---------- 2. parse the ledger §1–§8 into (specDir, taskId) -> class ---------- */
// Negative-control friendly: a root with no reconciliation.md still produces a census,
// falling back to the §9 rules for every line rather than throwing.
const rec = fs.existsSync(REC) ? fs.readFileSync(REC, "utf8") : "";

/** spec number/slug as written in the ledger -> census directory name */
const SPEC_DIR = {};
for (const d of fs.readdirSync(specsDir)) {
  const m = d.match(/^(\d{3})-/);
  if (m) SPEC_DIR[m[1]] = d;
}
for (const d of ["admin-order-management", "club-page-rebuild", "tier-ranker", "supabase-env-hotfix",
  "store-inventory-reservation", "store-system-audit", "club-model", "store-completion",
  "store-launch-readiness", "one-link-product-importer"]) SPEC_DIR[d] = d;

const SECTION_CLASS = {
  1: "REAL_OPEN_LAUNCH_BLOCKER",
  2: "REAL_OPEN_NONBLOCKING",
  4: "STALE",
  5: "SUPERSEDED",
  6: "DUPLICATE",
  7: "OWNER_GATED", // §7 has both; refined by column below
  8: "POST_LAUNCH",
};

/** expand a task cell into concrete ids */
function expandIds(cell) {
  const out = [];
  const c = cell.replace(/\(.*?\)/g, " ").replace(/<!--.*?-->/g, " ").trim();
  if (/^all\b/i.test(c)) return ["*ALL*"];
  // ranges: T140–T145 or T091-T099. A tight hyphen (T003-034) is a SUB-TASK id,
  // not a range — expanding it invented T3..T34 and polluted the census.
  for (const m of c.matchAll(/\b([A-Z]{1,2}-?[A-Z]?\d{2,4}[a-z]?)\s*(?:[–—]|\s-\s)\s*([A-Z]?[A-Z]?-?\d{2,4}[a-z]?)/g)) {
    const a = m[1], b = m[2];
    const pre = a.replace(/\d+[a-z]?$/, "");
    const numA = a.match(/(\d+)/)[1];
    const width = numA.length; // preserve zero-padding: T091-T099 must yield T091..T099, not T91..T99
    const n1 = parseInt(numA, 10);
    const n2 = parseInt(b.match(/(\d+)/)[1], 10);
    if (Number.isFinite(n1) && Number.isFinite(n2) && n2 - n1 > 0 && n2 - n1 < 60) {
      for (let i = n1; i <= n2; i++) out.push(pre + String(i).padStart(width, "0"));
    }
  }
  // plain ids
  for (const m of c.matchAll(/\b((?:S-[A-Z]\d{2}[a-z]?|T\d{3}[a-z]?|T\d{3}-\d{3}|C-\d{2}|T\d{2}[a-z]?))\b/g)) out.push(m[1]);
  // (+a–f) style suffixes -> S-C02a..S-C02f
  const base = c.match(/\b(S-[A-Z]\d{2})\b/);
  const suf = cell.match(/\(\+([a-z])[–-]([a-z])\)/);
  if (base && suf) {
    for (let ch = suf[1].charCodeAt(0); ch <= suf[2].charCodeAt(0); ch++) out.push(base[1] + String.fromCharCode(ch));
  }
  return [...new Set(out)];
}

const ledger = []; // {specDir, id, cls, why}
const parts = rec.split(/^## /m);
for (const p of parts) {
  const num = parseInt(p.slice(0, 2), 10);
  if (!SECTION_CLASS[num]) continue;
  let cls = SECTION_CLASS[num];
  for (const line of p.split(/\r?\n/)) {
    if (!line.trim().startsWith("|")) continue;
    const cells = line.split("|").map((s) => s.trim());
    if (cells.length < 4) continue;
    const specCell = cells[1], taskCell = cells[2];
    if (/^spec$/i.test(specCell) || /^-+$/.test(specCell) || !specCell) continue;
    const specDir = SPEC_DIR[specCell];
    if (!specDir) continue;
    let c = cls;
    if (num === 7) c = /EXTERNAL_GATED/i.test(p) && /blocked by/i.test(line) ? "EXTERNAL_GATED" : "OWNER_GATED";
    const why = (cells[3] || "").replace(/\s+/g, " ").slice(0, 200);
    for (const id of expandIds(taskCell)) ledger.push({ specDir, id, cls: c, why });
  }
}

/** §7 split: rows under the EXTERNAL_GATED heading */
{
  const p7 = parts.find((p) => p.startsWith("7. OWNER_GATED"));
  if (p7) {
    const extIdx = p7.indexOf("### EXTERNAL_GATED");
    const owner = p7.slice(0, extIdx), ext = p7.slice(extIdx);
    for (const line of ext.split(/\r?\n/)) {
      if (!line.trim().startsWith("|")) continue;
      const cells = line.split("|").map((s) => s.trim());
      const specDir = SPEC_DIR[cells[1]];
      if (!specDir || /^spec$/i.test(cells[1]) || /^-+$/.test(cells[1])) continue;
      for (const id of expandIds(cells[2])) {
        const hit = ledger.find((l) => l.specDir === specDir && l.id === id);
        if (hit) hit.cls = "EXTERNAL_GATED";
        else ledger.push({ specDir, id, cls: "EXTERNAL_GATED", why: (cells[3] || "").slice(0, 200) });
      }
    }
  }
}

const ledgerIndex = new Map(); // `${specDir}::${id}` -> entry
for (const l of ledger) ledgerIndex.set(`${l.specDir}::${l.id}`, l);

/* ---------- 3. classify: ledger first, §9 for the residue ---------- */
function rules9(r) {
  const t = r.text, upper = t.toUpperCase();
  if (/\b[0-9a-f]{7,40}\b/.test(t) && /(baseline|worktree|reports|git log|pins|pin )/i.test(t))
    return ["STALE", "§9.1 pins a SHA/worktree/baseline that no longer exists", ""];
  if (/parent tracker/i.test(t)) return ["DUPLICATE", "§9.2 parent tracker whose children are closed", ""];
  if (/SUPERSEDED|landed in PR #8|delivered under T0/i.test(t))
    return ["SUPERSEDED", "§9.3 capability now exists in source under another name", (t.match(/T-014-\d{3}/) || [""])[0]];
  if (/\bOWNER\b|OWNER-GATED|OWNER GATED/.test(upper) || /Lovable Cloud SQL Editor|republish|sandbox keys|credentials|dashboard|real device|quiet.hours/i.test(t))
    return ["OWNER_GATED", "§9.4 requires production SQL, publish, provider credentials, or a device", ""];
  if (/deployed build identity|provider console|TestSprite|device push|EXTERNAL/i.test(t))
    return ["EXTERNAL_GATED", "§9.5 requires a capability the agent plane lacks", ""];
  if (/hitpay|webhook|payment|paid|checkout|refund|restock|reservation|\border\b|entitlement|gallery|\bmedia\b|\bCLS\b|zoom|six-width|seven-width/i.test(t))
    return ["REAL_OPEN_LAUNCH_BLOCKER", "§9.6 money path, deployed-build proof ladder, or flagship media", ""];
  if (/POST_LAUNCH|FUTURE_NON_LAUNCH/i.test(t) || /digital rail|free claim|importer|teams directory|tier-ranker/i.test(t))
    return ["POST_LAUNCH", "§9.7 annotated post-launch or deliberately deferred rail", ""];
  return ["REAL_OPEN_NONBLOCKING", "§9.8 otherwise open, non-blocking", ""];
}

const classified = rows.map((r) => {
  // find ledger entries for this row: match by specDir + an id present in the text
  const ids = [...r.text.matchAll(/\b((?:S-[A-Z]\d{2}[a-z]?|T\d{3}[a-z]?|T\d{3}-\d{3}|C-\d{2}|T\d{2}[a-z]?))\b/g)].map((m) => m[1]);
  let hit = null;
  for (const id of ids) {
    const e = ledgerIndex.get(`${r.spec}::${id}`);
    if (e) { hit = e; break; }
  }
  if (!hit) hit = ledgerIndex.get(`${r.spec}::*ALL*`);
  if (hit) return { ...r, cls: hit.cls, why: "reconciliation.md §1–§8 (ledger-authoritative)", succ: "", src: "LEDGER" };
  const [cls, why, succ] = rules9(r);
  return { ...r, cls, why, succ, src: "§9" };
});

/* ---------- 3. second pass: ledger entries with no unchecked checkbox ---------- */
/** A ledger entry can be absent from the checkbox census for three honest reasons:
 *   (a) the spec uses `## Txxx` heading-only task format (013) — still open;
 *   (b) the task is now `- [x]` checked in the body while a header table still says PENDING (009);
 *   (c) the task id genuinely no longer appears.
 *  All three are recorded, never silently dropped. */
const specFileCache = new Map();
function specFile(specDir) {
  if (specFileCache.has(specDir)) return specFileCache.get(specDir);
  const dir = path.join(specsDir, specDir);
  let txt = "";
  try {
    for (const f of fs.readdirSync(dir)) {
      if (/^tasks.*\.md$/.test(f)) txt += fs.readFileSync(path.join(dir, f), "utf8") + "\n";
    }
  } catch { /* spec dir may be parked/absent */ }
  specFileCache.set(specDir, txt);
  return txt;
}

const ledgerAbsent = [];
for (const [key, e] of ledgerIndex) {
  const [specDir, id] = key.split("::");
  if (id === "*ALL*") continue;
  const already = classified.some((c) => c.spec === specDir && c.text.includes(id));
  if (already) continue;
  const txt = specFile(specDir);
  const checkedRe = new RegExp(`^\\s*-\\s*\\[x\\][^\\n]*\\b${id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "im");
  const headingRe = new RegExp(`^##+\\s*\\**${id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "m");
  let state, note;
  if (checkedRe.test(txt)) { state = "CHECKED_IN_BODY"; note = "body checkbox is [x] while the ledger still lists it open — ledger/body contradiction, do not close from either side alone"; }
  else if (headingRe.test(txt)) { state = "HEADING_ONLY_OPEN"; note = "task uses `## <id>` heading format with no checkbox line — open per ledger, not captured by the checkbox census"; }
  else { state = "ABSENT"; note = "id not present as checkbox or heading in the spec's tasks files"; }
  ledgerAbsent.push({ spec: specDir, id, cls: e.cls, state, note, why: e.why });
}

/* ---------- 4. report ---------- */
const counts = {};
for (const c of classified) counts[c.cls] = (counts[c.cls] ?? 0) + 1;
const bySpec = {};
for (const c of classified) bySpec[c.spec] = (bySpec[c.spec] ?? 0) + 1;
const ledgerNamed = classified.filter((c) => c.src === "LEDGER").length;

const ORDER = ["REAL_OPEN_LAUNCH_BLOCKER", "REAL_OPEN_NONBLOCKING", "STALE", "SUPERSEDED",
  "DUPLICATE", "OWNER_GATED", "EXTERNAL_GATED", "POST_LAUNCH"];

let md = `# Task-debt census (T-014-001)

**Generated:** ${new Date().toISOString()}
**Source:** \`specs/**/tasks*.md\`, excluding \`specs/014-*\`
**Method:** the T-014-001 census command, then \`reconciliation.md\` §9's own instruction —
§1–§8 classifications are authoritative for the lines the ledger names; the §9 deterministic
rules (first match wins) classify only the residue.

**Total unchecked boxes: ${rows.length}** (acceptance floor ≥ 131)
**Ledger-classified lines: ${ledgerNamed}** · **§9-classified residue: ${rows.length - ledgerNamed}**

| Classification | Count |
|---|---:|
${ORDER.map((k) => `| ${k} | ${counts[k] ?? 0} |`).join("\n")}

## By spec

| Spec | Unchecked |
|---|---:|
${Object.entries(bySpec).sort((a, b) => b[1] - a[1]).map(([k, v]) => `| ${k} | ${v} |`).join("\n")}

## Full line-level census

| Spec | File | Line | Classification | Src | Successor | Why | Task |
|---|---|---|---:|---|---|---|---|
`;
for (const c of classified.sort((a, b) => ORDER.indexOf(a.cls) - ORDER.indexOf(b.cls) || a.spec.localeCompare(b.spec) || a.line - b.line)) {
  md += `| ${c.spec} | ${c.file.split("/").pop()} | ${c.line} | ${c.cls} | ${c.src} | ${c.succ || "—"} | ${c.why} | ${c.text.replace(/\|/g, "\\|").slice(0, 200)} |\n`;
}

/* ---- appendix: ledger entries with no unchecked checkbox ---- */
const absCounts = {};
for (const a of ledgerAbsent) absCounts[a.state] = (absCounts[a.state] ?? 0) + 1;
md += `
## Appendix — ledger entries not captured by the checkbox census

The census command only sees \`- [ ]\` lines. ${ledgerAbsent.length} ledger entries are absent from it.
They are recorded here rather than dropped, because a count that silently loses entries is the
defect this task exists to prevent.

| State | Count |
|---|---:|
${Object.entries(absCounts).sort((a, b) => b[1] - a[1]).map(([k, v]) => `| ${k} | ${v} |`).join("\n")}

| Spec | Task | Ledger class | State | Note |
|---|---|---|---|---|
${ledgerAbsent.sort((a, b) => a.state.localeCompare(b.state) || a.spec.localeCompare(b.spec)).map((a) => `| ${a.spec} | ${a.id} | ${a.cls} | ${a.state} | ${a.note} |`).join("\n")}
`;

const outDir = path.join(repo, "specs/014-final-public-release-closure/evidence");
if (fs.existsSync(path.join(repo, "specs/014-final-public-release-closure"))) {
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, "task-census.md"), md);
  console.log(`written: specs/014-final-public-release-closure/evidence/task-census.md`);
}

console.log(`TOTAL=${rows.length}`);
console.log(`LEDGER_CLASSIFIED=${ledgerNamed} RESIDUE=${rows.length - ledgerNamed}`);
console.log(JSON.stringify(counts, null, 2));
console.log(`LEDGER_ENTRIES_PARSED=${ledger.length}`);
console.log(`LEDGER_ABSENT_FROM_CHECKBOXES=${ledgerAbsent.length}`);
console.log(JSON.stringify(absCounts, null, 2));
