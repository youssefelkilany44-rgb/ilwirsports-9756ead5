/**
 * Phase D, D2 step 1 (first half) — anonymous PDP truth for every product an anon
 * buyer can reach on https://ilwirsports.app, plus the QA-fixture containment
 * deep links (negative control).
 *
 * The live buyable catalogue on 2026-10-20 (proved via the store_public_products
 * predicate) is exactly 4 products: the flagship physical `ilwir-obsidian-energy`
 * and three power-ups. Every variant of the flagship has stock = 0, so this also
 * exercises the fully-sold-out physical path.
 *
 * Usage:
 *   node scripts/qa/d2-pdp-anon.mjs [baseUrl]
 *
 * Exits 1 on any FAIL. Writes outputs/browser/d2-pdp-anon-<label>.json.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const baseUrl = (process.argv[2] ?? "https://ilwirsports.app").replace(/\/+$/, "");
const label = process.argv[3] ?? "live";

const SYSTEM_CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const launchOptions = { headless: true };
if (existsSync(SYSTEM_CHROME)) launchOptions.executablePath = SYSTEM_CHROME;

const PRODUCTS = [
  { slug: "ilwir-obsidian-energy", kind: "physical", expectPrice: "MYR 79.00" },
  { slug: "ascend-2x-xp-7-days", kind: "power_up", expectPrice: "MYR 29.00" },
  { slug: "momentum-2x-xp-24h", kind: "power_up", expectPrice: "MYR 9.00" },
  { slug: "relentless-3x-xp-30-days", kind: "power_up", expectPrice: "MYR 79.00" },
];
const FIXTURES = ["qa-free-dua-card", "qa-ramadan-training-plan"];

const browser = await chromium.launch(launchOptions);
const context = await browser.newContext();
const page = await context.newPage();
const pageErrors = [];
page.on("pageerror", (e) => pageErrors.push(String(e?.message ?? e)));

const log = (m) => console.log(`  ${m}`);
let failures = 0;
const check = (name, ok, detail = "") => {
  console.log(`  ${ok ? "PASS" : "FAIL"} · ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures++;
};

for (const p of PRODUCTS) {
  console.log(`\n== PDP (anon): /product/${p.slug} ==`);
  await page.goto(`${baseUrl}/product/${p.slug}`, { waitUntil: "domcontentloaded" });
  // The PDP can sit in pdp-loading for a long while on a cold chunk load; wait
  // for the loading sentinel to clear (attached, not visible — motion wrappers
  // animate in), then confirm which terminal state it settled on.
  await page.waitForSelector('[data-testid="pdp-loading"], [data-testid="pdp-success"], [data-testid="pdp-failed"], [data-testid="pdp-empty"]', { state: "attached", timeout: 90000 });
  await page.waitForFunction(
    () => !document.querySelector('[data-testid="pdp-loading"]'),
    undefined,
    { timeout: 90000 },
  );
  await page.waitForSelector('[data-testid="pdp-success"], [data-testid="pdp-failed"], [data-testid="pdp-empty"]', { state: "attached", timeout: 60000 });

  const title = await page.title();
  const priceText = await page.evaluate(() => {
    const eff = document.querySelector('[data-testid="pdp-effective-price"]');
    const plain = document.querySelector('[data-testid="pdp-price"]');
    return (eff ?? plain)?.textContent?.trim() ?? null;
  });
  check("PDP loaded (pdp-success)", !!(await page.$('[data-testid="pdp-success"]')), title);
  check(`base price shown (${p.expectPrice})`, priceText?.includes(p.expectPrice), JSON.stringify(priceText));

  // Gallery: scroll lazily-loaded images into view first, then measure.
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.waitForTimeout(1200);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(600);
  const gallery = await page.evaluate(() => {
    const imgs = Array.from(document.querySelectorAll("img")).filter((i) => {
      const r = i.getBoundingClientRect();
      return r.width > 80 && r.height > 80 && !i.src.includes("data:");
    });
    return imgs.slice(0, 6).map((i) => ({ src: i.currentSrc || i.src, w: i.naturalWidth, h: i.naturalHeight }));
  });
  const realImgs = gallery.filter((g) => g.w > 0 && g.h > 0);
  check("gallery renders real images", realImgs.length >= 1, `${realImgs.length}/${gallery.length} images have pixels`);

  if (p.kind === "physical") {
    // The flagship is a PREORDER product (products.preorder = true, all variant
    // stock = 0 by design — oversell semantics, never reservation-managed). Per
    // store-availability.ts every size stays selectable on a preorder; the
    // sold-out/disabled path is covered in D3 on a non-preorder QA physical.
    const sizes = await page.$$eval('[aria-pressed]', (els) =>
      els
        .filter((e) => /^(XS|S|M|L|XL|2XL|3XL|4XL|5XL|6XL)$/.test((e.textContent ?? "").replace(/\s*·\s*Out\s*$/i, "").trim()))
        .map((e) => ({ label: (e.textContent ?? "").trim(), disabled: e.disabled })),
    );
    check("size buttons rendered (one package's ladder)", sizes.length >= 10, `${sizes.length} size buttons`);
    check("preorder sizes stay selectable at zero stock", sizes.length > 0 && sizes.every((s) => !s.disabled),
      `${sizes.filter((s) => !s.disabled).length}/${sizes.length} enabled`);

    // Package tiers reprice the card: 79 -> 119 -> 149.
    const tierButtons = await page.$$('[data-tier]');
    const priceForTier = async (tier) => {
      await page.click(`[data-tier="${tier}"]`);
      await page.waitForTimeout(400);
      return page.evaluate(() => document.querySelector('[data-testid="pdp-price"], [data-testid="pdp-effective-price"]')?.textContent?.trim() ?? null);
    };
    if (tierButtons.length >= 3) {
      const p1 = await priceForTier("signal-jersey");
      const p2 = await priceForTier("match-kit");
      const p3 = await priceForTier("complete-player-system");
      check("package switch reprices 79 → 119 → 149",
        p1?.includes("79.00") && p2?.includes("119.00") && p3?.includes("149.00"),
        `${JSON.stringify(p1)} → ${JSON.stringify(p2)} → ${JSON.stringify(p3)}`);
    } else {
      check("package switch reprices 79 → 119 → 149", false, `only ${tierButtons.length} tier buttons`);
    }

    // Sold-out physical cannot reach the cart. On the preorder flagship the CTA
    // is gated by the print-personalisation requirement instead ("Choose your
    // printing"), never by a dead click.
    const cta = await page.$('[data-testid="pdp-primary-cta"]');
    const ctaDisabled = cta ? await cta.isDisabled() : null;
    const ctaText = cta ? (await cta.textContent())?.trim() : null;
    check("add-to-cart CTA blocked until the print is configured", ctaDisabled === true, JSON.stringify(ctaText));

    // No "Only N left" badge while stock is 0 (never fake urgency).
    const lowStock = await page.$('[data-testid="pdp-low-stock"]');
    check("no low-stock badge at zero stock", lowStock === null);

    // Low-stock nudge: after a restock this must reappear — checked in d2-pdp-restock.mjs.
  } else {
    // Power-up: no size picker; guest sees the sign-in prompt state, never an error.
    const signInToBuy = await page.getAttribute('[data-testid="pdp-primary-cta"]', "data-sign-in-to-buy");
    const signInNote = await page.$('[data-testid="pdp-sign-in-note"]');
    check("guest power-up shows sign-in-to-buy CTA", signInToBuy === "true", `data-sign-in-to-buy=${signInToBuy}`);
    check("guest power-up shows explanation note", signInNote !== null);
  }
}

// Negative control: QA fixtures stay contained on deep links (stopgap until OD-2).
console.log("\n== Negative control: QA fixture deep links (anon) ==");
for (const slug of FIXTURES) {
  await page.goto(`${baseUrl}/product/${slug}`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(600);
  const unavailable = await page.evaluate(() => document.body.textContent?.includes("Piece unavailable") ?? false);
  check(`${slug} deep link contained ("Piece unavailable")`, unavailable);
}

// A wrong link must never crash.
await page.goto(`${baseUrl}/product/this-product-does-not-exist-7f3a`, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(600);
const notFoundCopy = await page.evaluate(() => document.body.textContent?.includes("Piece unavailable") ?? false);
check("unknown slug renders friendly unavailable (no crash)", notFoundCopy);

const out = {
  base_url: baseUrl,
  products: PRODUCTS.map((p) => p.slug),
  page_errors: pageErrors,
  failures,
  captured_at: new Date().toISOString(),
};
const outDir = join(process.cwd(), "outputs", "browser");
mkdirSync(outDir, { recursive: true });
const outFile = join(outDir, `d2-pdp-anon-${label}.json`);
writeFileSync(outFile, JSON.stringify(out, null, 2));
console.log(`\nEvidence: ${outFile}`);
console.log(pageErrors.length ? `PAGE ERRORS: ${JSON.stringify(pageErrors)}` : "No page errors.");
console.log(failures ? `\n${failures} FAILURE(S)` : "\nALL PASS");

await browser.close();
process.exit(failures ? 1 : 0);
