import fs from "node:fs";

/**
 * Counts hardcoded user-facing strings in a route file.
 *  1. JSX text nodes, including ones that wrap across lines (matched over the
 *     whole file, since a text node cannot contain `<`, `>` or `{`).
 *  2. literal props: title / placeholder / label / aria-label / alt.
 * Anything already inside t(...) is a `{}` expression and never matches.
 */
const PROPS = ["title", "placeholder", "label", "aria-label", "alt", "aria-description"];

function isCopy(raw) {
  const t = raw.replace(/\s+/g, " ").trim();
  if (t.length < 2) return false;
  if (!/[A-Za-z]/.test(t)) return false;
  if (/[;=]|=>|\breturn\b|\bfunction\b|\bconst\b|\bimport\b/.test(t)) return false;
  if (/^[a-z][a-z0-9]*(-[a-z0-9]+)+$/.test(t)) return false; // css token
  if (/^[A-Z0-9_]{2,}$/.test(t)) return false; // CONSTANT
  return true;
}

function lineOf(src, index) {
  return src.slice(0, index).split("\n").length;
}

let grand = 0;
for (const f of process.argv.slice(2)) {
  if (!fs.existsSync(f)) {
    console.log(`\n### ${f} MISSING`);
    continue;
  }
  const src = fs.readFileSync(f, "utf8");
  const found = [];

  for (const m of src.matchAll(/>([^<>{}]+)</g)) {
    if (!isCopy(m[1])) continue;
    found.push({ line: lineOf(src, m.index), kind: "text", v: m[1].replace(/\s+/g, " ").trim() });
  }

  for (const p of PROPS) {
    const re = new RegExp(`${p}="([^"]{2,160})"`, "g");
    for (const m of src.matchAll(re)) {
      if (!isCopy(m[1])) continue;
      found.push({ line: lineOf(src, m.index), kind: p, v: m[1] });
    }
  }

  found.sort((a, b) => a.line - b.line);
  grand += found.length;
  console.log(`\n### ${f.split("/").pop()}  count=${found.length}`);
  for (const x of found) console.log(`  ${x.line}\t${x.kind}\t${x.v}`);
}
console.log(`\nTOTAL=${grand}`);
