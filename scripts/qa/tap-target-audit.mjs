/**
 * Focused tap-target classification. Distinguishes standalone interactive
 * controls (which must be >=44px) from inline text links (WCAG 2.5.8 "inline"
 * exception), so the finding is actionable instead of a noisy count.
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

for (const route of ["/", "/store", "/cart"]) {
  await page.goto(BASE + route, { waitUntil: "domcontentloaded", timeout: 45000 });
  await page.waitForTimeout(3000);
  const small = await page.evaluate(probe);
  console.log(`\n=== ${route} @375 — ${small.length} non-exempt targets <44px ===`);
  for (const s of small) {
    console.log(`  ${String(s.w).padStart(3)}x${String(s.h).padStart(3)}  <${s.tag}>  "${s.label}"${s.testid ? "  [data-testid=" + s.testid + "]" : ""}`);
    console.log(`           cls=${s.cls}`);
  }
}
await browser.close();
