const fs = require("node:fs");
const path = require("node:path");
// Source identity is independently measured by the caller; no subprocesses here.
const root = path.resolve(__dirname, "../../..");
const feature = path.resolve(__dirname, "..");
const read = (p) => fs.readFileSync(p, "utf8");
const inv = JSON.parse(read(path.join(feature, "open-ledger.json")));
const required = ["spec.md", "plan.md", "research.md", "data-model.md", "tasks.md", "legacy-task-cards.md", "missing-ledger-inventory.md", "contracts/delivery.md", "quickstart.md", "phase-b-prompt.md", "phase-c-review.md", "phase-d-v5-prompt.md", "checklists/requirements.md", "checklists/delivery-quality.md"];
const failures = [];
const assert = (ok, msg) => { if (!ok) failures.push(msg); };
const route = (text) => {
  if (/email|receipt|notification|FCM|push.token|outbox|campaign|reminder/i.test(text)) return {role:"Notifications/email reliability engineer", skills:"email-ops; unified-notifications-ops", boundary:"Consent, QA recipient guard, private tokens and idempotency; no real-user send or suppression bypass without specific approval"};
  if (/payment|HitPay|refund|membership|commerce|checkout|order|money|fee|discount|pricing|reservation|shipping/i.test(text)) return {role:"Commerce/payments engineer", skills:"engineering-payments-billing-engineer; security-review", boundary:"Sandbox, immutable quote/stored mode, ownership/CAS/stock; provider/DB proof separate; no unapproved charge/refund/write"};
  if (/RLS|grant|security|auth|JWT|OAuth|MCP|permission|private|credential|SQL|migration|database|RPC|schema/i.test(text)) return {role:"Security/Postgres boundary engineer", skills:"security-review; postgres-patterns; database-migrations only for a proven schema change", boundary:"Least privilege/column grants, safe denied-side probes, no secret-returning RPC or live DDL without explicit approval and lock plan"};
  if (/responsive|RTL|a11y|accessib|layout|mobile|visual|UX|UI|screen|contrast|font/i.test(text)) return {role:"Accessible frontend/UX engineer", skills:"react-testing; accessibility or better-accessibility", boundary:"Existing premium brand, truthful data, 375px/RTL/keyboard/states; no speculative redesign or fabricated metrics"};
  if (/performance|latency|CWV|LCP|CLS|speed|cache/i.test(text)) return {role:"Performance/runtime engineer", skills:"react-performance; testing-performance-benchmarker", boundary:"Measure exact published build and complete denominator; no guessed speed/conversion gains or local production build"};
  if (/session|attendance|QR|Flex|league|competition|tournament|club|roster|team|fixture|rating|result/i.test(text)) return {role:"Sports-domain identity/operations engineer", skills:"postgres-patterns; react-testing; security-review", boundary:"Authoritative owning records/results/accepted attendance proof; no host-only validation, invented participants or unauthorized live match/session mutations"};
  return {role:"Senior release/reconciliation verifier", skills:"wb-expert-senior-developer; wb-expert-code-review-expert; task-relevant senior evidence approach", boundary:"Original scope and owner gates; source/local/remote/deployed evidence distinct, no repeated fix or prohibited git/build operation"};
};

if (process.argv.includes("--generate-cards")) {
  const out = path.join(feature, "legacy-task-cards.md");
  if (fs.existsSync(out)) throw new Error("Refusing to overwrite existing cards; inspect and explicitly edit them instead.");
  const lines = ["# All 204 captured open rows — execution-grade reconciliation cards", "", "Generated from frozen open-ledger.json. These are exact-source reconciliation tasks under T019, not 204 proven bugs or preapproved code changes. Original spec/plan remains design authority. Shared C-LEGACY/data-model contract applies to every card; no speculative module names are supplied. Every card needs evidence-backed disposition before any code patch. Skill routes are future assignments, not invocation claims.", "", "## Shared instructions and acceptance", "Read each original source objective and its section, adjacent reconciliation notes, original spec/plan/contracts and actual owning source. Verify the behavior at the required evidence class. Discovery is bounded implementation triage, not permission to rewrite the umbrella. Actual source paths below were extracted from objective text and existence-checked; missing/unnamed implementation paths must be located and written into a verified-gap card BEFORE coding.", "", "Dependencies: T001–T006, current US1 repair checkpoint, then original named prerequisite tasks and the immediately relevant original spec dependency order; no blind historical branch/baseline/SQL replay. Final closure is T024, before whole-range C and deployed D. All original task/source identifiers retained; every result uses exactly one frozen key.", "", "Tests/negative controls: VERIFIED_COMPLETE requires source plus the original required test/runtime proof; a source tick/comment is not proof. DUPLICATE/SUPERSEDED names canonical row/authority and evidence. SOURCE_GAP gets exact-owner RED/GREEN/decisive negative tests and runtime/security boundaries via verified-gap-cards.md. RUNTIME_GAP goes to Phase D on correct SHA. OWNER_BLOCKED/PRODUCT_DECISION/FUTURE_NON_LAUNCH names original authority, decision owner and missing approval. No unknown status or empty evidence for claimed completion. Prove absence by searching the correct alternate owning path/positive known control, not one empty grep.", "", "Record each outcome in legacy-dispositions.json with source/line, actual owningFiles, requiredProofClass, evidenceRefs, blocker and decisionOwner. Deduplicate fixes, never delete provenance. One writer/serial tests; privacy, sandbox, no-local-build and per-action owner mutation/publication law apply.", ""];
  for (const row of inv.rows) {
    const source = path.join(root, row.source);
    const text = read(source).split(/\r?\n/);
    let section = "Original source task context";
    for (let i = row.line - 1; i >= 0; i--) if (/^#{1,6} /.test(text[i] || "")) { section = text[i].replace(/^#+ /, ""); break; }
    const paths = [...new Set((row.objective.match(/(?:src|e2e|scripts|supabase|specs|docs|evidence|public|reports|\.github)\/[A-Za-z0-9_$@.\-/\[\]]+/g) || []).map(x => x.replace(/[.,;:]$/, "")))];
    const exists = paths.filter(x => fs.existsSync(path.join(root, x)));
    const missing = paths.filter(x => !fs.existsSync(path.join(root, x)));
    const r = route(row.objective);
    lines.push(`## ${row.key} — ${row.spec}`, `- Objective: ${row.objective}`, `- Authority: \`${row.source}:${row.line}\`; section: ${section}. Initial hint: ${row.disposition} (not a verified outcome).`, `- Known existing objective paths: ${exists.length ? exists.map(x => "`" + x + "`").join(", ") : "none named/existing; bind actual owners through original source/spec before a patch"}.${missing.length ? " Unresolved objective references: " + missing.map(x => "`" + x + "`").join(", ") + "; discover, do not guess or silently omit." : ""}`, `- Role/skills: ${r.role}; ${r.skills}. Boundary: ${r.boundary}.`, "- Done: shared acceptance above; this exact key has one disposition and required original proof or explicit named gate, with prerequisites and negative cases recorded before implementation.", "");
  }
  fs.writeFileSync(out, lines.join("\n") + "\n");
}

assert(inv.total === 204 && inv.rows.length === 204, "Frozen ledger total must be 204");
assert(new Set(inv.rows.map(x => x.key)).size === 204, "Frozen row keys must be unique");
for (const row of inv.rows) {
  const source = path.join(root, row.source);
  assert(fs.existsSync(source), `Missing source ${row.source}`);
  if (fs.existsSync(source)) assert(read(source).split(/\r?\n/)[row.line - 1] === row.original, `Frozen source drift for ${row.key}: recapture/disposition needed, don't hide it`);
}
for (const doc of required) assert(fs.existsSync(path.join(feature, doc)), `Missing package artifact ${doc}`);
if (fs.existsSync(path.join(feature, "legacy-task-cards.md"))) {
  const cards = [...read(path.join(feature, "legacy-task-cards.md")).matchAll(/^## (L\d{3}) — /gm)].map(m => m[1]);
  assert(cards.length === 204 && new Set(cards).size === 204, "One card per frozen row required");
  assert(inv.rows.every(x => cards.includes(x.key)), "Card key omission");
}
const tasks = read(path.join(feature, "tasks.md"));
const taskRows = tasks.split(/\r?\n/).filter(x => /^- \[[ xX]\] T\d+/.test(x));
const ids = taskRows.map(x => x.match(/^-[^T]*(T\d+)/)[1]);
assert(ids.length === 36 && new Set(ids).size === 36, "Expected 36 unique execution tasks");
assert(ids.every((x, i) => x === "T" + String(i + 1).padStart(3, "0")), "Task sequence must be T001..T036");
assert(taskRows.every(x => /(?:src\/|scripts\/|specs\/|evidence\/|HANDOFF\.md|execution-log\.md|\.superpowers\/|\.json|\.md)/.test(x)), "Task missing concrete output/source path");
assert(!taskRows.some(x => /\[P\]/.test(x)), "One writer/serial test plan must not carry parallel writer tasks");
const storyCounts = Object.fromEntries(["US1", "US2", "US3", "US4"].map(s => [s, taskRows.filter(x => x.includes("[" + s + "]")).length]));
for (const s of Object.keys(storyCounts)) assert(storyCounts[s] > 0, `Missing task coverage for ${s}`);
const fr = [...read(path.join(feature, "spec.md")).matchAll(/\*\*(FR-\d{3})\*\*/g)].map(m => m[1]);
const sc = [...read(path.join(feature, "spec.md")).matchAll(/\*\*(SC-\d{3})\*\*/g)].map(m => m[1]);
assert(fr.length === 11 && sc.length === 6, "Expected 11 FR and 6 SC requirements");
assert(JSON.parse(read(path.join(root, ".specify/feature.json"))).feature_directory === "specs/020-release-journey-closure", "Active feature pointer mismatch");
const shaArg = process.argv.find(x => x.startsWith("--observed-head="));
const currentSha = shaArg ? shaArg.slice("--observed-head=".length) : null;
assert(currentSha && /^[a-f0-9]{40}$/.test(currentSha), "Pass --observed-head from a separate git rev-parse measurement");
assert(currentSha === inv.sourceHead, "HEAD moved from frozen capture; source cards need reconciliation");
console.log(JSON.stringify({artifactValidation: failures.length ? "FAIL" : "PASS", sourceHead: currentSha, taskCount: ids.length, storyCounts, ledgerRows: inv.rows.length, requirementCounts: {FR:fr.length, SC:sc.length}, failures, limitations:["Structural/source-provenance check, not semantic review or application test", "No remote, build, DB, provider or browser proof"]}, null, 2));
process.exitCode = failures.length ? 1 : 0;
