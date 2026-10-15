/** Integrity only. Independent source census; never certifies reconciliation closure. */
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const dir = path.resolve(__dirname, "..");
const repoRoot = path.resolve(dir, "../..");
const diagnosticPath = path.join(repoRoot, "outputs/PHASE_C_LEDGER_VALIDATION.json");
const failures = [];
const check = (condition, message) => { if (!condition) failures.push(message); };
const readJson = (name) => JSON.parse(fs.readFileSync(path.join(dir, name), "utf8"));
const sha = (value) => crypto.createHash("sha256").update(value).digest("hex");
const frozen = readJson("open-ledger.json");
const dispositions = readJson("legacy-dispositions.json");
const missingLedger = readJson("missing-ledger-dispositions.json");
const frozenRows = dispositions.rows ?? [];
const supplemental = dispositions.supplementalRows ?? [];
const documentRows = missingLedger.rows ?? [];
const ALLOWED = new Set(["VERIFIED_COMPLETE", "DUPLICATE", "SUPERSEDED", "SOURCE_GAP", "RUNTIME_GAP", "OWNER_BLOCKED", "PRODUCT_DECISION", "FUTURE_NON_LAUNCH"]);
const PROOF_CLASSES = new Set(["SOURCE_READY", "LOCAL_TESTED", "LOCAL_RUNTIME_PROVEN", "LIVE_DB_PROVEN", "PROVIDER_PROVEN", "DEPLOYED_BROWSER_PROVEN"]);
const fields = ["key", "source", "status", "canonicalRequirement", "owningFiles", "evidenceRefs", "requiredProofClass", "blocker", "decisionOwner"];
const allRows = [...frozenRows, ...supplemental, ...documentRows];
const allKeys = new Set(allRows.map((row) => row.key));
function explicitlyAssessed(row) {
  const assessment = row.metadata?.rowAssessment;
  return row.metadata?.sourceAssessmentOutstanding === false && !!assessment?.assessedBy &&
    !!assessment.assessedAt && !!assessment.candidateRef && assessment.authorityRefs?.length > 0 && assessment.evidenceRefs?.length > 0;
}
function counts(rows) {
  const result = {};
  for (const row of rows) result[row.status] = (result[row.status] ?? 0) + 1;
  return result;
}
function sameCounts(actual, rows, label) {
  check(JSON.stringify(Object.entries(actual ?? {}).sort()) === JSON.stringify(Object.entries(counts(rows)).sort()), `${label}: status counts drifted`);
}
check(frozen.total === 204 && frozen.rows.length === 204, "Frozen source denominator must be 204");
check(dispositions.frozenTotal === 204 && frozenRows.length === 204, "Frozen result denominator must be 204");
check(dispositions.sourceHead === frozen.sourceHead, "Frozen sourceHead provenance drifted");
check(new Set(frozenRows.map((row) => row.key)).size === 204, "Frozen keys must be unique");
frozenRows.forEach((row, i) => {
  const original = frozen.rows[i];
  check(row.key === original?.key && row.key === `L${String(i + 1).padStart(3, "0")}`, `${row.key}: frozen key/order drift`);
  check(row.source === original?.source && row.originalLine === original?.line && row.objective === original?.objective, `${row.key}: frozen source/line/objective drift`);
  check(JSON.stringify(row.frozenProvenance) === JSON.stringify(original), `${row.key}: frozen original/hint/evidence provenance lost`);
  if (!explicitlyAssessed(row)) check(row.triageHint === original?.disposition, `${row.key}: frozen triageHint lost`);
});
check(dispositions.supplementalTotal === supplemental.length, "Supplemental total does not match rows");
check(new Set(supplemental.map((row) => row.key)).size === supplemental.length, "Supplemental keys are not unique");
check(supplemental.every((row) => /^O\d{3}$/.test(row.key)), "Supplemental keys must be O###");
check(new Set(allRows.map((row) => row.key)).size === allRows.length, "Keys collide across registers");
const gapCards = fs.readFileSync(path.join(dir, "verified-gap-cards.md"), "utf8");
for (const row of allRows) {
  for (const field of fields) check(Object.hasOwn(row, field), `${row.key}: missing schema field ${field}`);
  check(ALLOWED.has(row.status), `${row.key}: illegal status ${row.status}`);
  check(PROOF_CLASSES.has(row.requiredProofClass), `${row.key}: illegal proof class ${row.requiredProofClass}`);
  check(Array.isArray(row.owningFiles), `${row.key}: owningFiles must be an array`);
  check(Array.isArray(row.evidenceRefs) && row.evidenceRefs.length > 0, `${row.key}: missing provenance refs`);
  if (!explicitlyAssessed(row)) {
    check(row.status === "RUNTIME_GAP", `${row.key}: unassessed row cannot have terminal/gate classification`);
    check(row.requiredProofClass === "SOURCE_READY", `${row.key}: pending current source assessment must require SOURCE_READY`);
    check(row.metadata?.sourceAssessmentOutstanding === true && row.metadata.currentCandidateAssessed === false, `${row.key}: missing explicit pending assessment metadata`);
    check(/source assessment is outstanding/i.test(row.blocker ?? ""), `${row.key}: missing source-assessment blocker`);
  }
  if (["DUPLICATE", "SUPERSEDED"].includes(row.status)) {
    check(!!row.canonicalRequirement && (allKeys.has(row.canonicalRequirement) || row.metadata?.rowAssessment?.authorityRefs?.length > 0), `${row.key}: canonical row/authority absent`);
  }
  if (["OWNER_BLOCKED", "PRODUCT_DECISION", "FUTURE_NON_LAUNCH"].includes(row.status)) check(!!row.decisionOwner && !!row.blocker && explicitlyAssessed(row), `${row.key}: gate requires assessed row authority and decision owner`);
  if (row.status === "FUTURE_NON_LAUNCH") check(!!row.metadata?.rowAssessment?.ownerConfirmedScopeRef, `${row.key}: future scope lacks owner-confirmed authority`);
  if (row.status === "VERIFIED_COMPLETE") check(explicitlyAssessed(row) && row.metadata.rowAssessment.executedEvidenceRefs?.length > 0, `${row.key}: completion needs executed row proof, not path/source marker`);
  if (row.status === "SOURCE_GAP") check(explicitlyAssessed(row) && gapCards.includes(`## ${row.key} —`), `${row.key}: proven gap needs assessed authority and exact-source card`);
}
sameCounts(dispositions.counts, frozenRows, "Frozen");
sameCounts(dispositions.supplementalCounts, supplemental, "Supplemental");
sameCounts(missingLedger.counts, documentRows, "Documents");

// Independent, review-pinned anchors. This validator never imports the extractor.
const SOURCES = [
  { folder: "017-launch-blockers-and-premium-mcp", file: "specs/017-launch-blockers-and-premium-mcp/spec.md", tableRows: 23,
    pinnedIds: [...["01", "03", "05", "06", "07", "08", "10", "11", "12", "13", "20", "21", "22", "23", "24", "25", "26", "27", "28", "30", "31", "32", "40"].map((suffix, i) => ({ id: `FR-017-${suffix}`, line: 13 + i })), ...[1, 2, 3, 4, 5].map((n, i) => ({ id: `OI-${n}`, line: [38, 39, 45, 46, 47][i] }))] },
  { folder: "club-model", file: "specs/club-model/spec.md", tableRows: 24, pinnedIds: Array.from({ length: 8 }, (_, i) => ({ id: `AC${i + 1}`, line: 264 + i })) },
  { folder: "one-link-product-importer", file: "specs/one-link-product-importer/spec.md", tableRows: 0,
    pinnedIds: [...[24, 27, 29].map((line, i) => ({ id: `US${i + 1}`, line })), ...[33, 35, 36, 38, 39, 40].map((line, i) => ({ id: `AC${i + 1}`, line })), ...[47, 48, 49].map((line, i) => ({ id: `Q${i + 1}`, line }))] },
  { folder: "store-completion", file: "specs/store-completion/spec.md", tableRows: 6, pinnedIds: [] },
  { folder: "store-inventory-reservation", file: "specs/store-inventory-reservation/design.md", tableRows: 4, pinnedIds: [] },
  { folder: "store-launch-readiness", file: "specs/store-launch-readiness/spec.md", tableRows: 16, pinnedIds: [] },
  { folder: "store-system-audit", file: "specs/store-system-audit/PHASE-A-audit.md", tableRows: 12, pinnedIds: [] },
];
check(missingLedger.documentTotal === 7 && missingLedger.documentCoverage?.length === 7, "Document denominator must be 7");
check(missingLedger.obligationTotal === documentRows.length, "Document obligation total does not match rows");
check(new Set(documentRows.map((row) => row.originalLineKey)).size === documentRows.length, "Document original-line keys must be distinct per row");
const sourceCensus = [];
for (const doc of SOURCES) {
  const bytes = fs.readFileSync(path.join(repoRoot, doc.file));
  const lines = bytes.toString("utf8").split(/\r?\n/);
  const rows = documentRows.filter((row) => row.source === doc.file);
  const coverage = missingLedger.documentCoverage?.filter((item) => item.file === doc.file) ?? [];
  check(coverage.length === 1 && coverage[0].folder === doc.folder && coverage[0].exists === true, `${doc.file}: document coverage identity missing`);
  check(coverage[0]?.sourceSha256 === sha(bytes) && coverage[0]?.obligationCount === rows.length, `${doc.file}: source hash/count drift`);
  check(rows.length > 0, `${doc.file}: empty extraction is not coverage`);
  const tableMetadata = new Set();
  lines.forEach((text, i) => {
    if (text.trim().startsWith("|") && text.replace(/[|\s:-]/g, "") === "") {
      tableMetadata.add(i);
      if (i > 0) tableMetadata.add(i - 1);
    }
  });
  const definitions = [];
  const tableRowLines = [];
  const contentLines = [];
  const bulletLines = [];
  const numberedLines = [];
  lines.forEach((text, i) => {
    const line = i + 1;
    const trim = text.trim();
    if (!trim) return;
    const isTable = trim.startsWith("|") && !tableMetadata.has(i);
    if (isTable) tableRowLines.push(line);
    // Definition syntax is checked independently from the block parser.
    const leading = (isTable ? trim.substring(1).split("|")[0] : trim.replace(/^(?:[-*+]\s+|\d+[.)]\s+)/, "")).replace(/[*`]/g, "").trim();
    const tokens = leading.match(/^((?:N?FR|OI)-\d+(?:-[A-Za-z0-9]+)*|(?:AC|US|Q)-?\d+)(?:[:\s(]|$)/);
    if (tokens) definitions.push({ id: tokens[1], line });
    if (/^\s*[-*+]\s+\S/.test(text)) bulletLines.push(line);
    if (/^\s*\d+[.)]\s+\S/.test(text)) numberedLines.push(line);
    if (!/^#{1,6}\s/.test(trim) && !/^(?:`{3,}|~{3,})/.test(trim) && !/^([-*_])(?:\s*\1){2,}$/.test(trim) && !tableMetadata.has(i)) contentLines.push(line);
  });
  check(tableRowLines.length === doc.tableRows, `${doc.file}: independent table census expected ${doc.tableRows}, got ${tableRowLines.length}`);
  check(definitions.length === doc.pinnedIds.length && definitions.every((item, i) => item.id === doc.pinnedIds[i]?.id && item.line === doc.pinnedIds[i]?.line), `${doc.file}: independent requirement ID/line census drifted; explicit review required`);
  const missingIds = [];
  const idOccurrences = new Map();
  for (const definition of definitions) {
    const occurrence = (idOccurrences.get(definition.id) ?? 0) + 1;
    idOccurrences.set(definition.id, occurrence);
    const matching = rows.filter((row) => row.originalId === definition.id && row.originalLineOrSection === definition.line);
    const originalIdKey = `D/${doc.folder}/${definition.id}`;
    const expectedKey = occurrence === 1 ? originalIdKey : `${originalIdKey}-${definition.line}`;
    if (matching.length !== 1 || matching[0].originalIdKey !== originalIdKey || matching[0].key !== expectedKey || matching[0].originalIdOccurrence !== occurrence) missingIds.push(definition);
  }
  check(missingIds.length === 0, `${doc.file}: full original IDs missing/mis-keyed: ${JSON.stringify(missingIds)}`);
  const missingTableRows = tableRowLines.filter((line) => rows.filter((row) => row.originalLineOrSection === line && row.inventoryKind === "table-row").length !== 1);
  check(missingTableRows.length === 0, `${doc.file}: distinct table rows missing: ${missingTableRows.join(",")}`);
  const missingBulletRows = bulletLines.filter((line) => rows.filter((row) => row.originalLineOrSection === line).length !== 1);
  const missingNumberedRows = numberedLines.filter((line) => rows.filter((row) => row.originalLineOrSection === line).length !== 1);
  check(missingBulletRows.length === 0, `${doc.file}: plain/child bullet anchors missing: ${missingBulletRows.join(",")}`);
  check(missingNumberedRows.length === 0, `${doc.file}: numbered/RPC/test anchors missing: ${missingNumberedRows.join(",")}`);
  const retainedLines = new Set();
  for (const row of rows) {
    const start = row.originalLineOrSection;
    const end = row.sourceEndLine;
    check(Number.isInteger(start) && Number.isInteger(end) && start > 0 && end >= start && end <= lines.length, `${row.key}: invalid source block range`);
    const exactText = lines.slice(start - 1, end).join("\n");
    check(row.originalText === exactText && row.objective === exactText, `${row.key}: source block truncated/rewritten`);
    const lineKeys = Array.from({ length: Math.max(0, end - start + 1) }, (_, i) => `${doc.file}:${start + i}`);
    check(JSON.stringify(row.sourceLineKeys) === JSON.stringify(lineKeys), `${row.key}: source line provenance incomplete`);
    check(row.key.startsWith(`D/${doc.folder}/`) && row.originalLineKey?.endsWith(`-${start}`), `${row.key}: original key/line provenance drift`);
    const ref = `${doc.file}:${start}${end > start ? `-${end}` : ""}`;
    check(row.evidenceRefs?.includes(ref), `${row.key}: exact source range evidence missing`);
    for (let line = start; line <= end; line += 1) retainedLines.add(line);
    if (row.parentKey) check(rows.some((parent) => parent.key === row.parentKey && parent.childKeys?.includes(row.key) && parent.originalLineOrSection < start && parent.sourceEndLine >= end), `${row.key}: child/parent provenance broken`);
    for (const childKey of row.childKeys ?? []) check(rows.some((child) => child.key === childKey && child.originalLineOrSection > start && child.sourceEndLine <= end), `${row.key}: child block provenance broken`);
  }
  const missingContentLines = contentLines.filter((line) => !retainedLines.has(line));
  check(missingContentLines.length === 0, `${doc.file}: source content/normative continuations lost: ${missingContentLines.join(",")}`);
  sourceCensus.push({ file: doc.file, sourceSha256: sha(bytes), extractedBlocks: rows.length, originalIdDefinitions: definitions, tableRowLines, bulletLines, numberedLines, contentLines, retainedContentLines: contentLines.filter((line) => retainedLines.has(line)), missingIds, missingTableRows, missingBulletRows, missingNumberedRows, missingContentLines });
}
check(documentRows.every((row) => SOURCES.some((doc) => row.source === doc.file)), "Document rows contain an unknown eighth source");
const oi2 = documentRows.find((row) => row.key === "D/017-launch-blockers-and-premium-mcp/OI-2");
check(oi2?.originalLineOrSection === 39 && oi2.sourceEndLine === 44 && oi2.childKeys?.length === 5, "OI-2 must preserve full five-child multiline body (39–44)");
check(documentRows.some((row) => row.objective?.length > 400), "Long source block positive control missing; truncation may remain");
const requiredLogicalBlocks = [
  { file: "specs/club-model/spec.md", ranges: [[43, 46]] },
  { file: "specs/one-link-product-importer/spec.md", ranges: [[13, 14], [15, 16], [17, 19], [20, 21], [24, 26], [27, 28], [29, 30], [33, 34], [36, 37]] },
  { file: "specs/store-completion/spec.md", ranges: [[33, 36], [37, 38], [39, 40], [41, 42]] },
  { file: "specs/store-inventory-reservation/design.md", ranges: [[57, 58], [59, 60], [64, 69], [70, 72], [73, 76], [77, 80], [81, 88], [91, 92], [93, 95], [96, 97], [98, 99], [127, 128], [134, 135], [142, 145]] },
];
for (const { file, ranges } of requiredLogicalBlocks) for (const [start, end] of ranges) check(documentRows.some((row) => row.source === file && row.originalLineOrSection === start && row.sourceEndLine >= end), `${file}:${start}-${end}: required child/continuation logical block split or dropped`);

// Supplemental census is independent of the supplemental generator.
const ownerLines = fs.readFileSync(path.join(repoRoot, "OWNER_REQUEST_LEDGER.md"), "utf8").split(/\r?\n/);
const ownerAnchors = ownerLines.flatMap((text, i) => /^\|\s*[A-Z]+\d+\s*\|/.test(text) ? [i + 1] : []);
const ownerRows = supplemental.filter((row) => row.source === "OWNER_REQUEST_LEDGER.md");
check(ownerAnchors.length === 49 && ownerRows.length === 49, "Owner source census must retain all 49 distinct occurrences (including reused IDs)");
for (const line of ownerAnchors) check(ownerRows.filter((row) => row.sourceStartLine === line).length === 1, `Owner ledger line ${line}: missing/duplicate occurrence`);
const reviewFile = "specs/020-release-journey-closure/phase-c-review.md";
const reviewLines = fs.readFileSync(path.join(repoRoot, reviewFile), "utf8").split(/\r?\n/);
check(reviewLines[25]?.startsWith("### PARKED rulings"), "PARKED header must retain phase-c-review.md:26 provenance");
const reviewRows = supplemental.filter((row) => row.metadata?.inventoryKind === "phase-c-parked-ruling");
check(reviewRows.length === 6, "Exactly six separate mandatory PARKED review ruling records required");
for (let n = 1; n <= 6; n += 1) {
  const line = n + 26;
  const matches = reviewRows.filter((row) => row.source === reviewFile && row.sourceStartLine === line && row.metadata.rulingNumber === n);
  check(reviewLines[line - 1]?.startsWith(`${n}. `) && matches.length === 1, `PARKED ${n}: exact line ${line} record missing`);
  const row = matches[0];
  if (!row) continue;
  check(row.objective === reviewLines[line - 1] && row.status === "RUNTIME_GAP" && row.metadata.parked === true, `${row.key}: PARKED cannot become future exclusion`);
  check(row.evidenceRefs.includes(`${reviewFile}:26`) && row.evidenceRefs.includes(`${reviewFile}:${line}`), `${row.key}: PARKED 26–32 provenance incomplete`);
  check(row.metadata.costIfWrongAssessmentOutstanding === true && row.metadata.currentReachabilityAssessmentOutstanding === true, `${row.key}: PARKED current cost/reachability assessment must remain open`);
  check(row.metadata.historicalRationale?.length > 0, `${row.key}: historical rationale provenance absent`);
  for (const context of row.metadata.historicalRationale ?? []) {
    const sourceLines = fs.readFileSync(path.join(repoRoot, context.source), "utf8").split(/\r?\n/);
    check(context.originalText === sourceLines.slice(context.startLine - 1, context.endLine).join("\n"), `${row.key}: rationale/cost source truncated or rewritten`);
    check(row.evidenceRefs.includes(`${context.source}:${context.startLine}-${context.endLine}`), `${row.key}: rationale evidence reference missing`);
  }
}
const requiredContextRanges = [".superpowers/sdd/phase-e/progress.md:61-73", ".superpowers/sdd/phase-e/progress.md:86-86", ".superpowers/sdd/phase-e/progress.md:90-101"];
for (const ref of requiredContextRanges) check(reviewRows.some((row) => row.evidenceRefs.includes(ref)), `PARKED rationale/cost required source missing: ${ref}`);
const historicalParked = [];
for (const name of fs.readdirSync(path.join(repoRoot, ".superpowers/sdd/phase-e")).filter((file) => file.endsWith(".md")).sort()) {
  const source = `.superpowers/sdd/phase-e/${name}`;
  fs.readFileSync(path.join(repoRoot, source), "utf8").split(/\r?\n/).forEach((text, i) => {
    if (/^#{2,4}\s+PARKED\b/i.test(text)) historicalParked.push({ source, line: i + 1 });
  });
}
check(historicalParked.length === 2, "Historical PARKED sections census drifted; explicit review required");
for (const anchor of historicalParked) check(supplemental.filter((row) => row.source === anchor.source && row.sourceStartLine === anchor.line).length === 1, `${anchor.source}:${anchor.line}: historical PARKED provenance lost`);
for (const row of supplemental) {
  check(Number.isInteger(row.sourceStartLine) && Number.isInteger(row.sourceEndLine) && row.sourceEndLine >= row.sourceStartLine, `${row.key}: supplemental source range missing`);
  const lines = fs.readFileSync(path.join(repoRoot, row.source), "utf8").split(/\r?\n/);
  check(row.originalText === lines.slice(row.sourceStartLine - 1, row.sourceEndLine).join("\n"), `${row.key}: supplemental exact source text lost`);
  check(row.sourceLineKey === `${row.source}:${row.sourceStartLine}`, `${row.key}: source line key drifted`);
}
check(new Set(supplemental.map((row) => row.sourceLineKey)).size === supplemental.length, "Supplemental original-line keys not distinct");
check(supplemental.length === ownerAnchors.length + historicalParked.length + 6, "Supplemental denominator includes omissions or unexplained additions");
for (const file of ["specs/SPEC-REGISTRY.md", "specs/ALL-SPECS-COORDINATION.md"]) {
  const source = dispositions.supplementalSources?.indexSources?.find((item) => item.file === file);
  check(source?.sourceSha256 === sha(fs.readFileSync(path.join(repoRoot, file))), `${file}: historical index provenance missing/drifted`);
}
const unresolvedCounts = {
  frozen: frozenRows.filter((row) => !explicitlyAssessed(row)).length,
  supplemental: supplemental.filter((row) => !explicitlyAssessed(row)).length,
  missingLedger: documentRows.filter((row) => !explicitlyAssessed(row)).length,
};
const assessmentCompleteness = Object.values(unresolvedCounts).every((count) => count === 0);
check(dispositions.unresolvedCount === unresolvedCounts.frozen && dispositions.assessmentCompleteness === (unresolvedCounts.frozen === 0), "Frozen root assessment completeness/count drifted");
check(dispositions.supplementalUnresolvedCount === unresolvedCounts.supplemental && dispositions.supplementalAssessmentCompleteness === (unresolvedCounts.supplemental === 0), "Supplemental root assessment completeness/count drifted");
check(missingLedger.unresolvedCount === unresolvedCounts.missingLedger && missingLedger.assessmentCompleteness === (unresolvedCounts.missingLedger === 0), "Document root assessment completeness/count drifted");
const report = {
  generatedAt: new Date().toISOString(), node: { version: process.version, executable: process.execPath },
  validationScope: "Extraction/provenance integrity only; no application source assessment, test/build or runtime proof.",
  integrity: failures.length ? "FAIL" : "PASS", assessmentCompleteness,
  unresolvedCounts, unresolvedTotal: Object.values(unresolvedCounts).reduce((a, b) => a + b, 0),
  frozenRows: frozenRows.length, frozenCounts: counts(frozenRows),
  supplementalRows: supplemental.length, supplementalCounts: counts(supplemental),
  ownerRequestOccurrences: ownerRows.length, historicalParkedSections: historicalParked.length, separateParkedReviewRulings: reviewRows.length,
  missingLedgerDocuments: SOURCES.length, missingLedgerObligations: documentRows.length, missingLedgerCounts: counts(documentRows),
  gapCards: allRows.filter((row) => row.status === "SOURCE_GAP").length,
  sourceCensus, supplementalCensus: { ownerRowLines: ownerAnchors, historicalParked, mandatoryReviewRulingLines: [27, 28, 29, 30, 31, 32], requiredContextRanges },
  unresolvedKeys: { frozen: frozenRows.filter((row) => !explicitlyAssessed(row)).map((row) => row.key), supplemental: supplemental.filter((row) => !explicitlyAssessed(row)).map((row) => row.key), missingLedger: documentRows.filter((row) => !explicitlyAssessed(row)).map((row) => row.key) },
  manualReconciliation: "T019–T024 remain unresolved. Assess every row against original authority/current owning behavior/proof; identify canonical duplicates without removing provenance, reassess all six PARKED rulings including rationale and cost, and obtain required tests/runtime/owner scope authority separately. Conservative document blocks contain contextual/history and parent/child overlaps; no distinct-product-requirement or release closure claim is made.",
  failures,
};
fs.writeFileSync(diagnosticPath, `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify({ ...report, sourceCensus: sourceCensus.map(({ file, extractedBlocks, originalIdDefinitions, tableRowLines, contentLines, missingIds, missingTableRows, missingBulletRows, missingNumberedRows, missingContentLines }) => ({ file, extractedBlocks, originalIdCount: originalIdDefinitions.length, tableRowCount: tableRowLines.length, sourceContentLineCount: contentLines.length, missingIds, missingTableRows, missingBulletRows, missingNumberedRows, missingContentLines })), unresolvedKeys: undefined, failures: failures.length, diagnosticPath }, null, 2));
console.log(`LEDGER INTEGRITY: ${report.integrity}; assessmentCompleteness=${assessmentCompleteness}; unresolved=${report.unresolvedTotal}. No reconciliation closure is certified.`);
if (failures.length) process.exitCode = 1;
