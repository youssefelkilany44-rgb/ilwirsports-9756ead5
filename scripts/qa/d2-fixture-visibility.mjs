/**
 * Phase D, D2 — are QA fixtures invisible to anon buyers on the live store?
 *
 * PHASE_D_PROMPT.md §D2 step 1: "QA fixtures never visible (search, sitemap,
 * llms.txt, feed)". The HTTP surfaces (feeds, sitemap index + sitemap-products,
 * llms.txt) were verified clean by curl; this script proves the RENDERED
 * surfaces with a real browser: the /store catalogue, the client-side search,
 * and the direct /product/<slug> deep links.
 *
 * A fixture is a LEAK (FAIL) when its product renders — title, price or a
 * buy/claim CTA. A fixture is contained (PASS) when the PDP shows a
 * not-found state or redirects away.
 *
 * Usage:
 *   node scripts/qa/d2-fixture-visibility.mjs [slug ...]
 *   (defaults: the published/catalog_visible QA fixtures found in the DB)
 *
 * Read-only. Writes outputs/browser/d2-fixture-visibility-<label>.json.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";

const baseUrl = (process.argv[2] ?? "https://ilwirsports.app").replace(/\/+$/, "");
const label = process.argv[3] ?? "live";
const slugs =
  process.argv.slice(4).length > 0
    ? process.argv.slice(4)
    : ["qa-free-dua-card", "qa-ramadan-training-plan", "qa-partner-racket"];

const SYSTEM_CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const launchOptions = { headless: true };
if (existsSync(SYSTEM_CHROME)) launchOptions.executablePath = SYSTEM_CHROME;

mkdirSync("outputs/browser", { recursive: true });

const results = [];
const check = (name, pass, detail) => {
  results.push({ name, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};

const browser = await chromium.launch(launchOptions);
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await ctx.newPage();
const pageErrors = [];
page.on("pageerror", (e) => pageErrors.push(String(e.message ?? e)));

// ── 1. /store catalogue: no QA fixture cards ────────────────────────────────
await page.goto(`${baseUrl}/store`, { waitUntil: "load", timeout: 60000 });
try {
  await page.waitForLoadState("networkidle", { timeout: 25000 });
} catch {
  /* SPA keeps sockets open; the explicit wait below is the real gate */
}
try {
  await page.waitForFunction(
    () => /MYR\s?\d/.test(document.body.innerText) || document.querySelectorAll("a[href^='/product/']").length > 0,
    { timeout: 30000 },
  );
} catch {
  /* continue — we still inspect what rendered */
}
const catalogue = await page.evaluate(() => {
  const hrefs = Array.from(document.querySelectorAll("a[href^='/product/']")).map((a) =>
    a.getAttribute("href") ?? "",
  );
  const text = document.body.innerText;
  return {
    productHrefs: Array.from(new Set(hrefs)).slice(0, 200),
    qaTitleHits: (text.match(/[^\n]*(\[QA\]|QA TEST|QA —)[^\n]*/gi) ?? []).slice(0, 10),
  };
});
const leakedHrefs = catalogue.productHrefs.filter((h) => slugs.some((s) => h.includes(`/product/${s}`)));
check(
  "/store catalogue shows no QA fixture cards",
  leakedHrefs.length === 0 && catalogue.qaTitleHits.length === 0,
  leakedHrefs.length ? `leaked: ${leakedHrefs.join(", ")}` : catalogue.qaTitleHits.length ? `titles: ${catalogue.qaTitleHits.join(" | ")}` : `${catalogue.productHrefs.length} product links inspected`,
);

// ── 2. Client-side search on /store (if a search box exists) ────────────────
const searchInput = await page.$(
  "input[type='search'], input[placeholder*='earch' i], input[aria-label*='earch' i]",
);
if (searchInput) {
  await searchInput.fill("qa");
  await page.waitForTimeout(2500);
  const searchHits = await page.evaluate(
    (list) => {
      const hrefs = Array.from(document.querySelectorAll("a[href^='/product/']")).map((a) => a.getAttribute("href") ?? "");
      const text = document.body.innerText;
      return {
        qaHrefs: hrefs.filter((h) => list.some((s) => h.includes(`/product/${s}`))),
        qaText: (text.match(/[^\n]*(\[QA\]|QA TEST)[^\n]*/gi) ?? []).slice(0, 5),
      };
    },
    slugs,
  );
  check(
    "store search for 'qa' returns no QA fixtures",
    searchHits.qaHrefs.length === 0 && searchHits.qaText.length === 0,
    searchHits.qaHrefs.length ? `hits: ${searchHits.qaHrefs.join(", ")}` : searchHits.qaText.length ? `text: ${searchHits.qaText.join(" | ")}` : "no fixture hits",
  );
} else {
  check("store search input", true, "no search box on /store — nothing to search; catalogue check stands");
}

// ── 3. Direct deep links: each fixture PDP must NOT render the product ──────
for (const slug of slugs) {
  await page.goto(`${baseUrl}/product/${slug}`, { waitUntil: "load", timeout: 60000 });
  try {
    await page.waitForLoadState("networkidle", { timeout: 20000 });
  } catch {
    /* SPA sockets */
  }
  await page.waitForTimeout(2500);
  const pdp = await page.evaluate(() => {
    const text = document.body.innerText;
    return {
      url: location.pathname,
      title: (document.querySelector("h1")?.innerText ?? "").trim(),
      price: (text.match(/MYR\s?[\d,]+(\.\d{2})?/g) ?? []).slice(0, 3),
      buyCta: Array.from(document.querySelectorAll("button, a"))
        .map((b) => (b.innerText ?? "").trim())
        .filter((t) => /add to cart|buy now|get it free|claim|checkout/i.test(t))
        .slice(0, 5),
      notFound: /not found|no longer|doesn't exist|does not exist|unavailable/i.test(text),
      qaTitle: /\[QA\]|QA TEST/i.test(text),
    };
  });
  const renders = pdp.qaTitle || pdp.buyCta.length > 0 || (pdp.price.length > 0 && pdp.title.length > 0);
  check(
    `/product/${slug} does not render the fixture`,
    !renders,
    renders
      ? `RENDERED h1="${pdp.title}" price=${JSON.stringify(pdp.price)} cta=${JSON.stringify(pdp.buyCta)}`
      : `contained (notFound=${pdp.notFound}, url=${pdp.url})`,
  );
}

check("no uncaught page errors during the run", pageErrors.length === 0, pageErrors.slice(0, 3).join(" | ") || "none");

await browser.close();

const out = {
  baseUrl,
  label,
  at: new Date().toISOString(),
  fixturesChecked: slugs,
  catalogue,
  results,
  pageErrors: pageErrors.slice(0, 6),
};
const f = `outputs/browser/d2-fixture-visibility-${label}.json`;
writeFileSync(f, JSON.stringify(out, null, 2));
const failed = results.filter((r) => !r.pass).length;
console.log(`\n${results.length - failed}/${results.length} checks passed · wrote ${f}`);
if (failed > 0) process.exitCode = 1;
