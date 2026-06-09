#!/usr/bin/env node
/**
 * Asserts retention/rotation of public/seo-audit-history.json:
 *   - count never exceeds SEO_HISTORY_MAX_ENTRIES (default 200)
 *   - no entry older than SEO_HISTORY_MAX_AGE_DAYS (default 90)
 *   - timestamps are valid ISO strings and monotonic-friendly (parseable)
 *
 * Run in CI after scripts/seo-audit.mjs. Exits 1 on failure.
 */
import { readFileSync, existsSync } from "node:fs";

const FILE = "public/seo-audit-history.json";
const MAX_ENTRIES = Number(process.env.SEO_HISTORY_MAX_ENTRIES ?? 200);
const MAX_AGE_DAYS = Number(process.env.SEO_HISTORY_MAX_AGE_DAYS ?? 90);

if (!existsSync(FILE)) {
  console.log(`${FILE} not found — treating as empty (OK).`);
  process.exit(0);
}

let history;
try {
  history = JSON.parse(readFileSync(FILE, "utf8"));
} catch (e) {
  console.error(`${FILE} is not valid JSON: ${e.message}`);
  process.exit(1);
}

if (!Array.isArray(history)) {
  console.error(`${FILE} must be a JSON array`);
  process.exit(1);
}

const errors = [];
if (history.length > MAX_ENTRIES) {
  errors.push(`length ${history.length} > SEO_HISTORY_MAX_ENTRIES ${MAX_ENTRIES}`);
}

const cutoff = Date.now() - MAX_AGE_DAYS * 86400_000;
const tooOld = history.filter((h) => {
  const t = new Date(h?.ts ?? "").getTime();
  return Number.isNaN(t) || t < cutoff;
});
if (tooOld.length) {
  errors.push(
    `${tooOld.length} entr(ies) older than ${MAX_AGE_DAYS} days or with invalid ts ` +
      `(first: ${JSON.stringify(tooOld[0]?.ts ?? null)})`,
  );
}

const badTs = history.filter((h) => Number.isNaN(new Date(h?.ts ?? "").getTime()));
if (badTs.length) errors.push(`${badTs.length} entr(ies) with unparseable ts`);

if (errors.length) {
  console.error(`History retention check FAILED:`);
  for (const e of errors) console.error(" -", e);
  process.exit(1);
}

console.log(
  `History retention OK — ${history.length}/${MAX_ENTRIES} entries, ` +
    `newest=${history[history.length - 1]?.ts}, oldest=${history[0]?.ts}`,
);
