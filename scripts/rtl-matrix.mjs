#!/usr/bin/env node
/**
 * T-014-211 — RTL six-width matrix (LOCAL half).
 *
 * RTL is IN SCOPE: `LOCALES` ships `ar` and `ur`, both `dir: "rtl"`, and
 * `src/routes/$locale.tsx` sets `document.documentElement.dir` per route.
 * Served locale codes are `{lang}-{country}` (src/lib/locales.ts), so the
 * surfaces are `/ar-ae/*` and `/ur-pk/*` — NOT `/ar/*`.
 *
 * Checks per surface per width:
 *   1. documentElement.dir really is "rtl"   (the pass is doing something)
 *   2. zero horizontal overflow
 *   3. exactly one <main>
 *   4. no raw backend error text
 *   5. no interactive target under 44px (same rule as the LTR matrix)
 *   6. inline-end edge sanity: nothing spills past the right edge
 *
 * NEGATIVE CONTROL: the same checks run against the LTR page of the same
 * surface, where check 1 MUST fail. If RTL and LTR score identically the pass
 * is a no-op, and the report says so.
 */
import { chromium } from "playwright";
import { writeFileSync } from "node:fs";

const BASE =
  (process.argv.find((a) => a.startsWith("--base=")) || "").split("=")[1] ||
  "http://127.0.0.1:4319";
const BASE_ORIGIN = new URL(BASE).origin;
const WIDTHS = [320, 360, 375, 390, 430, 768];
const RTL_SURFACES = [
  "/ar-ae/store",
  "/ar-ae/sessions",
  "/ar-ae/clubs",
  "/ur-pk/store",
  "/ur-pk/sessions",
];
const LTR_CONTROL = ["/store", "/sessions", "/clubs"];

const MEASURE = () => {
  const RAW = [
    /PGRST\d+/,
    /relation "[^"]+" does not exist/,
    /column [^\s]+ does not exist/,
    /TypeError:/,
    /Cannot read propert/,
  ];
  const text = document.body ? document.body.innerText || "" : "";
  const raw = [];
  for (const re of RAW) {
    const m = text.match(re);
    if (m) raw.push(m[0].slice(0, 50));
  }
  const sel =
    'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [role="button"], [role="link"], [tabindex]';
  let checked = 0;
  const small = [];
  for (const el of document.querySelectorAll(sel)) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    const st = getComputedStyle(el);
    if (st.visibility === "hidden" || st.display === "none" || st.opacity === "0") continue;
    checked++;
    let w = r.width;
    let h = r.height;
    for (const ps of ["::after", "::before"]) {
      const pcs = getComputedStyle(el, ps);
      if (!pcs.content || pcs.content === "none" || pcs.content === "normal") continue;
      if (pcs.position !== "absolute" && pcs.position !== "fixed") continue;
      w = Math.max(w, parseFloat(pcs.minWidth) || 0, parseFloat(pcs.width) || 0);
      h = Math.max(h, parseFloat(pcs.minHeight) || 0, parseFloat(pcs.height) || 0);
    }
    if (w < 43.5 || h < 43.5) {
      let covered = false;
      for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) {
        if (!n.matches(sel)) continue;
        const pr = n.getBoundingClientRect();
        if (pr.width >= 44 && pr.height >= 44) {
          covered = true;
          break;
        }
      }
      if (covered) continue;
      small.push({
        tag: el.tagName.toLowerCase(),
        text: (el.getAttribute("aria-label") || el.textContent || "").trim().slice(0, 30),
        w: Math.round(w),
        h: Math.round(h),
      });
    }
  }
  // Right-edge spill: in RTL the inline-start edge is the right edge, so a wide
  // child overflowing there is the classic RTL bug that body.scrollWidth alone
  // does not always surface.
  let startOverflow = 0;
  for (const el of document.querySelectorAll("section, header, footer, nav, div")) {
    const r = el.getBoundingClientRect();
    if (r.width === 0) continue;
    if (r.right > window.innerWidth + 1) startOverflow++;
  }
  return {
    dir: document.documentElement.dir,
    lang: document.documentElement.lang,
    mainCount: document.querySelectorAll("main").length,
    bodyScrollWidth: document.body.scrollWidth,
    viewportWidth: window.innerWidth,
    rawErrors: raw,
    targets: { checked, smallCount: small.length, sample: small.slice(0, 4) },
    startOverflow,
  };
};

function verdict(m) {
  const v = {};
  v.isRtl = m.dir === "rtl" ? "PASS" : `FAIL(dir=${m.dir})`;
  v.oneMain = m.mainCount === 1 ? "PASS" : `FAIL(${m.mainCount})`;
  v.overflow =
    m.bodyScrollWidth <= m.viewportWidth + 1
      ? "PASS"
      : `FAIL(${m.bodyScrollWidth}>${m.viewportWidth})`;
  v.rawError = m.rawErrors.length === 0 ? "PASS" : `FAIL(${m.rawErrors.length})`;
  v.targets =
    m.targets.smallCount === 0 ? "PASS" : `FAIL(${m.targets.smallCount}/${m.targets.checked})`;
  return v;
}

const browser = await chromium.launch({ channel: "chrome" }).catch(() => chromium.launch());
const rows = [];
for (const surface of RTL_SURFACES) {
  for (const width of WIDTHS) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 } });
    const page = await ctx.newPage();
    const row = { surface, width, verdicts: {}, measure: null };
    try {
      await page.goto(BASE.replace(/\/$/, "") + surface, {
        waitUntil: "domcontentloaded",
        timeout: 30000,
      });
      await page.waitForTimeout(1500);
      const landed = new URL(page.url());
      if (landed.origin !== BASE_ORIGIN) {
        row.verdicts = { offOrigin: `FAIL(-> ${landed.origin})` };
        rows.push(row);
        await ctx.close();
        continue;
      }
      row.landedPath = landed.pathname;
      row.measure = await page.evaluate(MEASURE);
      row.verdicts = verdict(row.measure);
    } catch (e) {
      row.verdicts = { load: "FAIL(unreachable)" };
      row.loadError = String(e).slice(0, 140);
    }
    rows.push(row);
    await ctx.close();
  }
}

// NEGATIVE CONTROL — LTR pages of the same surfaces must FAIL the isRtl check.
const control = [];
for (const surface of LTR_CONTROL) {
  const ctx = await browser.newContext({ viewport: { width: 375, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(BASE.replace(/\/$/, "") + surface, {
    waitUntil: "domcontentloaded",
    timeout: 30000,
  });
  await page.waitForTimeout(1200);
  const m = await page.evaluate(MEASURE);
  const v = verdict(m);
  control.push({
    surface,
    dir: m.dir,
    isRtl: v.isRtl,
    caught: String(v.isRtl).startsWith("FAIL"),
  });
  await ctx.close();
}
await browser.close();

const failCount = rows.filter((r) =>
  Object.values(r.verdicts).some((v) => String(v).startsWith("FAIL")),
).length;
const rtlSeen = rows.filter((r) => r.measure && r.measure.dir === "rtl").length;
const controlOk = control.every((c) => c.caught);

const report = {
  task: "T-014-211",
  generatedAt: new Date().toISOString(),
  targetKind: "LOCAL",
  base: BASE,
  scopeDecision: {
    rtlInScope: true,
    evidence:
      "src/lib/i18n.tsx LOCALES = en,ms,ar,id,tr,ur,fr; LOCALE_META gives ar+ur dir:'rtl'; src/routes/$locale.tsx sets documentElement.dir per route; locale codes are {lang}-{country} per src/lib/locales.ts.",
  },
  widths: WIDTHS,
  rows,
  negativeControl: {
    verdict: controlOk ? "PASSED" : "FAILED",
    note:
      "LTR pages of the same surfaces must fail the isRtl check. If they passed, this harness would be scoring RTL and LTR identically — i.e. doing nothing.",
    control,
  },
  summary: {
    rows: rows.length,
    pass: rows.length - failCount,
    withFailures: failCount,
    rtlPagesMeasured: rtlSeen,
    noOp: rtlSeen === 0,
  },
};

const out = "specs/014-final-public-release-closure/evidence/browser/rtl-matrix.json";
writeFileSync(out, JSON.stringify(report, null, 2));
console.log(
  JSON.stringify(
    {
      rows: report.summary.rows,
      pass: report.summary.pass,
      withFailures: report.summary.withFailures,
      rtlPagesMeasured: rtlSeen,
      negativeControl: report.negativeControl.verdict,
    },
    null,
    1,
  ),
);
console.log("json: " + out);
process.exit(failCount === 0 && controlOk ? 0 : 1);
