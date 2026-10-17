// Phase A analyzer for spec 021 v2. Read-only over repo; writes traceability.md + research/_analyze.json.
const fs = require("fs");
const path = require("path");
const ROOT = path.resolve(__dirname, "../../..");
const D = path.join(ROOT, "specs/021-trust-admin-mcp-closure");
const rd = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");
const spec = rd("specs/021-trust-admin-mcp-closure/spec.md");
const tasks = rd("specs/021-trust-admin-mcp-closure/tasks.md");
const plan = rd("specs/021-trust-admin-mcp-closure/plan.md");
const out = { findings: [] };
const F = (sev, id, msg) => out.findings.push({ sev, id, msg });

// 1. Spec FRs and task coverage
const specFRs = [...new Set([...spec.matchAll(/\*\*(FR-\d{3})\*\*/g)].map((m) => m[1]))];
out.specFRs = specFRs.length;
const taskBlocks = tasks.split(/\n(?=- \[ \] T\d{3})/).filter((b) => /^- \[ \] T\d{3}/.test(b));
out.tasks = taskBlocks.length;
const taskIds = taskBlocks.map((b) => b.match(/T\d{3}/)[0]);
const dup = taskIds.filter((t, i) => taskIds.indexOf(t) !== i);
if (dup.length) F("HIGH", "DUP-TASK", `duplicate task ids ${dup}`);
for (let i = 1; i <= taskIds.length; i++) { const want = `T${String(i).padStart(3, "0")}`; if (!taskIds.includes(want)) F("MEDIUM", "GAP-TASK", `missing ${want}`); }
const frToTasks = {};
for (const b of taskBlocks) {
  const id = b.match(/T\d{3}/)[0];
  const frLine = (b.match(/FR: ([^\n·]*)/) || [])[1] || "";
  for (const m of frLine.matchAll(/FR-(\d{3})(?:\.\.(\d{3}))?/g)) {
    const a = +m[1], z = m[2] ? +m[2] : a;
    for (let n = a; n <= z; n++) (frToTasks[`FR-${String(n).padStart(3, "0")}`] ||= new Set()).add(id);
  }
  // "FR: all" (baseline task) is deliberately NOT counted as coverage — it would mask real gaps.
}
const docFRs = ["FR-037", "FR-038", "FR-039"]; // delivered in Phase A as documents
const uncovered = specFRs.filter((fr) => !frToTasks[fr] && !docFRs.includes(fr));
if (uncovered.length) F("CRITICAL", "COVER-FR", `spec FRs with no task: ${uncovered.join(" ")}`);
out.frCoverage = `${specFRs.length - uncovered.length}/${specFRs.length}`;

// 2. Format check
const bad = tasks.split(/\r?\n/).filter((l) => /^- \[ \] T\d{3}/.test(l) && !/^- \[ \] T\d{3}( \[P\])?( \[US\d+\])? \S/.test(l));
if (bad.length) F("HIGH", "FORMAT", `${bad.length} malformed task lines`);

// 3. Paths cited in tasks exist (non-test, non-new)
const missing = [];
for (const b of taskBlocks) {
  for (const m of b.matchAll(/`((?:src|scripts|supabase|\.github)\/[^`\s]+?)`/g)) {
    let p = m[1].replace(/[:,].*$/, "").replace(/\s.*$/, "");
    if (/^src\/test\//.test(p) || /\*|\{|<|\[\.\]|\.\.\./.test(p)) continue;
    const ctx = b.slice(Math.max(0, m.index - 40), m.index + m[0].length + 25);
    if (/\(new\)|new tool|Create `|Create the|new\b/i.test(ctx) || /20261017/.test(p)) continue;
    if (!fs.existsSync(path.join(ROOT, p))) missing.push(`${b.match(/T\d{3}/)[0]} ${p}`);
  }
}
if (missing.length) F("HIGH", "PATH", `cited paths not found: ${missing.join("; ")}`);
out.missingPaths = missing;

// 4. PIP 021 items → referenced by a task
const items = JSON.parse(fs.readFileSync(path.join(D, "research/_pip-items.json"), "utf8"));
const in021 = items.filter((i) => /^021/.test(i.rel.replace(/\*/g, "").trim()));
const pipRefs = new Set();
for (const m of tasks.matchAll(/PIP: ([^\n]*)/g)) {
  for (const part of m[1].split(/,\s*/)) {
    const t = part.trim().replace(/`/g, "");
    let mm;
    if ((mm = t.match(/^(\d{2}):([A-Z]?\d+\.\d+)(?:[–-]([A-Z]?\d+\.\d+))?/))) {
      const [_, pip, a, z] = mm;
      if (!z) pipRefs.add(`${pip}:${a}`);
      else {
        const pre = a.replace(/\d.*$/, ""), [a1, a2] = a.slice(pre.length).split(".").map(Number), z2 = +z.split(".").pop();
        for (let k = a2; k <= z2; k++) pipRefs.add(`${pip}:${pre}${a1}.${k}`);
      }
    } else if ((mm = t.match(/^(\d{2})-(\d{2})$/))) pipRefs.add(`${mm[1]}:${mm[1]}-${mm[2]}`);
  }
}
const unrefd = in021.filter((i) => !pipRefs.has(i.id));
out.pip021 = in021.length;
out.pip021Referenced = in021.length - unrefd.length;
out.pipUnreferenced = unrefd.map((i) => `${i.id} ${i.work.slice(0, 50)} [${i.rel.slice(0, 30)}]`);

// 5. Ledger traceability (from _trace.json)
const tr = JSON.parse(fs.readFileSync(path.join(D, "research/_trace.json"), "utf8"));
out.ledger = { orlMissing: tr.orl.missing, reqMissing: tr.req.missing, olMissing: tr.ol.missing, phd5Missing: tr.phd5Missing };

// 6. Constitution / safety text checks
if (!/\*\*Never\*\*:[\s\S]{0,200}npm run typecheck/.test(tasks)) F("HIGH", "GATE", "tasks lack npm build/typecheck prohibition");
if (/useLocaleStore = createLocaleStore\(\)/.test(tasks) && !/Delete/.test(tasks)) F("CRITICAL", "I18N", "singleton not deleted");
if (!/OD-5/.test(tasks)) F("MEDIUM", "PRIV", "worship aggregate blocker not referenced in tasks");
for (const rule of ["HitPay stays sandbox", "lock_timeout"]) if (!plan.includes(rule) && !tasks.includes(rule)) F("MEDIUM", "RULE", `missing rule text: ${rule}`);
const vague = (spec.match(/\b(robust|intuitive|fast|seamless|user-friendly)\b/gi) || []);
if (vague.length) F("LOW", "VAGUE", `vague adjectives in spec: ${[...new Set(vague)].join(",")}`);

fs.writeFileSync(path.join(D, "research/_analyze.json"), JSON.stringify(out, null, 1));

// traceability.md
const prdFRs = JSON.parse(fs.readFileSync(path.join(D, "research/_fr-index.json"), "utf8"));
const prdToSpec = {};
// FR bullets can span several lines; take each block up to the next FR bullet / heading.
const frBlocks = spec.split(/\n(?=- \*\*FR-\d{3}\*\*|\*\*[A-Z][^*]+\*\*\s*$|#)/).filter((b) => /^- \*\*FR-\d{3}\*\*/.test(b));
const flat = frBlocks.map((b) => b.replace(/\s*\n\s*/g, " ")).join("\n");
for (const m of flat.matchAll(/\*\*(FR-\d{3})\*\*[^\n]*⇐ ([^\n]*)/g)) {
  for (const r of m[2].matchAll(/([A-Z]+)-FR-(\d{2})(?:\.\.(\d{2}))?/g)) {
    const a = +r[2], z = r[3] ? +r[3] : a;
    for (let n = a; n <= z; n++) (prdToSpec[`${r[1]}-FR-${String(n).padStart(2, "0")}`] ||= []).push(m[1]);
  }
  for (const r of m[2].matchAll(/;\s*([A-Z]+)-FR-((?:\d{2}(?:\.\.\d{2})?,?\s*)+)/g)) void r;
}
// FR-047 lists like "CLB-FR-01..07, 09, 10, 12"
const ver = (flat.match(/\*\*FR-047\*\*[^\n]*⇐ ([^\n]*)/) || [])[1] || "";
for (const grp of ver.split(";")) {
  const m = grp.trim().match(/^([A-Z]+)-FR-(.*)$/); if (!m) continue;
  for (const piece of m[2].split(/,\s*/)) {
    const r = piece.match(/(\d{2})(?:\.\.(\d{2}))?/); if (!r) continue;
    const a = +r[1], z = r[2] ? +r[2] : a;
    for (let n = a; n <= z; n++) (prdToSpec[`${m[1]}-FR-${String(n).padStart(2, "0")}`] ||= []).push("FR-047");
  }
}
const deferredText = (spec.split("### Out of scope")[1] || "").split("### Key Entities")[0];
const isDeferred = (id) => {
  const [p, , n] = id.split("-");
  for (const row of deferredText.split("\n")) {
    const m = row.match(new RegExp(`${p}-FR-([\\d., ]+?)\\s*\\|`)); if (!m) continue;
    for (const piece of m[1].split(/,\s*/)) { const r = piece.match(/(\d{2})(?:\.\.(\d{2}))?/); if (r && +n >= +r[1] && +n <= +(r[2] || r[1])) return true; }
  }
  return false;
};
let unmapped = [];
const rows = prdFRs.map((f) => {
  const s = [...new Set(prdToSpec[f.id] || [])];
  const d = isDeferred(f.id);
  if (!s.length && !d) unmapped.push(f.id);
  const t = [...new Set(s.flatMap((x) => [...(frToTasks[x] || [])]))].sort();
  return `| ${f.id} | ${f.pri} | ${s.join(", ") || (d ? "Deferred" : "**UNMAPPED**")} | ${t.join(", ") || (d ? "—" : "")} | ${f.src.replace(/\|/g, "/").slice(0, 60)} |`;
});
if (unmapped.length) F("CRITICAL", "COVER-PRD", `PRD FRs neither in spec nor deferred: ${unmapped.join(" ")}`);
out.prdUnmapped = unmapped;
const md = [
  "# Traceability — Spec 021 v2 (generated by research/_analyze.cjs; do not hand-edit)",
  "",
  `Generated ${new Date().toISOString()} · spec FRs ${specFRs.length} · tasks ${taskBlocks.length} · PRD FRs ${prdFRs.length} · PIP items in 021 ${in021.length} (referenced ${out.pip021Referenced})`,
  "",
  "## PRD FR → spec FR → tasks",
  "| PRD FR | Pri | Spec FR | Tasks | Ledger source |",
  "|---|---|---|---|---|",
  ...rows,
  "",
  "## Ledger IDs with no explicit PRD/PIP citation (disposition)",
  `- ORL: ${tr.orl.missing.join(", ") || "none"} — F8/F9 are DONE historical admin fixes (orders.payment_mode badge; meta_description coercion) → regression-covered by existing tests; no 021 work.`,
  `- REQ: ${tr.req.missing.join(", ")} — all marked DONE/HEALTHY/AUDITED/MONITORED in the master ledger; covered as **regression invariants** by FR-047 (SES-03/06/08, FLX-03, CLB-02), FR-046 (STR-09/17, PAY-02/03/05, NOT-03), plan Constitution XIV (UUX-02/03/04), plan risks (OPS/SEC), Spec Kit XI (PRC-03), SEO-03 PWA unchanged. Live re-proof belongs to Phase D lanes; none is a new 021 build item.`,
  `- OL (spec-020 frozen, all RUNTIME_GAP in legacy-dispositions.json): ${tr.ol.missing.join(", ")} — process/baseline/report rows (worktrees, baselines, CUJ scripting, CI-red investigation L058/L059, publish L191/L193). Disposition: L058/L059 → FR-035 (CI on main); L191/L193 → Phase C/D (owner Publish); rest → process obligations satisfied by Spec Kit chain + Phase D report format; no source work.`,
  `- PHD5: ${tr.phd5Missing.join(", ") || "none"} — PHD5-001 and PHD5-006 FIXED live 2026-10-16 (HANDOFF); regression only (existing tests leaderboards-quote-ssr-determinism, phd5-powerup-touch-target).`,
  "",
];
fs.writeFileSync(path.join(D, "traceability.md"), md.join("\n"));
console.log(JSON.stringify({ ...out, pipUnreferenced: out.pipUnreferenced.length + " (see _analyze.json)" }, null, 1));
