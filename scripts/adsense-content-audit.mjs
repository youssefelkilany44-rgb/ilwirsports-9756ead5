#!/usr/bin/env node
/**
 * scripts/adsense-content-audit.mjs
 *
 * scripts/adsense-probe.mjs proves the AdSense integration is wired: ads.txt,
 * the loader, the meta tag and a real slot id. This audit measures the other
 * side of public readiness: what a crawler finds behind each submitted URL and
 * whether the advertised sitemap surface is internally trustworthy.
 *
 * It is a SAMPLING probe against production. Keep --per-section modest; this
 * hits the owner's live site.
 *
 *   node scripts/adsense-content-audit.mjs
 *   node scripts/adsense-content-audit.mjs --per-section 8 --json
 *
 * It never submits anything or decides Google's review outcome. It exits 1
 * when the evidence is incomplete or contradictory, including an advertised
 * child sitemap with zero URLs.
 */

import { pathToFileURL } from "node:url";

const TARGET = process.env.TARGET_URL || "https://ilwirsports.app";
const DEFAULT_PER_SECTION = 6;
const args = process.argv.slice(2);
const parsedPerSection = Number(args[args.indexOf("--per-section") + 1]);
const perSection =
  Number.isInteger(parsedPerSection) && parsedPerSection > 0
    ? parsedPerSection
    : DEFAULT_PER_SECTION;
const asJson = args.includes("--json");

/**
 * Google does not publish a character cutoff. These local measurement bands
 * describe the observed page shape only; they are not Google's approval bar.
 */
const THIN = 800;
const SPARSE = 1500;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function get(url, fetchImpl = fetch) {
  const response = await fetchImpl(url, { headers: { "user-agent": "ILWIR-content-audit/1.0" } });
  return {
    status: response.status,
    body: await response.text(),
    robotsTag: response.headers.get("x-robots-tag") ?? "",
  };
}

function locs(xml) {
  return [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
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

function hasHtmlNoindex(html) {
  return [...html.matchAll(/<meta\b[^>]*>/gi)].some((match) => {
    const tag = match[0];
    const name = tag.match(/\bname=["']([^"']+)["']/i)?.[1]?.toLowerCase();
    const content = tag.match(/\bcontent=["']([^"']*)["']/i)?.[1] ?? "";
    return (
      (name === "robots" || name === "googlebot" || name === "googlebot-news") &&
      /\bnoindex\b/i.test(content)
    );
  });
}

const CURRENCY = /\b(RM|MYR|SGD|S\$|USD|US\$|EUR|€|GBP|£|AED|IDR|Rp)\b/g;

function duplicateGroups(pages, field) {
  const grouped = new Map();
  for (const page of pages) {
    const value = page[field];
    if (value) grouped.set(value, [...(grouped.get(value) ?? []), page.url]);
  }
  return [...grouped].filter(([, urls]) => urls.length > 1);
}

/**
 * Summarize observed evidence. Failed responses are not content and must not
 * inflate the thin-page estimate or make a broken audit look complete.
 */
export function summarizeAudit(report) {
  const pages = report.flatMap((section) => section.pages);
  const successfulPages = pages.filter((page) => page.status === 200);
  const emptyReport = report.length === 0;
  const emptySections = report.filter((section) => section.declared === 0);
  const noindexedSections = report.filter((section) =>
    /noindex/i.test(section.sectionRobotsTag ?? ""),
  );
  const noindexedPages = pages.filter(
    (page) => page.noindexHtml || /noindex/i.test(page.robotsTag ?? ""),
  );
  const failedSections = report.filter((section) => section.sectionStatus !== 200);
  const failedPages = pages.filter((page) => page.status !== 200);
  const sampledThin = successfulPages.filter((page) => page.chars < THIN).length;
  const sampledSparse = successfulPages.filter(
    (page) => page.chars >= THIN && page.chars < SPARSE,
  ).length;
  const sampled = pages.length;
  const sampledOk = successfulPages.length;
  const estimateComplete =
    report.length > 0 &&
    report.every(
      (section) => section.sectionStatus === 200 && section.sampled === section.sampledOk,
    );
  const estimatedThin = estimateComplete
    ? report.reduce(
        (sum, section) =>
          sum +
          (section.sampledOk
            ? Math.round((section.thin / section.sampledOk) * section.declared)
            : 0),
        0,
      )
    : null;
  const totalDeclared = report.reduce((sum, section) => sum + section.declared, 0);
  const blockingFindings = [
    ...(emptyReport ? ["empty audit report"] : []),
    ...emptySections.map((section) => `empty sitemap: ${section.section}`),
    ...noindexedPages.map((page) => `noindex page: ${page.url}`),
    ...failedSections.map((section) => `sitemap HTTP ${section.sectionStatus}: ${section.section}`),
    ...failedPages.map((page) => `page HTTP ${page.status}: ${page.url}`),
  ];

  return {
    totalDeclared,
    sampled,
    sampledOk,
    sampledThin,
    sampledSparse,
    estimatedThin,
    duplicateTitles: duplicateGroups(successfulPages, "title"),
    duplicateDescriptions: duplicateGroups(successfulPages, "description"),
    flags: {
      emptyReport,
      emptySections: emptySections.map((section) => section.section),
      noindexedSections: noindexedSections.map((section) => section.section),
      noindexedPages: noindexedPages.map((page) => page.url),
      failedSections: failedSections.map((section) => section.section),
      failedPages: failedPages.map((page) => page.url),
    },
    blockingFindings,
    exitCode: blockingFindings.length > 0 ? 1 : 0,
  };
}

export async function collectAudit({
  target = TARGET,
  perSection: requestedPerSection = DEFAULT_PER_SECTION,
  fetchImpl = fetch,
  sleepImpl = sleep,
} = {}) {
  const indexUrl = `${target.replace(/\/$/, "")}/sitemap.xml`;
  const index = await get(indexUrl, fetchImpl);
  if (index.status !== 200) throw new Error(`sitemap index HTTP ${index.status} at ${indexUrl}`);

  const sections = locs(index.body);
  if (sections.length === 0) throw new Error(`no sitemap sections at ${indexUrl}`);

  const sampleSize =
    Number.isInteger(requestedPerSection) && requestedPerSection > 0
      ? requestedPerSection
      : DEFAULT_PER_SECTION;
  const report = [];

  for (const section of sections) {
    const name = section.split("/").pop().replace(".xml", "");
    const listing = await get(section, fetchImpl);
    const urls = locs(listing.body);
    // Evenly spaced sample, so a section is not judged by its first N rows.
    const step = Math.max(1, Math.floor(urls.length / sampleSize));
    const sample = urls.filter((_, i) => i % step === 0).slice(0, sampleSize);

    const pages = [];
    for (const url of sample) {
      const page = await get(url, fetchImpl);
      const text = visibleText(page.body);
      pages.push({
        url,
        status: page.status,
        chars: text.length,
        title: title(page.body),
        description: meta(page.body, "description"),
        currencies: [...new Set((text.match(CURRENCY) ?? []).map((c) => c.toUpperCase()))],
        locale: url.match(/ilwirsports\.app\/([a-z]{2}-[a-z]{2})\//)?.[1] ?? null,
        robotsTag: page.robotsTag,
        noindexHtml: hasHtmlNoindex(page.body),
      });
      await sleepImpl(120);
    }

    const successfulPages = pages.filter((page) => page.status === 200);
    const lengths = successfulPages.map((page) => page.chars).sort((a, b) => a - b);
    report.push({
      section: name,
      sectionStatus: listing.status,
      sectionRobotsTag: listing.robotsTag,
      declared: urls.length,
      sampled: pages.length,
      sampledOk: successfulPages.length,
      median: lengths[Math.floor(lengths.length / 2)] ?? 0,
      min: lengths[0] ?? 0,
      max: lengths.at(-1) ?? 0,
      thin: successfulPages.filter((page) => page.chars < THIN).length,
      sparse: successfulPages.filter((page) => page.chars >= THIN && page.chars < SPARSE).length,
      nonOk: pages.filter((page) => page.status !== 200).length,
      pages,
    });
  }

  return { target, THIN, SPARSE, report, ...summarizeAudit(report) };
}

function printHumanReport(result) {
  const {
    target,
    THIN: thin,
    SPARSE: sparse,
    report,
    totalDeclared,
    sampledThin,
    sampled,
    sampledOk,
    estimatedThin,
    duplicateTitles,
    duplicateDescriptions,
    flags,
    blockingFindings,
  } = result;

  console.log(`=============== AdSense content audit — ${target} ===============`);
  console.log(`thin < ${thin} chars of visible text · sparse < ${sparse}\n`);
  console.log("section        declared  sampled   median     min     max   thin  sparse  non-200");
  for (const section of report) {
    console.log(
      `${section.section.padEnd(15)}${String(section.declared).padStart(6)}${String(section.sampled).padStart(9)}` +
        `${String(section.median).padStart(9)}${String(section.min).padStart(8)}${String(section.max).padStart(8)}` +
        `${String(section.thin).padStart(7)}${String(section.sparse).padStart(8)}${String(section.nonOk).padStart(9)}`,
    );
  }
  console.log(`\nURLs submitted to Google: ${totalDeclared}`);
  const estimateLabel =
    estimatedThin === null ? "unavailable (incomplete sample)" : `~${estimatedThin}`;
  console.log(
    `Thin in successful sample: ${sampledThin}/${sampledOk}. Sampled responses: ${sampled}; estimated thin across the sitemap: ${estimateLabel}.`,
  );

  const mixed = report
    .flatMap((section) => section.pages)
    .filter((page) => page.locale && page.currencies.length > 0);
  if (mixed.length) {
    console.log(
      "\nLocale x currency seen (a page in one market quoting another's money is a quality flag):",
    );
    for (const page of mixed)
      console.log(`  ${page.locale}  ${page.currencies.join(",")}  ${page.url}`);
  }

  if (duplicateTitles.length) {
    console.log(`\nDuplicate <title> across ${duplicateTitles.length} groups:`);
    for (const [value, urls] of duplicateTitles.slice(0, 8))
      console.log(`  "${value.slice(0, 70)}"  x${urls.length}`);
  }
  if (duplicateDescriptions.length) {
    console.log(`\nDuplicate meta description across ${duplicateDescriptions.length} groups:`);
    for (const [value, urls] of duplicateDescriptions.slice(0, 8))
      console.log(`  "${value.slice(0, 70)}"  x${urls.length}`);
  }
  if (flags.emptySections.length) {
    console.log("\nEmpty child sitemaps (advertised but submitting zero URLs):");
    for (const name of flags.emptySections) {
      const section = report.find((item) => item.section === name);
      console.log(`  ${name}  HTTP ${section?.sectionStatus ?? "unknown"}`);
    }
  }
  if (flags.noindexedSections.length) {
    console.log("\nChild sitemaps served with X-Robots-Tag noindex:");
    for (const name of flags.noindexedSections) {
      const section = report.find((item) => item.section === name);
      console.log(`  ${name}  ${section?.sectionRobotsTag ?? ""}`);
    }
  }
  if (flags.noindexedPages.length) {
    console.log("\nSubmitted pages carrying noindex:");
    for (const url of flags.noindexedPages) console.log(`  ${url}`);
  }
  if (blockingFindings.length) {
    console.error("\nAUDIT FAILED — public sitemap evidence is incomplete or contradictory:");
    for (const finding of blockingFindings) console.error(`  ${finding}`);
  }
  console.log(
    "\nThis is a sample of the LIVE site. It never resubmits anything or decides Google's review outcome.",
  );
}

export async function main({
  target = TARGET,
  perSection: requestedPerSection = perSection,
  asJson: json = asJson,
} = {}) {
  try {
    const result = await collectAudit({ target, perSection: requestedPerSection });
    if (json) console.log(JSON.stringify(result, null, 2));
    else printHumanReport(result);
    if (result.exitCode !== 0) process.exitCode = result.exitCode;
    return result;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`FAIL audit: ${message}`);
    process.exitCode = 1;
    return null;
  }
}

const isMainModule = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMainModule) await main();
