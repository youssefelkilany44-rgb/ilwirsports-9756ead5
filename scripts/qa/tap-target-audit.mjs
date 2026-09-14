/**
 * Focused tap-target classification. Distinguishes standalone interactive
 * controls (which must be >=44px) from inline text links (WCAG 2.5.8 "inline"
 * exception), so the finding is actionable instead of a noisy count.
 *
 * Session 2 additions:
 *  - Resilient to client-side redirects (the previous version crashed with
 *    "Execution context was destroyed" when /cart bounced an anonymous
 *    visitor to /login mid-evaluation).
 *  - Covers /membership and the first real PDP linked from /store.
 *  - Measures BOTH dark (default) and light (`.light`) themes.
 */
import { chromium } from "playwright";

const BASE = process.env.QA_BASE ?? "http://127.0.0.1:5199";
const CHROME =
  process.env.QA_CHROME ??
  "C:\\Users\\joo\\AppData\\Local\\ms-playwright\\chromium-1243\\chrome-win64\\chrome.exe";

const probe = () => {
  const out = [];
  const sel = 'button, a[href], [role="button"], input:not([type="hidden"]), select, textarea';
  for (const el of document.querySelectorAll(sel)) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === "hidden" || cs.display === "none" || cs.pointerEvents === "none") continue;
    if (r.width >= 44 && r.height >= 44) continue;

    // .tap-44 grows the hit area to 44px via an ::after pseudo-element, which
    // getBoundingClientRect cannot see. Those are compliant by construction.
    if (el.classList && el.classList.contains("tap-44")) continue;

    // Inline = sits inside a text flow block (p/li/span/td) and has no block box.
    let inline = false;
    let anc = el.parentElement;
    let depth = 0;
    while (anc && depth < 4) {
      const t = anc.tagName.toLowerCase();
      if (["p", "li", "td", "blockquote", "figcaption"].includes(t)) { inline = true; break; }
      if (["button", "nav", "header", "footer"].includes(t)) break;
      anc = anc.parentElement; depth++;
    }
    if (el.tagName === "A" && cs.display.startsWith("inline") && inline) continue; // WCAG-exempt

    out.push({
      tag: el.tagName.toLowerCase(),
      label: (el.getAttribute("aria-label") || el.textContent || "").trim().replace(/\s+/g, " ").slice(0, 40),
      w: Math.round(r.width),
      h: Math.round(r.height),
      testid: el.getAttribute("data-testid") || "",
      cls: (el.className || "").toString().slice(0, 55),
    });
  }
  return out;
};

const browser = await chromium.launch({
  executablePath: CHROME,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
const page = await ctx.newPage();

async function measure(route) {
  let finalUrl = route;
  let small = [];
  try {
    await page.goto(BASE + route, { waitUntil: "domcontentloaded", timeout: 45000 });
    await page.waitForTimeout(3000);
    finalUrl = page.url().replace(BASE, "");
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        small = await page.evaluate(probe);
        break;
      } catch (e) {
        // Execution context destroyed by an in-flight client navigation —
        // wait for the app to settle and retry on the final URL.
        if (attempt === 2) throw e;
        await page.waitForLoadState("domcontentloaded");
        await page.waitForTimeout(1500);
      }
    }
  } catch (e) {
    console.log(`\n=== ${route} @375 — PROBE ERROR: ${String(e).slice(0, 120)}`);
    return;
  }
  const note = finalUrl !== route ? ` (redirected -> ${finalUrl})` : "";
  console.log(`\n=== ${route}${note} @375 — ${small.length} non-exempt targets <44px ===`);
  for (const s of small) {
    console.log(`  ${String(s.w).padStart(3)}x${String(s.h).padStart(3)}  <${s.tag}>  "${s.label}"${s.testid ? "  [data-testid=" + s.testid + "]" : ""}`);
    console.log(`           cls=${s.cls}`);
  }
}

for (const route of ["/", "/store", "/membership", "/cart"]) {
  await measure(route);
}

// PDP — first real product link reachable from /store.
try {
  await page.goto(BASE + "/store", { waitUntil: "domcontentloaded", timeout: 45000 });
  await page.waitForTimeout(3000);
  const href = await page.evaluate(() => {
    const a = document.querySelector('a[href*="/product/"]');
    return a ? a.getAttribute("href") : null;
  });
  if (href) await measure(href);
  else console.log("\n=== PDP — no /product/ link found on /store ===");
} catch (e) {
  console.log(`\n=== PDP — PROBE ERROR: ${String(e).slice(0, 120)}`);
}

// Light theme re-measure of the two money surfaces (`.light` = day mode,
// src/lib/theme-prefs.ts:89).
try {
  await page.evaluate(() => document.documentElement.classList.add("light"));
  await measure("/store");
  await measure("/membership");
} catch (e) {
  console.log(`\n=== LIGHT THEME — PROBE ERROR: ${String(e).slice(0, 120)}`);
}

await browser.close();
