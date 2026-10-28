/** Poll a few admin routes for up to N seconds and report when the main text stops being a spinner. */
import { chromium } from "playwright";

const BASE = "https://ilwirsports.app";
const EMAIL = process.env.QA_ADMIN_EMAIL;
const PASSWORD = process.env.QA_ADMIN_PASSWORD;
const ROUTES = (process.env.PROBE_ROUTES ?? "/admin/announcements,/admin/branding,/admin/play-page-audit,/admin/webhook-logs").split(",");
const LIMIT_MS = Number(process.env.PROBE_MS ?? 30000);

const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

await page.goto(`${BASE}/login`, { waitUntil: "networkidle", timeout: 60000 });
await page.waitForSelector('input[type="password"]', { timeout: 30000 });
await new Promise((r) => setTimeout(r, 1200));
await page.fill('input[type="email"], input[name="email"]', EMAIL);
await page.fill('input[type="password"]', PASSWORD);
await Promise.all([
  page.waitForURL((u) => !u.pathname.includes("/login"), { timeout: 60000 }),
  page.press('input[type="password"]', "Enter"),
]);

for (const route of ROUTES) {
  const errors = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text().slice(0, 200)));
  page.on("pageerror", (e) => errors.push("pageerror: " + String(e).slice(0, 200)));

  const started = Date.now();
  await page.goto(BASE + route, { waitUntil: "domcontentloaded", timeout: 60000 });
  let firstPaint = null;
  let lastLen = -1;
  const samples = [];
  while (Date.now() - started < LIMIT_MS) {
    const s = await page.evaluate(() => {
      const t = (document.querySelector("main")?.innerText ?? "").replace(/\s+/g, " ").trim();
      return { len: t.length, head: t.slice(0, 80), h1: document.querySelector("h1")?.innerText ?? "" };
    });
    if (s.len !== lastLen) {
      samples.push(`${Math.round((Date.now() - started) / 1000)}s len=${s.len} h1=${JSON.stringify(s.h1)}`);
      lastLen = s.len;
    }
    if (s.len > 200 && s.h1) {
      firstPaint = Date.now() - started;
      break;
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  const final = await page.evaluate(() => {
    const t = (document.querySelector("main")?.innerText ?? "").replace(/\s+/g, " ").trim();
    return { len: t.length, h1: document.querySelector("h1")?.innerText ?? "", head: t.slice(0, 160) };
  });
  console.log(`\n${route} -> content after ${firstPaint === null ? "NEVER (>${LIMIT_MS}ms)" : firstPaint + "ms"}`);
  console.log("  transitions: " + (samples.join(" | ") || "none"));
  console.log("  final: len=" + final.len + " h1=" + JSON.stringify(final.h1) + " head=" + JSON.stringify(final.head));
  if (errors.length) console.log("  errors: " + [...new Set(errors)].slice(0, 4).join(" || "));
  page.removeAllListeners("console");
  page.removeAllListeners("pageerror");
}

await browser.close();
