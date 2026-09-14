/**
 * Session 2 — authenticated FREE-persona QA against the built preview.
 *
 * A real Supabase account is created via /auth/v1/signup (mailer_autoconfirm),
 * its session injected into localStorage the way supabase-js v2 expects, and
 * the money surfaces are measured as a signed-in FREE user:
 *   - /membership/overview : "Coming soon" chips on unbuilt perks, and NO
 *     "Open" links on unbuilt perks (the perk-truth fix, rendered for real).
 *   - /orders              : authenticated empty state (not an error).
 *   - /cart                : authenticated empty state + 44px store link.
 *   - /membership          : Free shows as current plan.
 *
 * Run: QA_BASE=http://127.0.0.1:5299 QA_SESSION_FILE=<path> node scripts/qa/authenticated-free-preview.mjs
 */
import { chromium } from "playwright";
import fs from "node:fs";

const BASE = process.env.QA_BASE ?? "http://127.0.0.1:5299";
const SESSION_FILE =
  process.env.QA_SESSION_FILE ?? "C:\\Users\\joo\\AppData\\Local\\Temp\\qa-s2-session.json";
const CHROME =
  process.env.QA_CHROME ??
  "C:\\Users\\joo\\AppData\\Local\\ms-playwright\\chromium-1243\\chrome-win64\\chrome.exe";
const OUT = "qa-out-0914";

const session = JSON.parse(fs.readFileSync(SESSION_FILE, "utf8"));
const projectRef = new URL(session?.user?.aud ? process.env.QA_SUPABASE_URL ?? "https://mvslmwgemeyhdeaecimf.supabase.co" : "https://mvslmwgemeyhdeaecimf.supabase.co").host.split(".")[0];
const storageKey = `sb-${projectRef}-auth-token`;
// supabase-js v2 persists exactly this shape.
const storageValue = JSON.stringify({
  access_token: session.access_token,
  token_type: session.token_type ?? "bearer",
  expires_in: session.expires_in,
  expires_at: session.expires_at,
  refresh_token: session.refresh_token,
  user: session.user,
});

fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({
  executablePath: CHROME,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});

const ctx = await browser.newContext({
  viewport: { width: 375, height: 812 },
  isMobile: true,
  hasTouch: true,
});
await ctx.addInitScript(
  ([k, v]) => window.localStorage.setItem(k, v),
  [storageKey, storageValue],
);
const page = await ctx.newPage();
const results = {};
const consoleErrors = [];
page.on("console", (m) => {
  if (m.type() === "error") consoleErrors.push(m.text().slice(0, 140));
});

// ---------- /membership/overview (the perk-truth fix, authenticated) ----------
await page.goto(BASE + "/membership/overview", { waitUntil: "domcontentloaded", timeout: 60000 });
await page.waitForTimeout(8000);
results.overview = await page.evaluate(() => {
  const text = document.body.innerText;
  const openLinks = [...document.querySelectorAll("a")].filter((a) =>
    /^\s*Open\s*$/i.test(a.textContent || ""),
  ).length;
  const retryBtn = [...document.querySelectorAll("button")].find((b) =>
    /try again/i.test(b.textContent || ""),
  );
  const rr = retryBtn?.getBoundingClientRect();
  return {
    url: location.pathname,
    hasUnlockedHeading: text.includes("unlocked") || text.includes("Everything you unlocked"),
    comingSoonChips: (text.match(/Coming soon/g) || []).length,
    openLinks,
    retryButtonSize: rr ? { w: Math.round(rr.width), h: Math.round(rr.height) } : null,
    signedIn: !/sign in|log in/i.test(text.slice(0, 400)),
    snippet: text.slice(0, 300),
  };
});
await page.screenshot({ path: `${OUT}/auth-overview-375.png`, fullPage: true });

// ---------- /orders (authenticated) ----------
await page.goto(BASE + "/orders", { waitUntil: "domcontentloaded", timeout: 60000 });
await page.waitForTimeout(6000);
results.orders = await page.evaluate(() => {
  const text = document.body.innerText;
  return {
    url: location.pathname,
    isError: /hit a snag|something went wrong/i.test(text),
    hasEmptyOrContent: text.length > 100,
    snippet: text.slice(0, 220),
  };
});
await page.screenshot({ path: `${OUT}/auth-orders-375.png` });

// ---------- /cart (authenticated) ----------
await page.goto(BASE + "/cart", { waitUntil: "domcontentloaded", timeout: 60000 });
await page.waitForTimeout(6000);
results.cart = await page.evaluate(() => {
  const text = document.body.innerText;
  const link = [...document.querySelectorAll('a[href*="/store"]')][0];
  const r = link?.getBoundingClientRect();
  return {
    url: location.pathname,
    emptyCopy: /bag awaits|empty/i.test(text),
    browseStoreLinkSize: r ? { w: Math.round(r.width), h: Math.round(r.height) } : null,
  };
});
await page.screenshot({ path: `${OUT}/auth-cart-375.png` });

// ---------- /membership as FREE user ----------
await page.goto(BASE + "/membership", { waitUntil: "domcontentloaded", timeout: 60000 });
await page.waitForTimeout(7000);
results.membershipFree = await page.evaluate(() => {
  const text = document.body.innerText;
  return {
    freeMarkedCurrent: /Free[\s\S]{0,80}(Current|Always available)/i.test(text),
    comingSoonChips: (text.match(/Coming soon/g) || []).length,
  };
});
await page.screenshot({ path: `${OUT}/auth-membership-375.png`, fullPage: true });

results.consoleErrors = consoleErrors.slice(0, 6);
console.log(JSON.stringify(results, null, 2));
fs.writeFileSync(`${OUT}/authenticated-free.json`, JSON.stringify(results, null, 2));
await browser.close();
