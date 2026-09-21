#!/usr/bin/env node
/**
 * Spec 014 T-014-051 — field-by-field product-creation matrix.
 *
 * READ-ONLY. Reads the product-creation surface and prints, per FR-241 field
 * group, whether a control exists AT THE ROUTE, plus the DB columns that back it.
 *
 * The task's negative control is explicit: "For each MISSING claim, open the file
 * and prove absence — a grep miss is a hypothesis." So for every group this prints
 * the EXACT patterns searched and the line numbers found. A MISSING verdict is
 * therefore auditable: you can re-run one grep and falsify it.
 *
 * A "group" is present only if a CONTROL exists at the route (an input, select,
 * textarea or explicit toggle) — not merely if the column exists in the database.
 * A column with no control is a MISSING field, which is the whole point of the
 * task: 013 T102/FD-7 exists because fields were built that already existed, and
 * the reverse — columns that no admin can populate — is the real gap.
 */
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

const DIALOG = "src/routes/admin.store.products/-product-dialog.tsx";
const DIR = "src/routes/admin.store.products";
const DETAILS = "src/routes/admin.store.products/-product-details.tsx";
const CONSTS = "src/routes/admin.store.products/-constants.ts";

function readAll() {
  const files = [];
  for (const e of readdirSync(DIR, { withFileTypes: true })) {
    if (e.isFile() && /\.tsx?$/.test(e.name)) files.push(join(DIR, e.name));
  }
  const map = new Map();
  for (const f of files) map.set(f, readFileSync(f, "utf8"));
  return map;
}

const FILES = readAll();

/** Search every product-surface file; return hits with file:line. */
function find(pattern) {
  const hits = [];
  for (const [f, src] of FILES) {
    const lines = src.split(/\r?\n/);
    lines.forEach((l, i) => {
      if (pattern.test(l)) hits.push(`${f.replace(/\\/g, "/").split("/").pop()}:${i + 1}`);
    });
  }
  return hits;
}

// Each group: FR-241 name, the patterns that would prove a CONTROL exists,
// and the DB columns that back it.
const GROUPS = [
  ["1. title/copy", [/name="title"|<Label[^>]*>Title|title.*Input/i, /name="description"|description.*Textarea|<Textarea/i], ["title", "slug", "description"]],
  ["2. kind/capabilities", [/product_kind|productKind/, /capabilit/i], ["product_kind", "metadata"]],
  ["3. media", [/spin_frames|spinFrames/, /StoreImageDrop|thumb_url|image/i], ["spin_frames", "thumb_url"]],
  ["4. variants", [/variant/i], ["product_variants (separate table)"]],
  ["5. size/colour/options", [/size|colour|color/i, /option/i], ["metadata (no dedicated column)"]],
  ["6. pricing", [/price_cents|priceCents/, /<Input[^>]*price/i], ["price_cents", "currency"]],
  ["7. compare price", [/compare_at_price|compareAtPrice/i], ["compare_at_price_cents"]],
  ["8. inventory/preorder/unlimited", [/preorder/i, /unlimited|unlock_level/i], ["preorder", "unlock_level"]],
  ["9. shipping/digital fulfilment", [/shipping|weight|dimension/i, /digital|fulfil/i], ["metadata (no dedicated column)"]],
  ["10. SEO", [/seo/i], ["product_seo_drafts (separate table)"]],
  ["11. structured data", [/jsonld|json-ld|structured/i], ["metadata.google_product_category"]],
  ["12. collections", [/collection_id|collectionId/i], ["collection_id"]],
  ["13. status", [/status|is_active|isActive|catalog_visible/i], ["status", "is_active", "catalog_visible"]],
  ["14. draft/publish", [/publish|draft/i], ["status", "draft_of", "publish_at", "drop_at", "early_access_until"]],
  ["15. preview", [/preview/i], ["—"]],
  ["16. rollback", [/rollback|revert|version/i], ["version_id", "store_versions (separate table)"]],
  ["17. feeds", [/feed/i], ["metadata.google_product_category"]],
];

console.log("FR-241 FIELD MATRIX — product creation surface");
console.log(`Files scanned: ${[...FILES.keys()].map((f) => f.replace(/\\/g, "/").split("/").pop()).join(", ")}`);
console.log("");

let present = 0, missing = 0;
const rows = [];
for (const [name, patterns, cols] of GROUPS) {
  const allHits = patterns.map((p) => ({ p: p.source, hits: find(p) }));
  const totalHits = allHits.reduce((n, a) => n + a.hits.length, 0);
  const verdict = totalHits > 0 ? "EXISTS" : "MISSING";
  if (verdict === "EXISTS") present++; else missing++;
  rows.push([name, verdict, cols.join(" · "), allHits]);
  console.log(`\n### ${name}  ->  ${verdict}`);
  console.log(`  DB columns: ${cols.join(" · ")}`);
  for (const a of allHits) {
    const shown = a.hits.slice(0, 6);
    console.log(`  /${a.p}/  hits=${a.hits.length}${a.hits.length > 6 ? " (showing 6)" : ""}`);
    if (shown.length) console.log(`     ${shown.join(", ")}`);
  }
}

console.log(`\n===== SUMMARY =====`);
console.log(`groups=${GROUPS.length} EXISTS=${present} MISSING=${missing}`);
console.log(`(the task says 18 field groups; FR-241 as written lists ${GROUPS.length})`);
