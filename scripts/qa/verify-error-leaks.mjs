/**
 * Session 2 — verifies the two raw-error-leak fixes against a built preview:
 *  1. /store must NOT render infra error text (env vars, SUPABASE_) anywhere
 *     in the DOM (toast leak → query-client userMessage TECHNICAL_MESSAGE gate).
 *  2. PDP error card must show the friendly card WITHOUT the raw error.message
 *     pre block (production build → import.meta.env.DEV is false).
 *  3. /membership "Coming soon" chips: dump where they actually live in the DOM.
 *
 * Run: QA_BASE=http://127.0.0.1:5299 node scripts/qa/verify-error-leaks.mjs
 */
import { chromium } from "playwright";

const BASE = process.env.QA_BASE ?? "http://127.0.0.1:5299";
const CHROME =
  process.env.QA_CHROME ??
  "C:\\Users\\joo\\AppData\\Local\\ms-playwright\\chromium-1243\\chrome-win64\\chrome.exe";

const browser = await chromium.launch({
  executablePath: CHROME,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});

async function scan(url, waitMs = 8000) {
  const ctx = await browser.newContext({ viewport: { width: 375, height: 812 } });
  const page = await ctx.newPage();
  await page.goto(BASE + url, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForTimeout(waitMs);
  const out = await page.evaluate(() => {
    const all = [...document.querySelectorAll("body *")];
    const leak = all
      .filter((el) => el.children.length === 0)
      .map((el) => el.textContent || "")
      .filter((t) => /environment variable|SUPABASE_|SERVICE_ROLE|Lovable Cloud/i.test(t))
      .slice(0, 5);
    const coming = all
      .filter((el) => el.children.length === 0 && /coming/i.test(el.textContent || ""))
      .map((el) => `${el.tagName}.${String(el.className).slice(0, 60)} :: ${(el.textContent || "").trim().slice(0, 50)}`)
      .slice(0, 12);
    return {
      leakCount: leak.length,
      leakSamples: leak,
      hasSnagCard: document.body.innerText.includes("This piece hit a snag"),
      comingCount: coming.length,
      coming,
    };
  });
  console.log(`\n=== ${url} ===`);
  console.log(JSON.stringify(out, null, 2));
  await ctx.close();
}

await scan("/store");
await scan("/product/ilwir-obsidian-energy");
await scan("/membership");
await browser.close();
