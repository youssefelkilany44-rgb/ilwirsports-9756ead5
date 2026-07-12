#!/usr/bin/env node
/**
 * UK sitemap + OG regression check.
 *
 * Run after deploy (or locally against the dev server):
 *   node scripts/check-uk-sitemap.mjs                       # localhost:8080
 *   node scripts/check-uk-sitemap.mjs https://ilwirsports.app
 *
 * Verifies:
 *   - /sitemap-uk.xml returns exactly 180 <loc> entries
 *   - every <url> carries en-GB, en, and x-default <xhtml:link>
 *   - /sitemap.xml index references sitemap-uk.xml
 *   - a sampled /og/$sportCity returns image/svg+xml
 * Exits non-zero on any failure.
 */
const base = process.argv[2] ?? "http://localhost:8080";
const EXPECTED = 180;
const REQUIRED_HREFLANG = ["en-GB", "en", "x-default"];

function fail(msg) {
  console.error(`✗ ${msg}`);
  process.exitCode = 1;
}
function ok(msg) {
  console.log(`✓ ${msg}`);
}

async function get(path, accept = "*/*") {
  const r = await fetch(`${base}${path}`, { headers: { accept } });
  return { status: r.status, ct: r.headers.get("content-type") ?? "", body: await r.text() };
}

const uk = await get("/sitemap-uk.xml", "application/xml");
if (uk.status !== 200) fail(`sitemap-uk.xml HTTP ${uk.status}`);
else ok(`sitemap-uk.xml HTTP 200`);

const locs = uk.body.match(/<loc>/g) ?? [];
if (locs.length !== EXPECTED) fail(`expected ${EXPECTED} <loc>, got ${locs.length}`);
else ok(`${locs.length} URLs`);

// Validate hreflang block on every <url>
const urlBlocks = uk.body.split("<url>").slice(1);
let missing = 0;
for (const block of urlBlocks) {
  for (const lang of REQUIRED_HREFLANG) {
    if (!new RegExp(`hreflang="${lang}"`).test(block)) {
      missing++;
      break;
    }
  }
}
if (missing)
  fail(`${missing}/${urlBlocks.length} <url> blocks missing required hreflang alternates`);
else ok(`hreflang alternates valid on all ${urlBlocks.length} URLs`);

// Index references the UK child sitemap
const idx = await get("/sitemap.xml", "application/xml");
if (!idx.body.includes("sitemap-uk.xml"))
  fail("sitemap.xml index does not reference sitemap-uk.xml");
else ok("sitemap index references sitemap-uk.xml");

// Sampled OG image
const og = await get("/og/futsal-london");
if (og.status !== 200 || !og.ct.includes("svg")) fail(`/og/futsal-london → ${og.status} ${og.ct}`);
else ok(`/og/futsal-london → ${og.ct}`);

if (process.exitCode) {
  console.error("\nUK SEO regression FAILED");
} else {
  console.log("\nUK SEO regression OK");
}
