/** Supplemental inventory only; PARKED is metadata, never a scope exclusion. */
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const dir = path.resolve(__dirname, "..");
const repoRoot = path.resolve(dir, "../..");
const outputPath = path.join(dir, "legacy-dispositions.json");
const dispositions = JSON.parse(fs.readFileSync(outputPath, "utf8"));
const previous = dispositions.supplementalRows ?? [];
const rows = [];
const used = new Set();
let next = Math.max(0, ...previous.map((row) => Number(row.key.slice(1))));
const linesFor = (file) => fs.readFileSync(path.join(repoRoot, file), "utf8").split(/\r?\n/);
function add(source, line, label, objective, metadata, end = line) {
  const prior = previous.find((row) => row.source === source && (row.sourceStartLine ?? Number(String(row.originalLineOrSection).match(/\d+/)?.[0])) === line);
  const key = prior?.key ?? `O${String(++next).padStart(3, "0")}`;
  if (used.has(key)) throw new Error(`${key}: duplicate supplemental provenance`);
  used.add(key);
  const originalText = linesFor(source).slice(line - 1, end).join("\n");
  rows.push({
    key, source, originalLineOrSection: `line ${line} (${label})`, objective,
    canonicalRequirement: null, owningFiles: [], status: "RUNTIME_GAP",
    evidenceRefs: [`${source}:${line}${end > line ? `-${end}` : ""}`, ...(metadata.contextRefs ?? [])],
    requiredProofClass: "SOURCE_READY",
    blocker: "Current SOURCE_READY source assessment is outstanding. Reconcile original authority, current reachability/owning behavior, overlap and proof per row. Historical DONE/OWNER/PARKED markers and keywords are provenance, not completion, current authority or future exclusion.",
    decisionOwner: "engineering (source assessment)",
    sourceStartLine: line, sourceEndLine: end, originalText,
    sourceLineKey: `${source}:${line}`, sourceLineKeys: Array.from({ length: end - line + 1 }, (_, i) => `${source}:${line + i}`),
    metadata: {
      ...metadata, sourceAssessmentOutstanding: true, currentCandidateAssessed: false, authorityRefs: [],
      historicalDisposition: Object.hasOwn(prior?.metadata ?? {}, "historicalDisposition") ? prior.metadata.historicalDisposition : (prior ? {
        objective: prior.objective, status: prior.status, evidenceRefs: prior.evidenceRefs,
        requiredProofClass: prior.requiredProofClass, blocker: prior.blocker, isCurrentAssessment: false,
      } : null),
    },
  });
}
const ownerFile = "OWNER_REQUEST_LEDGER.md";
linesFor(ownerFile).forEach((text, i) => {
  const match = text.match(/^\|\s*([A-Z]+\d+)\s*\|([^|]*)\|([^|]*)\|(.*)$/);
  if (!match) return;
  const [, ownerId, request, sourceStatus, rawNote] = match;
  const note = rawNote.replace(/\|\s*$/, "").trim();
  add(ownerFile, i + 1, ownerId, `[${ownerId}] ${request.trim()}${note ? ` — ${note}` : ""}`, {
    inventoryKind: "owner-request", originalOwnerId: ownerId, sourceStatus: sourceStatus.trim(),
    sourceCommit: sourceStatus.match(/`([0-9a-f]{7,40})`/)?.[1] ?? null,
    triageHint: sourceStatus.trim(),
    keywordCues: ["owner", "pricing", "commercial", "future", "research how"].filter((word) => `${request} ${note}`.toLowerCase().includes(word)),
  });
});
const phaseEDir = path.join(repoRoot, ".superpowers/sdd/phase-e");
const historicalParkedSources = [];
for (const name of fs.readdirSync(phaseEDir).filter((file) => file.endsWith(".md")).sort()) {
  const source = `.superpowers/sdd/phase-e/${name}`;
  const lines = linesFor(source);
  lines.forEach((text, i) => {
    const heading = text.match(/^(#{2,4})\s+PARKED\b/i);
    if (!heading) return;
    let end = i + 1;
    while (end < lines.length && !new RegExp(`^#{1,${heading[1].length}}\\s`).test(lines[end])) end += 1;
    while (end > i + 1 && !lines[end - 1].trim()) end -= 1;
    add(source, i + 1, "PARKED", lines.slice(i, end).join("\n"), {
      inventoryKind: "historical-parked-section", triageHint: "PARKED; current final-review assessment still required", parked: true,
      overlapAssessmentOutstanding: true,
    }, end);
    historicalParkedSources.push(`${source}:${i + 1}-${end}`);
  });
}
const reviewFile = "specs/020-release-journey-closure/phase-c-review.md";
const review = linesFor(reviewFile);
if (!review[25]?.startsWith("### PARKED rulings")) throw new Error("PARKED heading provenance moved from phase-c-review.md:26");
const progressFile = ".superpowers/sdd/phase-e/progress.md";
const progress = linesFor(progressFile);
const rangesByRuling = [[[61, 73]], [[61, 73], [86, 86]], [[86, 86]], [[61, 73], [76, 76]], [[90, 101]], [[90, 101]]];
const parkedReviewSources = [];
for (let number = 1; number <= 6; number += 1) {
  const line = 26 + number;
  if (!review[line - 1]?.startsWith(`${number}. `)) throw new Error(`PARKED ruling ${number} provenance moved from line ${line}`);
  const contexts = rangesByRuling[number - 1].map(([start, end]) => ({
    source: progressFile, startLine: start, endLine: end,
    originalText: progress.slice(start - 1, end).join("\n"),
    relevance: "Historical rationale/cost/review limits; not a current reachability or safety assessment.",
  }));
  const costExcerpt = contexts.flatMap((context) => context.originalText.split("\n")).filter((text) => /Cost if wrong:/.test(text));
  add(reviewFile, line, `PARKED ruling ${number}`, review[line - 1], {
    inventoryKind: "phase-c-parked-ruling", rulingNumber: number, parked: true,
    triageHint: "PARKED; mandatory current review, no launch/future exclusion",
    contextRefs: [`${reviewFile}:26`, ...contexts.map((context) => `${context.source}:${context.startLine}-${context.endLine}`)],
    historicalRationale: contexts,
    costIfWrongSourceExcerpts: costExcerpt,
    costIfWrongAssessmentOutstanding: true,
    currentReachabilityAssessmentOutstanding: true,
    overlapAssessmentOutstanding: true,
  });
  parkedReviewSources.push(`${reviewFile}:${line}`);
}
for (const prior of previous) if (!used.has(prior.key)) throw new Error(`${prior.key}: prior supplemental provenance would be dropped`);
rows.sort((a, b) => Number(a.key.slice(1)) - Number(b.key.slice(1)));
const indexSources = ["specs/SPEC-REGISTRY.md", "specs/ALL-SPECS-COORDINATION.md"].map((file) => {
  const bytes = fs.readFileSync(path.join(repoRoot, file));
  return { file, exists: true, sourceSha256: crypto.createHash("sha256").update(bytes).digest("hex"), tableRows: bytes.toString("utf8").split(/\r?\n/).filter((line) => /^\|/.test(line)).length, interpretation: "Historical index coverage only; does not adjudicate row authority or exclude scope." };
});
if (dispositions.rows.length !== 204) throw new Error("Frozen 204 denominator changed");
dispositions.supplementalTotal = rows.length;
dispositions.supplementalRows = rows;
dispositions.supplementalCounts = { RUNTIME_GAP: rows.length };
dispositions.supplementalUnresolvedCount = rows.length;
dispositions.supplementalAssessmentCompleteness = false;
dispositions.supplementalSources = { ownerRequestLedger: ownerFile, historicalParkedSources, parkedRulings: parkedReviewSources, indexSources };
fs.writeFileSync(outputPath, `${JSON.stringify(dispositions, null, 2)}\n`);
console.log(JSON.stringify({ supplementalTotal: rows.length, counts: dispositions.supplementalCounts, ownerRequests: rows.filter((row) => row.metadata.inventoryKind === "owner-request").length, historicalParkedSections: historicalParkedSources.length, separateParkedReviewRulings: parkedReviewSources.length, assessmentCompleteness: false }, null, 2));
