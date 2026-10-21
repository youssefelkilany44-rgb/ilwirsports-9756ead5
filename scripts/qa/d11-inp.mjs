import { chromium } from "playwright";
import { existsSync } from "node:fs";
import { join } from "node:path";

const baseUrl = "https://ilwirsports.app";
const launchOptions = { headless: true };
if (existsSync("C:/Program Files/Google/Chrome/Application/chrome.exe"))
  launchOptions.executablePath = "C:/Program Files/Google/Chrome/Application/chrome.exe";

/**
 * D11 — INP (Interaction to Next Paint).
 * We do not need the full Web Vitals library: INP is derived from Event Timing
 * entries, so we observe `event` entries, keep the worst interaction duration
 * per page, and compare against the 200 ms "good" threshold.
 */
const PAGES = [
  { path: "/", label: "home" },
  { path: "/store", label: "store" },
  { path: "/sessions", label: "sessions" },
  { path: "/leagues", label: "leagues" },
];

const browser = await chromium.launch(launchOptions);
const ctx = await browser.newContext({ storageState: join("D:/qa-auth", "admin.json") });
const page = await ctx.newPage();

for (const p of PAGES) {
  await page.goto(`${baseUrl}${p.path}`, { waitUntil: "domcontentloaded", timeout: 45000 });
  await page.waitForTimeout(6000);

  await page.evaluate(() => {
    window.__inp = [];
    try {
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) {
          if (e.duration > 0) window.__inp.push({ name: e.name, d: e.duration });
        }
      }).observe({ type: "event", buffered: true });
    } catch {}
  });

  // Interact with whatever is actually clickable: tabs, chips, filters, buttons.
  // Event Timing only records TRUSTED interactions, so these must be real
  // Playwright clicks — a dispatched MouseEvent produces no entry at all.
  const handles = await page.evaluate(() => {
    const els = [...document.querySelectorAll('button,[role="tab"],a[href^="/"]')]
      .filter((e) => {
        const r = e.getBoundingClientRect();
        return r.width > 8 && r.height > 8 && r.top > 0 && r.top < window.innerHeight;
      })
      .slice(0, 5);
    els.forEach((e, i) => e.setAttribute("data-inp-probe", String(i)));
    return els.length;
  });

  let clicked = 0;
  for (let i = 0; i < handles; i++) {
    try {
      await page.locator(`[data-inp-probe="${i}"]`).click({ timeout: 3000 });
      clicked++;
      await page.waitForTimeout(400);
    } catch {
      /* element moved or covered — keep going */
    }
  }

  await page.waitForTimeout(3500);

  const stats = await page.evaluate(() => {
    const arr = (window.__inp ?? []).map((x) => x.d).sort((a, b) => a - b);
    if (!arr.length) return null;
    const p98 = arr[Math.min(arr.length - 1, Math.floor(arr.length * 0.98))];
    return {
      n: arr.length,
      max: Math.round(arr[arr.length - 1]),
      p98: Math.round(p98),
      median: Math.round(arr[Math.floor(arr.length / 2)]),
    };
  });

  if (!stats) {
    console.log(`${p.label.padEnd(9)} clicks=${clicked}  INP: no event entries captured`);
    continue;
  }
  const verdict = stats.p98 <= 200 ? "GOOD" : stats.p98 <= 500 ? "NEEDS-IMPROVEMENT" : "POOR";
  console.log(
    `${p.label.padEnd(9)} clicks=${clicked}  events=${stats.n}  median=${stats.median}ms  p98=${stats.p98}ms  max=${stats.max}ms  -> ${verdict}`,
  );
}

await browser.close();
