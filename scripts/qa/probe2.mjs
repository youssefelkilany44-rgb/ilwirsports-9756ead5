import { chromium } from "playwright";
const BASE = process.env.QA_BASE ?? "http://127.0.0.1:5299";
const browser = await chromium.launch({ executablePath: "C://Users//joo//AppData//Local//ms-playwright//chromium-1243//chrome-win64//chrome.exe", args: ["--no-sandbox"] });
const page = await (await browser.newContext({ viewport: { width: 375, height: 812 } })).newPage();
const hits = [];
page.on("response", async (r) => {
  if (!r.url().includes("_server")) return;
  try { const t = await r.text(); if (t.includes("slug")) hits.push(t); } catch {}
});
await page.goto(BASE + "/store", { waitUntil: "domcontentloaded", timeout: 60000 });
await page.waitForTimeout(8000);
for (const h of hits.slice(0, 2)) {
  const i = h.indexOf("momentum");
  console.log("len=", h.length, "momentum@", i);
  if (i >= 0) console.log(h.slice(i - 200, i + 400));
  const a = h.indexOf("ascend");
  console.log("ascend@", a);
  if (a >= 0) console.log(h.slice(a - 150, a + 500));
  console.log("=====");
}
console.log("hits:", hits.length);
await browser.close();
