// Phase A helper: index PIP work items and check ledger traceability across PRDs/PIPs.
// Read-only over repo docs; writes only research/_pip-items.json and research/_trace.json.
const fs = require("fs");
const path = require("path");
const ROOT = path.resolve(__dirname, "../../..");
const D = path.join(ROOT, "specs/021-trust-admin-mcp-closure");
const rd = (p) => fs.readFileSync(p, "utf8");

const items = [];
for (const f of fs.readdirSync(path.join(D, "pips")).sort()) {
  let ph = "", rel = "";
  const lines = rd(path.join(D, "pips", f)).split(/\r?\n/);
  const phaseRel = {}; // from §0 summary: | P1 | goal | FRs | Release | exit | gate |
  for (const l of lines) {
    const c = l.split("|").map((s) => s.trim());
    if (/^P\d+$/.test(c[1] || "") && c.length >= 7) phaseRel[c[1]] = { goal: c[2], frs: c[3], rel: c[4] };
  }
  for (const l of lines) {
    let m;
    if ((m = l.match(/^### Phase (P\d+)\s*[—-]\s*(.*)/))) { ph = `${m[1]} ${m[2]}`; rel = (phaseRel[m[1]] || {}).rel || ""; continue; }
    const c = l.split("|").map((s) => s.trim());
    if (ph && c.length >= 8 && !/^P\d+$/.test(c[1]) && /^(\d{2}-\d{2}[a-z]?|[A-Z]{0,4}\d+\.\d+[a-z]?|[A-Z]{1,4}-?\d+(\.\d+)?)$/.test(c[1]) && !/^-+$/.test(c[2]))
      items.push({ pip: f, ph, rel, id: `${f.slice(0, 2)}:${c[1]}`, work: c[2], files: c[3], shape: c[4], test: c[5], skill: c[6] });
  }
}
// File existence check for every non-proposed repo path cited by a work item.
const missingPaths = [];
for (const it of items) {
  for (const seg of it.files.split(/[;,]/).map((s) => s.trim().replace(/`/g, ""))) {
    if (!seg || /propos|new\b|\(new\)/i.test(seg)) continue;
    const p = seg.split(/\s/)[0];
    if (!/^(src|supabase|scripts|\.github|specs|public|e2e)\//.test(p)) continue;
    if (/[*{}]/.test(p)) continue;
    if (/^src\/test\//.test(p)) continue; // new RED/GREEN test files are expected not to exist yet
    if (!fs.existsSync(path.join(ROOT, p))) missingPaths.push(`${it.id} ${p}`);
  }
}
fs.writeFileSync(path.join(D, "research/_pip-items.json"), JSON.stringify(items, null, 1));

const corpus = ["prds-v2", "pips"].flatMap((d) =>
  fs.readdirSync(path.join(D, d)).map((f) => rd(path.join(D, d, f)))).join("\n");
const orl = rd(path.join(ROOT, "OWNER_REQUEST_LEDGER.md"));
const mrl = rd(path.join(ROOT, "evidence/store-first/OWNER_REQUIREMENTS_LEDGER.md"));
const orlIds = [...new Set([...orl.matchAll(/^\| ([A-K]\d+) \|/gm)].map((m) => m[1]))];
const reqIds = [...new Set([...mrl.matchAll(/\*\*((?:REQ-[A-Z]+|OPS|SEC)-\d+)\*\*/g)].map((m) => m[1]))];
const ol = JSON.parse(rd(path.join(ROOT, "specs/020-release-journey-closure/open-ledger.json"))).rows;
const olKey = Object.keys(ol[0]).find((k) => /^(id|key|ledgerId|ledger_id)$/i.test(k)) || Object.keys(ol[0])[0];
const olIds = ol.map((r) => String(r[olKey]));
const has = (id) => new RegExp(`(^|[^A-Za-z0-9-])${id.replace(/[-]/g, "\\-")}([^0-9]|$)`).test(corpus);
const trace = {
  pipItems: items.length,
  pipItemsByPip: items.reduce((a, i) => ((a[i.pip] = (a[i.pip] || 0) + 1), a), {}),
  pipItems021: items.filter((i) => /\b021\b/.test(i.rel) && !/^\s*(next|proposed|separate|future)/i.test(i.rel)).length,
  missingPaths,
  orl: { total: orlIds.length, missing: orlIds.filter((k) => !has(k) && !corpus.includes(`ORL ${k}`)) },
  req: { total: reqIds.length, missing: reqIds.filter((k) => !has(k)) },
  ol: { key: olKey, total: olIds.length, sample: olIds.slice(0, 3), missing: olIds.filter((k) => !has(k)) },
  phd5Missing: ["PHD5-001", "PHD5-002", "PHD5-003", "PHD5-004", "PHD5-005", "PHD5-006", "PHD5-007"].filter((k) => !corpus.includes(k)),
  olFields: Object.keys(ol[0]),
};
fs.writeFileSync(path.join(D, "research/_trace.json"), JSON.stringify(trace, null, 1));
console.log(JSON.stringify({ ...trace, ol: { ...trace.ol, missing: `${trace.ol.missing.length}: ${trace.ol.missing.join(" ")}` } }, null, 1));
