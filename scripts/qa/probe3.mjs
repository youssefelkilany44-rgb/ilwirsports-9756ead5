import { chromium } from "playwright";
const BASE = process.env.QA_BASE ?? "http://127.0.0.1:5299";
const browser = await chromium.launch({ executablePath: "C://Users//joo//AppData//Local//ms-playwright//chromium-1243//chrome-win64//chrome.exe", args: ["--no-sandbox"] });
const page = await (await browser.newContext({ viewport: { width: 375, height: 812 } })).newPage();
await page.goto(BASE + "/store", { waitUntil: "domcontentloaded", timeout: 60000 });
await page.waitForTimeout(8000);
await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
await page.waitForTimeout(2000);
const r = await page.evaluate(() => {
  const text = document.body.innerText;
  const rail = [...document.querySelectorAll("section")].find((s) => /POWER-UPS/i.test(s.textContent || ""));
  return {
    hasMomentum: text.includes("Momentum"),
    hasAscend: text.includes("Ascend"),
    hasRelentless: text.includes("Relentless"),
    railCardCount: rail ? rail.querySelectorAll(":scope > div").length : -1,
    railText: rail ? rail.textContent.slice(0, 700) : "NO RAIL",
  };
});
console.log(JSON.stringify(r, null, 2));
await browser.close();
