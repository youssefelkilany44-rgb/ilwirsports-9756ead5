#!/usr/bin/env node
/**
 * scripts/adsense-content-audit.mjs
 *
 * scripts/adsense-probe.mjs already proves the AdSense INTEGRATION is wired:
 * ads.txt, the loader, the meta tag and a real slot id. It passes. It has always
 * passed. It cannot fail for the reason the application was actually rejected,
 * because Google's review is about whether the site is finished and worth
 * reading — "sufficient valuable original content", "a complete site", "good
 * navigation" — not about whether the tag is installed.
 *
 * So this measures the thing the other probe cannot see: how much real content a
 * crawler finds behind each URL the sitemap submits, and how much of it is
 * duplicated.
 *
 * It is a SAMPLING probe against production. Keep --per-section modest; this
 * hits the owner's live site.
 *
 *   node scripts/adsense-content-audit.mjs
 *   node scripts/adsense-content-audit.mjs --per-section 8 --json
 *
 * It reports, it does not decide, and it never touches the AdSense console.
 */

const TARGET = process.env.TARGET_URL || "https://ilwirsports.app";
const args = process.argv.slice(2);
const perSection = Number(args[args.indexOf("--per-section") + 1]) || 6;
const asJson = args.includes("--json");

/**
 * Google has no published character count, and inventing one would be a fake
 * number. These are chosen from what the pages themselves contain: a venue page
 * with no sessions renders ~500 characters of chrome and nothing else, while a
 * blog post renders several thousand. THIN is "there is a template here and
 * almost nothing in it"; SPARSE is "there is something, but a reader would not
 * call it an article".
 */
const THIN = 800;
const SPARSE = 1500;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function get(url) {
  const response = await fetch(url, { headers: { "user-agent": "ILWIR-content-audit/1.0" } });
  return {
    status: response.status,
    body: await response.text(),
    robotsTag: response.headers.get("x-robots-tag") ?? "",
  };
}

/** Visible text only: no scripts, no styles, no tags, collapsed whitespace. */
function visibleText(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&[a-z]+;|&#x?[0-9a-f]+;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function meta(html, name) {
  const match =
    html.match(new RegExp(`<meta[^>]+name=["']${name}["'][^>]+content=["']([^"']*)["']`, "i")) ??
    html.match(new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]+name=["']${name}["']`, "i"));
  return match?.[1]?.trim() ?? "";
}

function title(html) {
  return html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.trim() ?? "";
}

const CURRENCY = /\b(RM|MYR|SGD|S\$|USD|US\$|EUR|€|GBP|£|AED|IDR|Rp)\b/g;

async function main() {
  const index = await get(`${TARGET}/sitemap.xml`);
  const sections = [...index.body.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  if (sections.length === 0) {
    console.error(`FAIL no sitemap sections at ${TARGET}/sitemap.xml`);
    process.exitCode = 1;
    return;
  }

  const report = [];
  const seenTitles = new Map();
  const seenDescriptions = new Map();

  for (const section of sections) {
    const name = section.split("/").pop().replace(".xml", "");
    const listing = await get(section);
    const urls = [...listing.body.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    // Evenly spaced sample, so a section is not judged by its first N rows.
    const step = Math.max(1, Math.floor(urls.length / perSection));
    const sample = urls.filter((_, i) => i % step === 0).slice(0, perSection);

    const pages = [];
    for (const url of sample) {
      const page = await get(url);
      const text = visibleText(page.body);
      const pageTitle = title(page.body);
      const description = meta(page.body, "description");
      const currencies = [...new Set((text.match(CURRENCY) ?? []).map((c) => c.toUpperCase()))];
      const locale = url.match(/ilwirsports\.app\/([a-z]{2}-[a-z]{2})\//)?.[1] ?? null;
      pages.push({ url, status: page.status, chars: text.length, title: pageTitle, description, currencies, locale });
      if (pageTitle) seenTitles.set(pageTitle, [...(seenTitles.get(pageTitle) ?? []), url]);
      if (description) seenDescriptions.set(description, [...(seenDescriptions.get(description) ?? []), url]);
      await sleep(120);
    }

    const lengths = pages.map((p) => p.chars).sort((a, b) => a - b);
    report.push({
      section: name,
      sectionStatus: listing.status,
      sectionRobotsTag: listing.robotsTag,
      declared: urls.length,
      sampled: pages.length,
      median: lengths[Math.floor(lengths.length / 2)] ?? 0,
      min: lengths[0] ?? 0,
      max: lengths.at(-1) ?? 0,
      thin: pages.filter((p) => p.chars < THIN).length,
      sparse: pages.filter((p) => p.chars >= THIN && p.chars < SPARSE).length,
      nonOk: pages.filter((p) => p.status !== 200).length,
      pages,
    });
  }

  const duplicateTitles = [...seenTitles].filter(([, urls]) => urls.length > 1);
  const duplicateDescriptions = [...seenDescriptions].filter(([, urls]) => urls.length > 1);
  const totalDeclared = report.reduce((sum, r) => sum + r.declared, 0);
  const sampledThin = report.reduce((sum, r) => sum + r.thin, 0);
  const sampled = report.reduce((sum, r) => sum + r.sampled, 0);
  // Extrapolated by section share, and labelled as an estimate, because the
  // sample is a sample. The declared counts are exact.
  const estimatedThin = report.reduce(
    (sum, r) => sum + (r.sampled ? Math.round((r.thin / r.sampled) * r.declared) : 0),
    0,
  );

  if (asJson) {
    console.log(JSON.stringify({ target: TARGET, THIN, SPARSE, totalDeclared, estimatedThin, report, duplicateTitles, duplicateDescriptions }, null, 2));
    return;
  }

  // LANE D: an empty child sitemap (declared 0) or one served with an
  // X-Robots-Tag: noindex is a submission-quality flag on its own — it means
  // the index advertises a section with nothing (or nothing indexable) in it.
  const emptySections = report.filter((r) => r.declared === 0);
  const noindexedSections = report.filter((r) => /noindex/i.test(r.sectionRobotsTag ?? ""));

  console.log(`=============== AdSense content audit — ${TARGET} ===============`);
  console.log(`thin < ${THIN} chars of visible text · sparse < ${SPARSE}\n`);
  console.log("section        declared  sampled   median     min     max   thin  sparse  non-200");
  for (const r of report) {
    console.log(
      `${r.section.padEnd(15)}${String(r.declared).padStart(6)}${String(r.sampled).padStart(9)}` +
        `${String(r.median).padStart(9)}${String(r.min).padStart(8)}${String(r.max).padStart(8)}` +
        `${String(r.thin).padStart(7)}${String(r.sparse).padStart(8)}${String(r.nonOk).padStart(9)}`,
    );
  }
  console.log(`\nURLs submitted to Google: ${totalDeclared}`);
  console.log(`Thin in sample: ${sampledThin}/${sampled}. Estimated thin across the sitemap: ~${estimatedThin}.`);

  const mixed = report.flatMap((r) => r.pages).filter((p) => p.locale && p.currencies.length > 0);
  if (mixed.length) {
    console.log("\nLocale x currency seen (a page in one market quoting another's money is a quality flag):");
    for (const page of mixed) console.log(`  ${page.locale}  ${page.currencies.join(",")}  ${page.url}`);
  }

  if (duplicateTitles.length) {
    console.log(`\nDuplicate <title> across ${duplicateTitles.length} groups:`);
    for (const [value, urls] of duplicateTitles.slice(0, 8)) console.log(`  "${value.slice(0, 70)}"  x${urls.length}`);
  }
  if (duplicateDescriptions.length) {
    console.log(`\nDuplicate meta description across ${duplicateDescriptions.length} groups:`);
    for (const [value, urls] of duplicateDescriptions.slice(0, 8)) console.log(`  "${value.slice(0, 70)}"  x${urls.length}`);
  }
  if (emptySections.length) {
    console.log(`\nEmpty child sitemaps (advertised but submitting zero URLs):`);
    for (const r of emptySections) console.log(`  ${r.section}  HTTP ${r.sectionStatus}`);
  }
  if (noindexedSections.length) {
    console.log(`\nChild sitemaps served with X-Robots-Tag noindex:`);
    for (const r of noindexedSections) console.log(`  ${r.section}  ${r.sectionRobotsTag}`);
  }
  console.log("\nThis is a sample of the LIVE site. It reports; it does not resubmit anything.");
}

await main();
