#!/usr/bin/env node
/**
 * T022 â€” 009 inventory gate (spec 009 Phase 6).
 *
 * Asserts over the committed W0 inventory, not over the database:
 *   1. exactly 91 rows are classified (README.md table)
 *   2. zero UNCLASSIFIED rows
 *   3. zero UNLABELLED class-D rows (every D must carry its intentional-demo label)
 *   4. zero remaining class-C rows
 *   5. every FR declared in spec.md is referenced by at least one task in tasks.md
 *
 * CONTROL (SC-007): the gate must be observed FAILING. Run
 *   node specs/009-admin-operating-surface/analyze.mjs --control-removed-row
 * which deletes one classified row in-memory and asserts the gate catches it.
 * A gate never seen to fail is decoration.
 *
 * Exit 0 = all assertions hold. Exit 1 = list of violations.
 * NOTE: a FAIL on assertion 4 (class-C present) is the gate WORKING â€” it
 * means T014's dead control is still unresolved. Do not "fix" the gate by
 * weakening it; fix the surface.
 */
import fs from "node:fs";
import path from "node:path";

const specDir = path.resolve(import.meta.dirname);
const readme = fs.readFileSync(path.join(specDir, "inventory/README.md"), "utf8");
const tasks = fs.readFileSync(path.join(specDir, "tasks.md"), "utf8");
const spec = fs.readFileSync(path.join(specDir, "spec.md"), "utf8");

const failures = [];

// â”€â”€ 1+2. row count and no UNCLASSIFIED â”€â”€
const rowLines = readme.split("\n").filter((l) => /^\| admin\./.test(l.trim()));
// â”€â”€ control hook: deliberately removed row â”€â”€
// --control-removed-row deletes one classified row in-memory. The expected
// result is STILL exit 1, now with "row count: found 90" â€” that FAILING run
// is the SC-007 control proof that this gate actually bites.
if (process.argv.includes("--control-removed-row")) {
  rowLines.pop();
}

if (rowLines.length !== 91) {
  failures.push(`row count: found ${rowLines.length}, required exactly 91`);
}
const unclassified = rowLines.filter((l) => /\| UNCLASSIFIED \|/.test(l));
if (unclassified.length > 0) {
  failures.push(`UNCLASSIFIED rows: ${unclassified.length}`);
}

// â”€â”€ 3. class-D rows must be labelled â”€â”€
const dRows = rowLines.filter((l) => /\| D \|/.test(l));
const unlabelledD = dRows.filter(
  (l) => !/localStorage|demo|sample|placeholder|intentional|label/i.test(l),
);
if (unlabelledD.length > 0) {
  failures.push(
    `unlabelled class-D rows: ${unlabelledD.length} (every D must state it is intentional demo data)`,
  );
}

// â”€â”€ 4. zero remaining class-C â”€â”€
const cRows = rowLines.filter((l) => /\| C \|/.test(l));
if (cRows.length > 0) {
  failures.push(
    `remaining class-C rows: ${cRows.length} (${cRows.map((l) => l.split("|")[1].trim()).join(", ")}) â€” the gate holds until T014 resolves them`,
  );
}

// â”€â”€ 5. every spec FR referenced by a task â”€â”€
const specFRs = [...new Set((spec.match(/FR-\d{3}/g) ?? []))].sort();
const unreferenced = specFRs.filter((fr) => !tasks.includes(fr));
if (unreferenced.length > 0) {
  failures.push(`FRs with no referencing task: ${unreferenced.join(", ")}`);
}

if (failures.length > 0) {
  console.log("FAIL â€” 009 inventory gate violations:");
  for (const f of failures) console.log(`  - ${f}`);
  console.log(`(rows=${rowLines.length} unclassified=${unclassified.length} unlabelledD=${unlabelledD.length} classC=${cRows.length} unreferencedFR=${unreferenced.length})`);
  process.exit(1);
}
console.log(`OK â€” 91 rows classified, zero unclassified, zero unlabelled-D, zero class-C, all ${specFRs.length} spec FRs referenced by tasks.`);
