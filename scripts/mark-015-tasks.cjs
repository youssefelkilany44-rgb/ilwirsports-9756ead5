/**
 * Mark Spec 015 tasks in tasks.md.
 *   node mark-015-tasks.cjs T001 T002 ...        -> [ ] to [x]
 *   node mark-015-tasks.cjs --runtime T050 ...   -> [ ] to [✓]
 *   node mark-015-tasks.cjs --blocked T091 ...   -> [ ] to [!]
 * Unknown ids are reported, never silently skipped.
 */
const fs = require("node:fs");
const path = require("node:path");

const tasksFile = path.resolve(
  process.argv[2] === "--file"
    ? process.argv[3]
    : "specs/015-omni-store-competition-hardening/tasks.md",
);
const rest = process.argv.slice(2).filter((a) => a !== "--file" && a !== tasksFile);

let mode = "x";
const ids = [];
for (const arg of rest) {
  if (arg === "--runtime") mode = "\u2713";
  else if (arg === "--blocked") mode = "!";
  else ids.push(arg);
}

let src = fs.readFileSync(tasksFile, "utf8");
let marked = 0;
const missing = [];
for (const id of ids) {
  const needle = `- [ ] ${id} `;
  if (!src.includes(needle)) {
    missing.push(id);
    continue;
  }
  src = src.replace(needle, `- [${mode}] ${id} `);
  marked++;
}
fs.writeFileSync(tasksFile, src);
console.log(`marked ${marked}/${ids.length} as [${mode}]`);
if (missing.length) console.log("NOT FOUND:", missing.join(" "));
