/**
 * Static audit: find places where a `<button>` / `<motion.button>` /
 * `<Button>` ancestor likely contains another `<button>` / Radix trigger
 * (which renders as a `<button>`), which the React 19 hydration checker
 * flags as:
 *
 *   "In HTML, <button> cannot be a descendant of <button>."
 *
 * This is a heuristic, not an AST analysis — it greps each component file
 * for a button-ancestor open tag followed (before the matching close) by
 * a likely button-child. False positives are expected; the goal is to
 * surface the worst offenders so we can fix them by hand.
 *
 * Usage:
 *   node scripts/audit-nested-buttons.mjs
 *
 * Exit code is always 0 — this is an advisory report, not a CI gate.
 */
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";

const ANCESTOR_OPEN = /<(?:motion\.)?[Bb]utton\b[^>]*>/g;
const CHILD_PATTERNS = [
  /<button\b/,
  /<motion\.button\b/,
  /<DropdownMenuTrigger\b/,
  /<PopoverTrigger\b/,
  /<TooltipTrigger\b/,
  /<SheetTrigger\b/,
  /<DialogTrigger\b/,
  /<AlbumManageMenu\b/, // known-bad: renders <button> internally
];

function matchingCloseIndex(src, openIdx, tagName) {
  // naive forward scan that tracks open/close of the same tag
  const openRe = new RegExp(`<${tagName}\\b[^>]*>`, "g");
  const closeRe = new RegExp(`</${tagName}>`, "g");
  openRe.lastIndex = openIdx + 1;
  closeRe.lastIndex = openIdx + 1;
  let depth = 1;
  while (depth > 0) {
    const o = openRe.exec(src);
    const c = closeRe.exec(src);
    if (!c) return -1;
    if (o && o.index < c.index) {
      depth++;
      closeRe.lastIndex = o.index + 1;
    } else {
      depth--;
      if (depth === 0) return c.index;
      openRe.lastIndex = c.index + 1;
    }
  }
  return -1;
}

const files = execSync(`git ls-files 'src/**/*.tsx'`, { encoding: "utf8" })
  .split("\n")
  .filter(Boolean);

const findings = [];
for (const rel of files) {
  const src = readFileSync(rel, "utf8");
  for (const m of src.matchAll(ANCESTOR_OPEN)) {
    const tag = m[0].slice(1).match(/^[A-Za-z.]+/)[0]; // e.g. motion.button
    const baseTag = tag.includes(".") ? tag : tag.toLowerCase();
    const closeIdx = matchingCloseIndex(src, m.index, baseTag);
    if (closeIdx === -1) continue;
    const inner = src.slice(m.index + m[0].length, closeIdx);
    const hits = CHILD_PATTERNS.filter((re) => re.test(inner)).map(
      (re) => re.source,
    );
    if (hits.length === 0) continue;
    const line = src.slice(0, m.index).split("\n").length;
    findings.push({ file: rel, line, ancestor: tag, children: hits });
  }
}

findings.sort((a, b) => b.children.length - a.children.length);
console.error(`[audit-nested-buttons] suspicious ancestors: ${findings.length}`);
for (const f of findings.slice(0, 30)) {
  console.error(
    `  ${f.file}:${f.line}  <${f.ancestor}>  contains: ${f.children.join(", ")}`,
  );
}
if (findings.length > 30) {
  console.error(`  …and ${findings.length - 30} more`);
}
