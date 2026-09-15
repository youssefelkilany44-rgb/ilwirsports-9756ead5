import { chromium } from "playwright";
const BASE = process.env.QA_BASE ?? "http://127.0.0.1:5299";
const browser = await chromium.launch({ executablePath: "C://Users//joo//AppData//Local//ms-playwright//chromium-1243//chrome-win64//chrome.exe", args: ["--no-sandbox"] });
const page = await (await browser.newContext({ viewport: { width: 375, height: 812 } })).newPage();
let payload = null;
page.on("response", async (r) => {
  if (!r.url().includes("_server")) return;
  try { const t = await r.text(); if (t.includes('"available"')) payload = t; } catch {}
});
await page.goto(BASE + "/store", { waitUntil: "domcontentloaded", timeout: 60000 });
await page.waitForTimeout(8000);
if (!payload) { console.log("NO available in any payload"); }
else {
  // find each slug and the first "available" after it
  for (const slug of ["ascend-2x-xp-7-days", "relentless-3x-xp-30-days", "momentum-2x-xp-24h", "ilwir-obsidian-energy"]) {
    const i = payload.indexOf(slug);
    const seg = payload.slice(i, i + 3000);
    const m = seg.match(/"available"[^}]{0,120}/);
    const st = seg.match(/"total_stock"[^,]{0,40}/);
    console.log(slug, "=>", m ? m[0].slice(0, 120) : "no available", "|", st ? st[0] : "");
  }
}
await browser.close();
