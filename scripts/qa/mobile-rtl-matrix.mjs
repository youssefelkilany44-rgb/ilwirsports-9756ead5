/**
 * Session 2 — real browser QA. Measures the DOM; does not grep source.
 * Run: node qa-live-0914.mjs
 */
import { chromium } from "playwright";
import fs from "node:fs";

const BASE = process.env.QA_BASE ?? "http://localhost:8080";
const OUT = "qa-out-0914";
const VIEWPORTS = [
  { w: 320, h: 800, name: "320" },
  { w: 375, h: 812, name: "375" },
  { w: 430, h: 932, name: "430" },
  { w: 768, h: 1024, name: "768" },
];
const ROUTES = ["/", "/store", "/cart", "/deen", "/sessions", "/clubs"];

fs.mkdirSync(OUT, { recursive: true });

const probe = () => {
  const de = document.documentElement;
  const vw = de.clientWidth;
  const overflowPx = de.scrollWidth - vw;

  // Elements whose box exceeds the viewport horizontally.
  const offenders = [];
  for (const el of document.querySelectorAll("body *")) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    const right = r.right + window.scrollX;
    if (right > vw + 1 || r.left + window.scrollX < -1) {
      const cs = getComputedStyle(el);
      if (cs.position === "fixed" || cs.visibility === "hidden" || cs.display === "none") continue;
      offenders.push({
        tag: el.tagName.toLowerCase(),
        cls: (el.className || "").toString().slice(0, 70),
        right: Math.round(right),
        left: Math.round(r.left + window.scrollX),
        w: Math.round(r.width),
      });
      if (offenders.length >= 6) break;
    }
  }

  // Tap targets: interactive elements smaller than 44px in either axis.
  const small = [];
  const sel = 'button, a[href], [role="button"], input[type="submit"], select, textarea';
  for (const el of document.querySelectorAll(sel)) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === "hidden" || cs.display === "none" || cs.pointerEvents === "none") continue;
    if (r.width < 44 || r.height < 44) {
      small.push({
        tag: el.tagName.toLowerCase(),
        label: (el.getAttribute("aria-label") || el.textContent || "").trim().slice(0, 34),
        w: Math.round(r.width),
        h: Math.round(r.height),
      });
    }
  }

  return {
    vw,
    docScrollWidth: de.scrollWidth,
    overflowPx,
    offenders,
    smallCount: small.length,
    smallSample: small.slice(0, 5),
    dir: de.getAttribute("dir"),
    lang: de.getAttribute("lang"),
    title: document.title,
  };
};

// chrome-headless-shell fails to launch in this environment
// ("Invalid file descriptor to ICU data received"). Playwright 1.61.1 also wants
// chromium-1228 while only chromium-1243 is installed, so point at it directly.
const CHROME =
  process.env.QA_CHROME ??
  "C:\\Users\\joo\\AppData\\Local\\ms-playwright\\chromium-1243\\chrome-win64\\chrome.exe";
const browser = await chromium.launch({
  executablePath: CHROME,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const results = [];

for (const vp of VIEWPORTS) {
  const ctx = await browser.newContext({
    viewport: { width: vp.w, height: vp.h },
    deviceScaleFactor: 1,
    isMobile: vp.w < 768,
    hasTouch: vp.w < 768,
  });
  const page = await ctx.newPage();
  const consoleErrors = [];
  page.on("console", (m) => {
    if (m.type() === "error") consoleErrors.push(m.text().slice(0, 160));
  });
  page.on("pageerror", (e) => consoleErrors.push("PAGEERROR: " + String(e).slice(0, 160)));

  for (const route of ROUTES) {
    const rec = { viewport: vp.name, route, ltr: null, rtl: null, finalUrl: "", consoleErrors: [] };
    try {
      await page.goto(BASE + route, { waitUntil: "domcontentloaded", timeout: 45000 });
      await page.waitForTimeout(2500);
      rec.finalUrl = page.url().replace(BASE, "");
      rec.ltr = await page.evaluate(probe);

      // Flip to RTL in place and re-measure layout only.
      await page.evaluate(() => {
        document.documentElement.setAttribute("dir", "rtl");
        document.documentElement.setAttribute("lang", "ar");
      });
      await page.waitForTimeout(900);
      rec.rtl = await page.evaluate(probe);

      await page.screenshot({
        path: `${OUT}/${vp.name}${route.replace(/\//g, "_") || "_root"}.png`,
        fullPage: false,
      });
    } catch (e) {
      rec.error = String(e).slice(0, 200);
    }
    rec.consoleErrors = consoleErrors.slice(0, 4);
    consoleErrors.length = 0;
    results.push(rec);
  }
  await ctx.close();
}

await browser.close();
fs.writeFileSync(`${OUT}/report.json`, JSON.stringify(results, null, 2));

// ---- summarise ----
const overflow = results.filter((r) => r.ltr && r.ltr.overflowPx > 1);
const overflowRtl = results.filter((r) => r.rtl && r.rtl.overflowPx > 1);
console.log("=== HORIZONTAL OVERFLOW (LTR) ===");
console.log(overflow.length ? overflow.map((r) => `  ${r.viewport} ${r.route} +${r.ltr.overflowPx}px`).join("\n") : "  none");
console.log("=== HORIZONTAL OVERFLOW (RTL) ===");
console.log(overflowRtl.length ? overflowRtl.map((r) => `  ${r.viewport} ${r.route} +${r.rtl.overflowPx}px`).join("\n") : "  none");
console.log("=== TAP TARGETS <44px ===");
for (const r of results) {
  if (r.ltr && r.ltr.smallCount > 0) console.log(`  ${r.viewport} ${r.route}: ${r.ltr.smallCount}`);
}
console.log("=== CONSOLE ERRORS ===");
const withErr = results.filter((r) => r.consoleErrors.length);
console.log(withErr.length ? withErr.map((r) => `  ${r.viewport} ${r.route}: ${r.consoleErrors[0]}`).join("\n") : "  none");
console.log("=== ERRORS/NAV ===");
for (const r of results) {
  if (r.error) console.log(`  ${r.viewport} ${r.route}: ${r.error}`);
  else if (r.finalUrl !== r.route) console.log(`  ${r.viewport} ${r.route} -> ${r.finalUrl}`);
}
