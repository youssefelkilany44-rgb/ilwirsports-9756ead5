// Bounded UX probe: overflow + console errors + screenshots, warm dev server.
// Usage: node probe.mjs (expects http://127.0.0.1:5199 up)
import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";

const BASE = process.env.PROBE_BASE || "http://127.0.0.1:5199";
const OUT = process.env.PROBE_OUT || "test-results/wave2-ux";
mkdirSync(OUT, { recursive: true });

const ROUTES = (process.env.PROBE_ROUTES || "/,/store,/compete,/clubs,/sessions,/membership").split(",");
const VPS = (process.env.PROBE_VPS || "375x667,1280x800").split(",").map((s) => {
  const [width, height] = s.split("x").map(Number);
  return { name: `w${width}`, width, height };
});

const browser = await chromium.launch({
  executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const results = [];
const VIEWPORTS = VPS;
for (const vp of VIEWPORTS) {
  for (const route of ROUTES) {
    const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height } });
    const errors = [];
    page.on("pageerror", (e) => errors.push("pageerror: " + String(e).split("\n")[0]));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push("console: " + m.text().slice(0, 200));
    });
    const url = BASE + route;
    let status = "ok";
    let metrics = null;
    try {
      await page.goto(url, { waitUntil: "load", timeout: 90000 });
      await page.waitForTimeout(6000);
      metrics = await page.evaluate(() => ({
        innerWidth: window.innerWidth,
        scrollWidth: document.documentElement.scrollWidth,
        bodyScrollWidth: document.body ? document.body.scrollWidth : null,
        h1: (document.querySelector("h1") || {}).textContent?.slice(0, 80) || null,
        mains: document.querySelectorAll("main").length,
      }));
      const tag = route === "/" ? "home" : route.slice(1);
      await page.screenshot({ path: `${OUT}/${tag}-${vp.name}.png` });
    } catch (e) {
      status = "NAV_FAIL: " + String(e).split("\n")[0].slice(0, 160);
    }
    const overflow =
      metrics && metrics.scrollWidth > metrics.innerWidth
        ? metrics.scrollWidth - metrics.innerWidth
        : 0;
    results.push({ route, viewport: vp.name, status, overflowPx: overflow, metrics, errors: errors.slice(0, 8) });
    console.log(`${route} @${vp.name}: ${status} overflow=${overflow}px errors=${errors.length}`);
    await page.close();
  }
}
await browser.close();
writeFileSync(`${OUT}/browser-qa.json`, JSON.stringify({ base: BASE, at: new Date().toISOString(), results }, null, 2));
const bad = results.filter((r) => r.status !== "ok" || r.overflowPx > 0);
console.log(`\nDONE ${results.length} probes, ${bad.length} need attention`);
