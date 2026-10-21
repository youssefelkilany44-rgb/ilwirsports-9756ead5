/**
 * Phase D, D2c — product feed truth on https://ilwirsports.app.
 *
 * For Google (XML), Meta and TikTok (CSV):
 *   - 200, correct content type, within 5 s
 *   - no QA fixture, no draft/archived, no zero-price or image-less item
 *   - every item: price matches the live PDP, availability matches stock,
 *     image URL loads (200), link opens the right PDP
 *   - a nonsense feed path is a 404 (negative control)
 *
 * Usage: node scripts/qa/d2-feeds.mjs [baseUrl]
 */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright";

const baseUrl = (process.argv[2] ?? "https://ilwirsports.app").replace(/\/+$/, "");
const SYSTEM_CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const launchOptions = { headless: true };
if (existsSync(SYSTEM_CHROME)) launchOptions.executablePath = SYSTEM_CHROME;

let failures = 0;
const check = (name, ok, detail = "") => {
  console.log(`  ${ok ? "PASS" : "FAIL"} · ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures++;
};

// Live catalogue truth on 2026-10-20 (store_public_products predicate).
const EXPECT = {
  "ilwir-obsidian-energy": { price: "79.00", availability: "preorder" },
  "ascend-2x-xp-7-days": { price: "29.00", availability: "in_stock" },
  "momentum-2x-xp-24h": { price: "9.00", availability: "in_stock" },
  "relentless-3x-xp-30-days": { price: "79.00", availability: "in_stock" },
};

const FEEDS = [
  { name: "google", path: "/api/public/store-feed/google.xml", type: "xml" },
  { name: "meta", path: "/api/public/store-feed/meta.csv", type: "csv" },
  { name: "tiktok", path: "/api/public/store-feed/tiktok.csv", type: "csv" },
];

const items = [];
for (const feed of FEEDS) {
  console.log(`\n== ${feed.name} feed ==`);
  const t0 = Date.now();
  const res = await fetch(`${baseUrl}${feed.path}`);
  const ms = Date.now() - t0;
  const body = await res.text();
  const ct = res.headers.get("content-type") ?? "";
  check("HTTP 200", res.status === 200, `HTTP ${res.status}`);
  check("served within 5 s", ms < 5000, `${ms} ms`);
  check(
    `content type is ${feed.type === "xml" ? "xml" : "csv"}`,
    feed.type === "xml" ? /xml/i.test(ct) : /csv/i.test(ct),
    ct,
  );
  check("no QA fixture in the feed", !/qa-|\[QA\]/i.test(body));

  if (feed.type === "xml") {
    const blocks = body.split(/<item>/i).slice(1);
    check("has items", blocks.length > 0, `${blocks.length} items`);
    for (const block of blocks) {
      const link = (block.match(/<g:link>\s*([^<]+?)\s*<\/g:link>/i) ?? [])[1] ?? "";
      const price = (block.match(/<g:price>\s*([\d.]+)\s*MYR/i) ?? block.match(/<g:price>\s*MYR\s*([\d.]+)/i) ?? [])[1] ?? "";
      const avail = (block.match(/<g:availability>\s*([^<]+?)\s*<\/g:availability>/i) ?? [])[1] ?? "";
      const image = (block.match(/<g:image_link>\s*([^<]+?)\s*<\/g:image_link>/i) ?? [])[1] ?? "";
      const title = (block.match(/<g:title>\s*([^<]+?)\s*<\/g:title>/i) ?? [])[1] ?? "";
      items.push({ feed: feed.name, link, price, avail, image, title });
    }
    const noLink = items.filter((i) => i.feed === feed.name && !i.link).length;
    check("every XML item carries a product link", noLink === 0, `${noLink} without <g:link>`);
  } else {
    // Quote-aware CSV split (descriptions contain commas).
    const parseCsv = (text) => {
      const rows = [];
      let row = [], cell = "", q = false;
      for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (q) {
          if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
          else if (ch === '"') q = false;
          else cell += ch;
        } else if (ch === '"') q = true;
        else if (ch === ",") { row.push(cell); cell = ""; }
        else if (ch === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
        else if (ch !== "\r") cell += ch;
      }
      if (cell.length || row.length) { row.push(cell); rows.push(row); }
      return rows.filter((r) => r.some((c) => c.trim()));
    };
    const rows = parseCsv(body);
    const header = (rows[0] ?? []).map((h) => h.trim().toLowerCase());
    check("has a header row", header.length > 3, header.slice(0, 6).join(","));
    check("has items", rows.length > 1, `${rows.length - 1} rows`);
    const get = (cells, names) => {
      const idx = header.findIndex((h) => names.some((n) => h === n));
      return idx >= 0 ? (cells[idx] ?? "").trim() : "";
    };
    for (const cells of rows.slice(1)) {
      items.push({
        feed: feed.name,
        link: get(cells, ["link", "url", "product_url"]),
        price: get(cells, ["price", "sale_price"]),
        avail: get(cells, ["availability", "stock_status"]),
        image: get(cells, ["image_link", "image_url", "image"]),
        title: get(cells, ["title"]),
      });
    }
  }
}

console.log("\n== Per-item checks (price / availability / image / link) ==");
// Variant-level rows: a product's packages carry different prices, so the
// price expectation is the SET of legitimate prices for that slug.
const PRICE_SETS = {
  "ilwir-obsidian-energy": ["79.00", "119.00", "149.00"],
};
const seen = new Set();
let itemFails = 0;
for (const it of items) {
  const slug = (it.link.match(/\/product\/([^/?#]+)/) ?? [])[1];
  if (!slug) { console.log(`  FAIL · unmappable item in ${it.feed}: ${it.link || "(no link)"}`); itemFails++; continue; }
  const exp = EXPECT[slug];
  if (!exp) { console.log(`  FAIL · unexpected item ${slug} in ${it.feed}`); itemFails++; continue; }
  const price = String(it.price).replace(/MYR/gi, "").replace(/,/g, "").trim();
  const allowedPrices = PRICE_SETS[slug] ?? [exp.price];
  const priceOk = allowedPrices.includes(price);
  const availOk = exp.availability === "preorder" ? /preorder|pre_order|pre-order/i.test(it.avail) : /in.?stock/i.test(it.avail);
  const key = `${it.feed}:${it.image}`;
  let imgOk = true;
  if (!seen.has(key)) {
    seen.add(key);
    const imgRes = it.image ? await fetch(it.image).catch(() => null) : null;
    imgOk = !!imgRes && imgRes.status === 200;
    if (!imgOk) console.log(`  FAIL · image ${it.image} → ${imgRes?.status ?? "none"}`);
  }
  if (!(priceOk && availOk && imgOk)) {
    itemFails++;
    console.log(`  FAIL · ${it.feed}/${slug} price=${price} avail=${it.avail} img=${imgOk}`);
  }
}
check("every feed item is price-, stock-, image- and link-true", itemFails === 0, `${itemFails} item(s) off of ${items.length} rows`);

console.log("\n== PDP link opens the right product (browser) ==");
const browser = await chromium.launch(launchOptions);
const page = await browser.newPage();
const slugs = [...new Set(items.map((i) => (i.link.match(/\/product\/([^/?#]+)/) ?? [])[1]).filter(Boolean))];
let linkFails = 0;
for (const slug of slugs) {
  let ok = false;
  let title = "";
  for (let attempt = 0; attempt < 2 && !ok; attempt++) {
    try {
      await page.goto(`${baseUrl}/product/${slug}`, { waitUntil: "domcontentloaded" });
      await page.waitForSelector('[data-testid="pdp-loading"], [data-testid="pdp-success"]', { state: "attached", timeout: 60000 });
      await page.waitForFunction(() => !document.querySelector('[data-testid="pdp-loading"]'), undefined, { timeout: 60000 });
      ok = !!(await page.$('[data-testid="pdp-success"]'));
      title = await page.title();
    } catch (e) {
      console.log(`  INFO · retry ${slug}: ${String(e?.message ?? e).slice(0, 80)}`);
    }
  }
  if (!ok) linkFails++;
  console.log(`  ${ok ? "PASS" : "FAIL"} · ${slug} → ${title}`);
}
check("every feed link renders its PDP", linkFails === 0, `${linkFails} broken`);
await browser.close();

console.log("\n== Negative control ==");
const nf = await fetch(`${baseUrl}/api/public/store-feed/not-a-real-feed.xml`);
check("nonsense feed path is 404", nf.status === 404, `HTTP ${nf.status}`);

const out = { items, item_fails: itemFails, link_fails: linkFails, failures, captured_at: new Date().toISOString() };
const outDir = join(process.cwd(), "outputs", "browser");
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "d2-feeds.json"), JSON.stringify(out, null, 2));
console.log(`\n${failures ? failures + " FAILURE(S)" : "ALL PASS"}`);
process.exit(failures ? 1 : 0);
