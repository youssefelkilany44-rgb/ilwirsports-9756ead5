// Compute the Obsidian Energy draft's readiness score from the measured row
// facts + the exact check weights in admin-articles.functions.ts (kind=store
// -> the six geography checks are excluded by usesGeographyChecks).
const GEO = new Set(["sport", "country", "country_sport", "city", "clubs", "sessions"]);
const checks = [
  ["product_linked", 12, false, "0 /product/ links in body_md (product-linked edge)"],
  ["product_cta", 6, false, "pdpLinksInBody = 0 (no markdown link to a product page)"],
  ["author_profile", 8, false, "no /authors/ profile page evidence — author_name set but profile graph edge missing"],
  ["internal_links", 6, false, "1 internal link in body (needs >= 2)"],
  ["body_length", 8, true, "1359 normalized words (>= 600)"],
  ["faq", 6, true, "5 FAQ entries (>= 3)"],
  ["duplicate_exact", 6, true, "only draft with this content — no exact duplicate"],
  ["duplicate_near", 6, true, "no near-duplicate draft present (single candidate)"],
  ["hero", 6, false, "hero_url is null — 'AI hero' never generated"],
  ["author_set", 4, true, 'author_name = "ILWIR Editorial"'],
];
let total = 0, earned = 0;
for (const [key, w, ok] of checks) {
  if (GEO.has(key)) continue;
  total += w;
  if (ok) earned += w;
  console.log(`${ok ? "PASS" : "FAIL"}  ${key.padEnd(16)} +${ok ? w : 0}/${w}`);
}
const score = Math.round((earned / total) * 100);
console.log(`\nstore-kind total available: ${total} pts`);
console.log(`earned: ${earned}  ->  score ${score}/100`);
console.log(`verdict: ${score >= 80 ? "ok (publish allowed)" : score >= 60 ? "warn (allowed with warnings)" : "BLOCK (< 60)"}`);
