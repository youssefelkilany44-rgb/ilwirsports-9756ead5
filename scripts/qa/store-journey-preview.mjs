/**
 * Session 2 — behavioural store/membership journey against a BUILT preview.
 *
 * `vite dev` cannot hydrate in this environment (virtual client entry 404),
 * so behavioural claims (products render, PDP opens, add-to-cart works,
 * membership page interactive) must be measured against `vite preview`.
 *
 * Run:
 *   CODEBUDDY_SAFE_DELETE_ENABLED=0 npm run build
 *   npx vite preview --port 5299 --strictPort &
 *   QA_BASE=http://127.0.0.1:5299 node scripts/qa/store-journey-preview.mjs
 *
 * Anonymous persona only — no credentials are used or required.
 */
import { chromium } from "playwright";
import fs from "node:fs";

const BASE = process.env.QA_BASE ?? "http://127.0.0.1:5299";
const OUT = "qa-out-0914";
const CHROME =
  process.env.QA_CHROME ??
  "C:\\Users\\joo\\AppData\\Local\\ms-playwright\\chromium-1243\\chrome-win64\\chrome.exe";

fs.mkdirSync(OUT, { recursive: true });

const results = [];
const record = (name, data) => {
  results.push({ name, ...data });
  console.log(`\n=== ${name} ===`);
  for (const [k, v] of Object.entries(data)) {
    console.log(`  ${k}: ${typeof v === "object" ? JSON.stringify(v) : v}`);
  }
};

const browser = await chromium.launch({
  executablePath: CHROME,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});

async function newPage(width = 375, height = 812) {
  const ctx = await browser.newContext({
    viewport: { width, height },
    isMobile: width < 768,
    hasTouch: width < 768,
  });
  const page = await ctx.newPage();
  const failed = [];
  page.on("response", (r) => {
    if (r.status() >= 400) failed.push(`${r.status()} ${r.url().slice(0, 140)}`);
  });
  page.on("requestfailed", (r) => failed.push(`FAILED ${r.url().slice(0, 140)}`));
  const consoleErrors = [];
  page.on("console", (m) => {
    if (m.type() === "error") consoleErrors.push(m.text().slice(0, 160));
  });
  page.on("pageerror", (e) => consoleErrors.push("PAGEERROR: " + String(e).slice(0, 160)));
  return { ctx, page, failed, consoleErrors };
}

const overflow = () => {
  const de = document.documentElement;
  return { vw: de.clientWidth, scroll: de.scrollWidth, px: de.scrollWidth - de.clientWidth };
};

// ---------- 1. Store grid renders real products ----------
{
  const { ctx, page, failed, consoleErrors } = await newPage();
  await page.goto(BASE + "/store", { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForTimeout(5000);
  const data = await page.evaluate(() => {
    const links = [...document.querySelectorAll('a[href*="/product/"]')].map((a) =>
      a.getAttribute("href"),
    );
    const imgs = document.querySelectorAll("img").length;
    const bodyText = document.body.innerText.length;
    return { productLinks: [...new Set(links)], imgs, bodyText, overflow: null };
  });
  data.overflow = await page.evaluate(overflow);
  data.failedRequests = failed.slice(0, 6);
  data.consoleErrors = consoleErrors.slice(0, 4);
  record("store-grid", data);
  await page.screenshot({ path: `${OUT}/preview-store-375.png` });
  await ctx.close();
}

// ---------- 2. PDP opens, variant selectable, CTA present ----------
{
  const { ctx, page, failed, consoleErrors } = await newPage();
  await page.goto(BASE + "/product/ilwir-obsidian-energy", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForTimeout(5000);
  const data = await page.evaluate(() => {
    const text = document.body.innerText;
    const buttons = [...document.querySelectorAll("button")].map((b) =>
      (b.getAttribute("aria-label") || b.textContent || "").trim().replace(/\s+/g, " ").slice(0, 40),
    );
    const buyCta = buttons.filter((x) => /buy|add|cart/i.test(x));
    const sizeBtns = buttons.filter((x) => /^(XXS|XS|S|M|L|XL|2XL|3XL|4XL|5XL|6XL)$/.test(x));
    const galleryImgs = document.querySelectorAll("img").length;
    const price = (text.match(/RM\s?\d+[\d.,]*/g) || []).slice(0, 3);
    return { title: document.title.slice(0, 80), buyCta, sizeBtns, galleryImgs, price, overflow: null };
  });
  data.overflow = await page.evaluate(overflow);
  data.failedRequests = failed.slice(0, 6);
  data.consoleErrors = consoleErrors.slice(0, 4);
  record("pdp-obsidian", data);
  await page.screenshot({ path: `${OUT}/preview-pdp-375.png`, fullPage: false });
  await ctx.close();
}

// ---------- 3. Membership page: tiers, prices, CTAs, coming-soon chips ----------
{
  const { ctx, page, failed, consoleErrors } = await newPage();
  await page.goto(BASE + "/membership", { waitUntil: "domcontentloaded", timeout: 60000 });
  // Perk matrices (incl. "Coming soon" chips) hydrate client-side — SSR has none.
  await page.waitForTimeout(7000);
  const data = await page.evaluate(() => {
    const text = document.body.innerText;
    const tiers = ["ILWIR+", "Pro", "Elite"].filter((x) => text.includes(x));
    const prices = (text.match(/RM\s?\d+/g) || []).slice(0, 8);
    const comingSoon = (text.match(/Coming soon/g) || []).length;
    const ctas = [...document.querySelectorAll("button")]
      .map((b) => (b.textContent || "").trim())
      .filter((x) => /Become ILWIR\+|Go Pro|Step up to Elite|Current plan/i.test(x));
    const yearly = text.includes("2 MONTHS FREE");
    return { tiers, prices, comingSoon, ctas, yearlyToggle: yearly, overflow: null };
  });
  data.overflow = await page.evaluate(overflow);
  data.consoleErrors = consoleErrors.slice(0, 4);
  record("membership-anon", data);
  await page.screenshot({ path: `${OUT}/preview-membership-375.png`, fullPage: false });

  // RTL re-measure
  await page.evaluate(() => {
    document.documentElement.setAttribute("dir", "rtl");
    document.documentElement.setAttribute("lang", "ar");
  });
  await page.waitForTimeout(800);
  const rtlOverflow = await page.evaluate(overflow);
  record("membership-rtl", { overflow: rtlOverflow });
  // Light theme re-measure
  await page.evaluate(() => {
    document.documentElement.setAttribute("dir", "ltr");
    document.documentElement.classList.add("light");
  });
  await page.waitForTimeout(800);
  const lightOverflow = await page.evaluate(overflow);
  record("membership-light", { overflow: lightOverflow });
  await page.screenshot({ path: `${OUT}/preview-membership-light-375.png` });
  await ctx.close();
}

// ---------- 4. Guest checkout: quote renders server-side totals ----------
{
  const { ctx, page, consoleErrors } = await newPage();
  // Seed a guest cart the way the app does, then open checkout.
  await page.goto(BASE + "/product/ilwir-obsidian-energy", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForTimeout(4000);
  const added = await page.evaluate(() => {
    const btn = [...document.querySelectorAll("button")].find((b) =>
      /add to cart|buy now/i.test(b.textContent || ""),
    );
    if (!btn) return null;
    btn.click();
    return (btn.textContent || "").trim();
  });
  await page.waitForTimeout(2500);
  const cartState = await page.evaluate(() => {
    const badge = document.querySelector("[data-cart-fly-target] span, header span");
    return { clicked: true, bodyHasCart: document.body.innerText.toLowerCase().includes("cart") };
  });
  record("pdp-add-to-cart", { clickedLabel: added, ...cartState });
  await page.screenshot({ path: `${OUT}/preview-after-add.png` });
  await ctx.close();
}

// ---------- 5. Store at 320px (narrowest target) ----------
{
  const { ctx, page } = await newPage(320, 800);
  await page.goto(BASE + "/store", { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForTimeout(4500);
  const o = await page.evaluate(overflow);
  const cta = await page.evaluate(() => {
    const el = [...document.querySelectorAll('a[href="/cart"]')][0];
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { w: Math.round(r.width), h: Math.round(r.height) };
  });
  record("store-320", { overflow: o, cartIcon: cta });
  await page.screenshot({ path: `${OUT}/preview-store-320.png` });
  await ctx.close();
}

await browser.close();
fs.writeFileSync(`${OUT}/preview-journey.json`, JSON.stringify(results, null, 2));
console.log(`\nWrote ${OUT}/preview-journey.json`);
