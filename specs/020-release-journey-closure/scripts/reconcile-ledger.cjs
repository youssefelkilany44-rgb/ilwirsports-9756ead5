/** Frozen-ledger triage correction only; no application inspection or proof run. */
const fs = require("node:fs");
const path = require("node:path");
const dir = path.resolve(__dirname, "..");
const ledger = JSON.parse(fs.readFileSync(path.join(dir, "open-ledger.json"), "utf8"));
const outputPath = path.join(dir, "legacy-dispositions.json");
const previous = JSON.parse(fs.readFileSync(outputPath, "utf8"));
const cards = fs.readFileSync(path.join(dir, "legacy-task-cards.md"), "utf8");
const cardsByKey = new Map();
const parts = cards.split(/^## (L\d{3}) — /m);
for (let i = 1; i < parts.length; i += 2) {
  if (cardsByKey.has(parts[i])) throw new Error(`Duplicate frozen card: ${parts[i]}`);
  cardsByKey.set(parts[i], parts[i + 1]);
}
function classify(row) {
  const prior = previous.rows.find((candidate) => candidate.key === row.key);
  if (!prior || !cardsByKey.has(row.key)) throw new Error(`${row.key}: prior disposition or frozen card missing`);
  // Only an explicit per-row human assessment with pinned authority can survive.
  const assessment = prior.metadata?.rowAssessment;
  const explicitlyAssessed = prior.metadata?.sourceAssessmentOutstanding === false &&
    assessment?.assessedBy && assessment.assessedAt && assessment.candidateRef &&
    assessment.authorityRefs?.length && assessment.evidenceRefs?.length;
  if (explicitlyAssessed) return { ...prior, frozenProvenance: row };
  const text = `${row.objective}\n${row.original ?? ""}`.toLowerCase();
  return {
    key: row.key, source: row.source, originalLine: row.line, spec: row.spec,
    objective: row.objective, canonicalRequirement: null, owningFiles: [], status: "RUNTIME_GAP",
    evidenceRefs: [`specs/020-release-journey-closure/open-ledger.json:${row.key}`, `${row.source}:${row.line}`],
    requiredProofClass: "SOURCE_READY",
    blocker: "Current SOURCE_READY per-row source assessment is outstanding. Reconcile the frozen objective, original authority, actual owning behavior, canonical overlaps and required evidence manually. A later tip, keyword, path existence or historical checkbox cannot settle this row.",
    decisionOwner: "engineering (source assessment)",
    triageHint: row.disposition,
    frozenProvenance: row,
    metadata: {
      sourceAssessmentOutstanding: true, currentCandidateAssessed: false, authorityRefs: [],
      triageHint: row.disposition,
      keywordCues: ["owner", "pricing", "commercial", "future", "live", "test"].filter((word) => text.includes(word)),
      candidateOwningFiles: prior.metadata?.candidateOwningFiles ?? prior.owningFiles,
      historicalDisposition: prior.metadata?.historicalDisposition ?? {
        status: prior.status, canonicalRequirement: prior.canonicalRequirement,
        evidenceRefs: prior.evidenceRefs, owningFiles: prior.owningFiles,
        requiredProofClass: prior.requiredProofClass, blocker: prior.blocker,
        decisionOwner: prior.decisionOwner, isCurrentAssessment: false,
      },
    },
  };
}
const rows = ledger.rows.map(classify);
if (ledger.total !== 204 || rows.length !== 204 || new Set(rows.map((row) => row.key)).size !== 204) throw new Error("Frozen 204 denominator/identity drift");
if (rows.some((row, i) => row.key !== `L${String(i + 1).padStart(3, "0")}`)) throw new Error("Frozen L001..L204 order drift");
if (previous.rows.some((prior) => !rows.some((row) => row.key === prior.key))) throw new Error("Prior frozen provenance would be dropped");
const counts = {};
for (const row of rows) counts[row.status] = (counts[row.status] ?? 0) + 1;
const unresolvedCount = rows.filter((row) => row.metadata?.sourceAssessmentOutstanding !== false).length;
const output = {
  ...previous, generatedAt: new Date().toISOString(), sourceHead: ledger.sourceHead,
  frozenTotal: 204, rows, counts, assessmentCompleteness: unresolvedCount === 0,
  unresolvedCount,
  notes: "Preliminary extraction/triage correction, not 204 executed source assessments. Frozen provenance and triage hints are retained; automated tip/keyword/existence classifications have no current authority. T019–T024 remain unresolved manual per-row reconciliation. Supplemental rows remain separate.",
};
fs.writeFileSync(outputPath, `${JSON.stringify(output, null, 2)}\n`);
console.log(JSON.stringify({ frozenTotal: 204, counts, unresolvedCount, assessmentCompleteness: output.assessmentCompleteness, explicitlyAssessed: rows.length - unresolvedCount }, null, 2));
