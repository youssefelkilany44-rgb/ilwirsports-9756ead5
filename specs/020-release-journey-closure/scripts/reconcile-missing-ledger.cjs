/** Preliminary source inventory only. Original documents are never written. */
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const dir = path.resolve(__dirname, "..");
const repoRoot = path.resolve(dir, "../..");
const outputPath = path.join(dir, "missing-ledger-dispositions.json");
const previous = JSON.parse(fs.readFileSync(outputPath, "utf8"));
const DOCUMENTS = [
  { folder: "017-launch-blockers-and-premium-mcp", file: "specs/017-launch-blockers-and-premium-mcp/spec.md" },
  { folder: "club-model", file: "specs/club-model/spec.md" },
  { folder: "one-link-product-importer", file: "specs/one-link-product-importer/spec.md" },
  { folder: "store-completion", file: "specs/store-completion/spec.md" },
  { folder: "store-inventory-reservation", file: "specs/store-inventory-reservation/design.md" },
  { folder: "store-launch-readiness", file: "specs/store-launch-readiness/spec.md" },
  { folder: "store-system-audit", file: "specs/store-system-audit/PHASE-A-audit.md" },
];
const hash = (text) => crypto.createHash("sha256").update(text).digest("hex");
const slug = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48) || "document";
const heading = (line) => line.match(/^\s*#{1,6}\s+(.*)$/);
const list = (line) => line.match(/^(\s*)(?:[-*+]\s+|\d+[.)]\s+)\S/);
const fence = (line) => line.match(/^\s*(`{3,}|~{3,})/);
const separator = (line) => /^\s*([-*_])(?:\s*\1){2,}\s*$/.test(line);
const tableDelimiter = (line) => /^\s*\|(?:\s*:?-+:?\s*\|)+\s*$/.test(line);

// Match definitions, not references elsewhere in a row. Keep every ID segment.
function originalId(raw) {
  const start = raw.trim().startsWith("|") ? raw.trim().slice(1).split("|")[0].trim() : raw.trim().replace(/^(?:[-*+]\s+|\d+[.)]\s+)/, "");
  return start.replace(/[*`]/g, "").match(/^(FR-\d+(?:-[A-Za-z0-9]+)*|NFR-\d+(?:-[A-Za-z0-9]+)*|OI-\d+|AC-?\d+|US-?\d+|Q-?\d+)(?=[:\s(]|$)/)?.[1] ?? null;
}
function keywordCues(text) {
  return ["owner", "commercial", "pricing", "future", "next sessions", "live", "payment", "security", "test"].filter((word) => text.toLowerCase().includes(word));
}
function unitsFor(doc) {
  const bytes = fs.readFileSync(path.join(repoRoot, doc.file));
  const lines = bytes.toString("utf8").split(/\r?\n/);
  const rows = [];
  const covered = new Set();
  const tableHeaders = new Set();
  const ids = new Map();
  let section = "document";
  let codeEnd = -1;
  for (let i = 0; i < lines.length; i += 1) if (tableDelimiter(lines[i]) && i > 0) tableHeaders.add(i - 1);
  function add(start, end, kind) {
    while (end > start && !lines[end].trim()) end -= 1;
    const line = start + 1;
    const id = originalId(lines[start]);
    const old = previous.rows.find((row) => row.source === doc.file && row.originalLineOrSection === line);
    const originalLineKey = old?.originalLineKey ?? (old && !id ? old.key : `D/${doc.folder}/${slug(section)}-${line}`);
    const originalIdKey = id ? `D/${doc.folder}/${id}` : null;
    const occurrence = id ? (ids.get(id) ?? 0) + 1 : null;
    if (id) ids.set(id, occurrence);
    const key = id ? (occurrence === 1 ? originalIdKey : `${originalIdKey}-${line}`) : originalLineKey;
    const text = lines.slice(start, end + 1).join("\n");
    const sourceLineKeys = [];
    for (let n = start; n <= end; n += 1) {
      if (kind !== "section-container") covered.add(n);
      sourceLineKeys.push(`${doc.file}:${n + 1}`);
    }
    rows.push({
      key, source: doc.file, originalLineOrSection: line, objective: text,
      canonicalRequirement: null, owningFiles: [], status: "RUNTIME_GAP",
      evidenceRefs: [`${doc.file}:${line}${end > start ? `-${end + 1}` : ""}`],
      requiredProofClass: "SOURCE_READY",
      blocker: "Current SOURCE_READY source assessment is outstanding: reconcile this complete source block, its authority, owning behavior, overlaps, and required proof manually. Extraction/keywords/history are not a disposition or launch exclusion.",
      decisionOwner: "engineering (source assessment)",
      originalId: id, originalIdKey, originalIdOccurrence: occurrence, originalLineKey,
      sourceEndLine: end + 1, section, inventoryKind: kind, originalText: text, sourceLineKeys,
      metadata: {
        sourceAssessmentOutstanding: true, currentCandidateAssessed: false, authorityRefs: [],
        triageHint: "Conservative source block; normative applicability requires manual assessment.",
        keywordCues: keywordCues(`${section}\n${text}`),
        historicalExtraction: Object.hasOwn(old?.metadata ?? {}, "historicalExtraction") ? old.metadata.historicalExtraction : (old ? {
          key: old.key, objective: old.objective, status: old.status, evidenceRefs: old.evidenceRefs,
          requiredProofClass: old.requiredProofClass, blocker: old.blocker, isCurrentAssessment: false,
        } : null),
      },
    });
  }
  for (let i = 0; i < lines.length; i += 1) {
    const raw = lines[i];
    const text = raw.trim();
    if (!text) continue;
    if (i <= codeEnd) {
      if (/^\d+[.)]\s/.test(text)) add(i, i, "code-step");
      continue;
    }
    const h = heading(raw);
    if (h) {
      section = h[1].replace(/[*`]/g, "").trim();
      if (/^\d+\.\d+\s/.test(section)) {
        let end = i;
        while (end + 1 < lines.length && !heading(lines[end + 1])) end += 1;
        add(i, end, "section-container");
      }
      continue;
    }
    if (separator(raw) || tableDelimiter(raw) || tableHeaders.has(i)) continue;
    if (fence(raw)) {
      const marker = fence(raw)[1][0];
      let end = i + 1;
      while (end < lines.length && !(fence(lines[end])?.[1][0] === marker)) end += 1;
      if (end === lines.length) throw new Error(`${doc.file}:${i + 1}: unclosed fenced block`);
      add(i, end, "fenced-block");
      codeEnd = end;
      continue;
    }
    if (text.startsWith("|")) {
      add(i, i, "table-row");
      continue;
    }
    const item = list(raw);
    if (item) {
      const indent = item[1].length;
      let end = i;
      while (end + 1 < lines.length) {
        const next = lines[end + 1];
        const nextItem = list(next);
        if (heading(next) || separator(next) || next.trim().startsWith("|") || fence(next)) break;
        if (nextItem && nextItem[1].length <= indent) break;
        if (!lines[end].trim() && next.trim() && !nextItem && next.search(/\S/) <= indent) break;
        end += 1;
      }
      add(i, end, indent ? "child-list-item" : "list-item");
      continue;
    }
    if (covered.has(i)) continue;
    let end = i;
    while (end + 1 < lines.length && lines[end + 1].trim() && !heading(lines[end + 1]) && !list(lines[end + 1]) && !fence(lines[end + 1]) && !separator(lines[end + 1]) && !lines[end + 1].trim().startsWith("|")) end += 1;
    add(i, end, "paragraph");
  }
  for (const row of rows) {
    const parent = rows.filter((candidate) => candidate.inventoryKind === "list-item" && candidate.originalLineOrSection < row.originalLineOrSection && candidate.sourceEndLine >= row.sourceEndLine).at(-1);
    row.parentKey = parent?.key ?? null;
    row.childKeys = rows.filter((candidate) => candidate.originalLineOrSection > row.originalLineOrSection && candidate.sourceEndLine <= row.sourceEndLine).map((candidate) => candidate.key);
  }
  if (new Set(rows.map((row) => row.key)).size !== rows.length) throw new Error(`${doc.file}: key collision; never silently deduplicate`);
  if (new Set(rows.map((row) => row.originalLineKey)).size !== rows.length) throw new Error(`${doc.file}: original line key collision`);
  const unmapped = previous.rows.filter((old) => old.source === doc.file && !rows.some((row) => row.originalLineOrSection === old.originalLineOrSection));
  if (unmapped.length) throw new Error(`${doc.file}: prior provenance would be dropped: ${unmapped.map((row) => row.key).join(", ")}`);
  return { rows, coverage: { folder: doc.folder, file: doc.file, exists: true, sourceSha256: hash(bytes), obligationCount: rows.length, originalIdDefinitions: rows.filter((row) => row.originalId).map((row) => ({ id: row.originalId, line: row.originalLineOrSection, key: row.key })), repeatedOriginalIds: [...ids].filter(([, count]) => count > 1).map(([id, count]) => ({ id, count })) } };
}
const rows = [];
const documentCoverage = [];
for (const doc of DOCUMENTS) {
  const result = unitsFor(doc);
  if (!result.rows.length) throw new Error(`${doc.file}: zero inventory is not coverage`);
  rows.push(...result.rows);
  documentCoverage.push(result.coverage);
}
const output = {
  generatedAt: new Date().toISOString(), documentTotal: DOCUMENTS.length, obligationTotal: rows.length,
  counts: { RUNTIME_GAP: rows.length }, assessmentCompleteness: false, unresolvedCount: rows.length,
  documentCoverage, rows,
  notes: "Preliminary conservative logical-block inventory, including contextual/history blocks and overlapping parent/child containers. Every normative is retained, but actual applicability, duplicate/canonical relationships and current-source assessment remain manual. Counts are inventory candidates, not certified distinct product requirements. T019–T024 remain unresolved. No status or proof is inferred from words or source markers.",
};
fs.writeFileSync(outputPath, `${JSON.stringify(output, null, 2)}\n`);
console.log(JSON.stringify({ documentTotal: output.documentTotal, obligationTotal: rows.length, counts: output.counts, assessmentCompleteness: false, documentCoverage }, null, 2));
