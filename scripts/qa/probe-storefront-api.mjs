/** Temp probe: capture the storefront server-fn response for /store. */
import { chromium } from "playwright";

const BASE = process.env.QA_BASE ?? "http://127.0.0.1:5299";
const CHROME =
  process.env.QA_CHROME ??
  "C:\\Users\\joo\\AppData\\Local\\ms-playwright\\chromium-1243\\chrome-win64\\chrome.exe";

const browser = await chromium.launch({
  executablePath: CHROME,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const ctx = await browser.newContext({ viewport: { width: 375, height: 812 } });
const page = await ctx.newPage();

const payloads = [];
page.on("response", async (r) => {
  const u = r.url();
  if (!u.includes("_server")) return;
  try {
    const j = await r.json();
    payloads.push({ url: u.slice(0, 120), status: r.status(), body: j });
  } catch {
    payloads.push({ url: u.slice(0, 120), status: r.status(), body: null });
  }
});

await page.goto(BASE + "/store", { waitUntil: "domcontentloaded", timeout: 60000 });
await page.waitForTimeout(8000);

for (const p of payloads) {
  console.log("=== ", p.status, p.url);
  const rows = Array.isArray(p.body) ? p.body : p.body?.products ?? null;
  if (Array.isArray(rows)) {
    for (const r of rows) {
      const v = (r.product_variants ?? [])[0] ?? {};
      console.log(
        `  ${r.slug} kind=${r.product_kind} status=${r.status} variants=${(r.product_variants ?? []).length} stock=${v.stock} available=${JSON.stringify(v.available)}`,
      );
    }
  } else {
    console.log("  body keys:", p.body ? Object.keys(p.body).slice(0, 10) : null);
  }
}
await browser.close();
