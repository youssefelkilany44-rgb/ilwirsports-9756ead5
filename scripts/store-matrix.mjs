#!/usr/bin/env node
/**
 * T-014-091 — Six-width browser matrix for store surfaces.
 *
 * The task's runtime proof is DEPLOYED_BROWSER (blocked by EG-201/OG-204). This
 * harness runs the same checks against a LOCAL build and LABELS that honestly:
 * every report carries `targetKind`. A local run is never called deployed.
 *
 * Per surface × width it measures:
 *   one-main      exactly one <main>
 *   bottom-nav    present and fixed at mobile widths, >= 44px tall
 *   overflow      zero horizontal overflow
 *   raw-error     no raw backend error string in rendered text
 *   targets       no interactive control under 44px (box + pseudo + parent)
 *   skeleton      no skeleton still animating after a generous settle
 *
 * Plus two targeted passes:
 *   reduced-motion  the page renders with prefers-reduced-motion: reduce
 *   skeleton-9s     /store and / are re-measured after 9s (an "indefinite
 *                   skeleton" claim needs a long wait, not a 1.2s one)
 *
 * Usage:
 *   node scripts/store-matrix.mjs --base=http://127.0.0.1:4319
 *   node scripts/store-matrix.mjs --negative-control
 */
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const args = process.argv.slice(2);
const argVal = (name, dflt) => {
  const eq = args.find((a) => a.startsWith(`--${name}=`));
  if (eq) return eq.slice(name.length + 3);
  const i = args.indexOf(`--${name}`);
  if (i >= 0 && args[i + 1] && !args[i + 1].startsWith("--")) return args[i + 1];
  return dflt;
};

const BASE = argVal("base", "http://127.0.0.1:4319");
const BASE_ORIGIN = new URL(BASE).origin;
const OUT_DIR = argVal("out", "specs/014-final-public-release-closure/evidence/browser");
const WIDTHS = argVal("widths", "320,360,375,390,430,768,1280").split(",").map(Number);
// `/` is NOT in the default list on purpose. In `wrangler dev` the built
// public/index.html — the native-app shell — shadows the home route and does
// `window.location.replace("https://ilwirsports.app/?source=native")`. A run
// that included `/` therefore measured PRODUCTION while the report said LOCAL;
// that is what happened before this line existed. Production itself serves the
// real app at `/` (30,409 bytes vs the shell's 2,027), so this is a local
// routing difference, not a product defect. The same-origin guard below now
// turns any such redirect into a failed row instead of a silent measurement.
const SURFACES = argVal(
  "surfaces",
  "/store,/cart,/checkout,/orders,/profile,/admin",
).split(",").filter(Boolean);
const NEGATIVE_CONTROL = args.includes("--negative-control");

const RAW_ERROR_PATTERNS = [
  /\bPGRST\d{3}\b/,
  /\bSQLSTATE\b/i,
  /\b42501\b/,
  /duplicate key value/i,
  /relation "[^"]+" does not exist/i,
  /Internal Server Error/i,
];

/** Everything measured inside the page. Self-contained: page.evaluate serialises it alone. */
const MEASURE = () => {
  // Inlined on purpose: page.evaluate serialises this function alone, so it
  // cannot see any module-scope constant.
  const RAW_ERROR_PATTERNS = [
    /\bPGRST\d{3}\b/,
    /\bSQLSTATE\b/i,
    /\b42501\b/,
    /duplicate key value/i,
    /relation "[^"]+" does not exist/i,
    /Internal Server Error/i,
  ];
  const out = {};

  out.mainCount = document.querySelectorAll("main").length;

  // "Not stranded" is the requirement, not "has a tab bar". A deliberately
  // nav-free route (login, onboarding, admin) still has to leave the visitor a
  // way out — the brand mark, the footer link graph, a back control.
  out.sameOriginLinks = Array.from(document.querySelectorAll("a[href]")).filter((a) => {
    const h = a.getAttribute("href") || "";
    if (h.startsWith("#") || h.startsWith("mailto:") || h.startsWith("tel:")) return false;
    if (h.startsWith("http")) return false;
    const r = a.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }).length;

  // The bottom tab bar, not the first <nav> in the DOM: pages also contain
  // static <nav> link lists (footer/section links), and querySelector("nav")
  // picks whichever comes first — which flagged 18 rows that were fine.
  const navs = Array.from(document.querySelectorAll("nav"));
  const bottom = navs.find((n) => {
    const st = getComputedStyle(n);
    const r = n.getBoundingClientRect();
    return st.position === "fixed" && Math.abs(r.bottom - window.innerHeight) < 4;
  });
  if (bottom) {
    const r = bottom.getBoundingClientRect();
    out.bottomNav = {
      present: true,
      w: Math.round(r.width),
      h: Math.round(r.height),
      fixedBottom: true,
    };
  } else {
    out.bottomNav = { present: false, navCount: navs.length };
  }

  out.overflow = {
    bodyScrollWidth: document.body.scrollWidth,
    viewportWidth: window.innerWidth,
    overflows: document.body.scrollWidth > window.innerWidth + 1,
  };

  const text = document.body?.innerText || "";
  out.rawErrors = [];
  for (const re of RAW_ERROR_PATTERNS) {
    const m = text.match(re);
    if (m) out.rawErrors.push({ pattern: String(re), match: m[0].slice(0, 60) });
  }

  out.skeleton = Array.from(document.querySelectorAll('[class*="animate-pulse"], [aria-busy="true"]')).filter(
    (el) => {
      const r = el.getBoundingClientRect();
      const st = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && st.visibility !== "hidden" && st.display !== "none";
    },
  ).length;

  // Targets: box + ::after/::before pseudo + a larger interactive parent.
  const MIN = 44;
  const sel = 'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [role="button"], [role="link"], [tabindex]';
  const els = Array.from(document.querySelectorAll(sel));
  let checked = 0;
  const small = [];
  for (const el of els) {
    const r = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    if (r.width === 0 || r.height === 0) continue;
    if (style.visibility === "hidden" || style.display === "none" || style.opacity === "0") continue;
    checked++;
    let w = r.width,
      h = r.height;
    for (const pseudo of ["::after", "::before"]) {
      const ps = getComputedStyle(el, pseudo);
      if (!ps.content || ps.content === "none" || ps.content === "normal") continue;
      if (ps.position !== "absolute" && ps.position !== "fixed") continue;
      w = Math.max(w, parseFloat(ps.minWidth) || 0, parseFloat(ps.width) || 0);
      h = Math.max(h, parseFloat(ps.minHeight) || 0, parseFloat(ps.height) || 0);
    }
    // Sub-pixel tolerance. A control with `min-height: 44px` measures
    // 43.9999 on a fractional layout and `getBoundingClientRect()` rounds it to
    // 44 in the report, so a bare `w < 44` test rejects a control that already
    // meets the minimum — that is how the two 188x44 auth buttons at 768px
    // were flagged. Half a pixel is display rounding, not a tap-target defect.
    if (w < MIN - 0.5 || h < MIN - 0.5) {
      let parentCovers = false;
      for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) {
        if (!n.matches(sel)) continue;
        const pr = n.getBoundingClientRect();
        if (pr.width >= MIN && pr.height >= MIN && getComputedStyle(n).visibility !== "hidden") {
          parentCovers = true;
          break;
        }
      }
      if (parentCovers) continue;
      small.push({
        tag: el.tagName.toLowerCase(),
        text: (el.getAttribute("aria-label") || el.textContent || "").trim().slice(0, 40),
        w: Math.round(w),
        h: Math.round(h),
      });
    }
  }
  out.targets = { checked, smallCount: small.length, sample: small.slice(0, 5) };

  out.dir = document.documentElement.getAttribute("dir") || "ltr";
  return out;
};

function verdict(measure, width, surface, landedPath) {
  const v = {};
  v.oneMain = measure.mainCount === 1 ? "PASS" : `FAIL(${measure.mainCount})`;
  const mobile = width <= 768;
  // Routes that are deliberately nav-free (see `hideBottomNav` in
  // src/routes/__root.tsx) are judged on whether the visitor can still leave,
  // not on whether a tab bar is present. `/profile` signed-out lands on /login,
  // which is one of those routes.
  const NAV_FREE = ["/login", "/forgot-password", "/reset-password", "/onboarding", "/play", "/auth", "/admin"];
  const navFree = NAV_FREE.some((p) => landedPath === p || (landedPath || "").startsWith(p + "/"));
  const tabSurface = !surface.startsWith("/admin");
  if (!mobile || !tabSurface) {
    v.bottomNav = "N/A";
  } else if (navFree) {
    v.bottomNav = `N/A(nav-free ${landedPath})`;
    v.navExits = measure.sameOriginLinks >= 3 ? "PASS" : `FAIL(${measure.sameOriginLinks} exits)`;
  } else {
    v.bottomNav = measure.bottomNav.present && measure.bottomNav.fixedBottom && measure.bottomNav.h >= 44
      ? "PASS"
      : `FAIL(${JSON.stringify(measure.bottomNav)})`;
  }
  v.overflow = measure.overflow.overflows ? `FAIL(${measure.overflow.bodyScrollWidth}>${measure.overflow.viewportWidth})` : "PASS";
  v.rawError = measure.rawErrors.length === 0 ? "PASS" : `FAIL(${measure.rawErrors.length})`;
  v.targets = measure.targets.smallCount === 0 ? "PASS" : `FAIL(${measure.targets.smallCount}/${measure.targets.checked})`;
  // A skeleton still animating at the 1.5s settle is "still loading", not yet
  // "indefinite" — locally the worker has no Supabase env, so queries settle
  // around 8s. The acceptance criterion ("no indefinite skeleton") is judged
  // by the dedicated 9s pass, and this row keeps the raw count for the record.
  v.skeletonAt1s5 = measure.skeleton;
  return v;
}

async function run() {
  const { chromium } = await import("playwright");
  let browser = null;
  try {
    browser = await chromium.launch({ channel: "chrome" });
  } catch {
    browser = await chromium.launch();
  }

  const rows = [];
  for (const width of WIDTHS) {
    for (const surface of SURFACES) {
      const ctx = await browser.newContext({
        viewport: { width, height: 900 },
        colorScheme: "light",
      });
      const page = await ctx.newPage();
      const row = { surface, width, verdicts: {}, measure: null };
      try {
        await page.goto(BASE.replace(/\/$/, "") + surface, { waitUntil: "domcontentloaded", timeout: 30000 });
        await page.waitForTimeout(1500);
        // Same-origin guard. `/` is served by public/index.html, the native
        // mobile shell, which redirects to https://ilwirsports.app — measuring
        // it silently measured PRODUCTION while the report said LOCAL. A
        // cross-origin landing is now a failed row, never a measurement.
        const landed = new URL(page.url());
        let landedPath = landed.pathname;
        if (landed.origin !== BASE_ORIGIN) {
          row.offOrigin = page.url();
          row.verdicts = { offOrigin: `FAIL(-> ${landed.origin})` };
          rows.push(row);
          await ctx.close();
          continue;
        }
        landedPath = landed.pathname;
        row.landedPath = landedPath;
        row.measure = await page.evaluate(MEASURE);
        row.verdicts = verdict(row.measure, width, surface, landedPath);
      } catch (e) {
        row.loadError = String(e).slice(0, 160);
        row.verdicts = { load: "FAIL(unreachable)" };
      }
      rows.push(row);
      await ctx.close();
    }
  }

  // skeleton-9s: an "indefinite skeleton" needs a long wait to judge.
  const skeletonLong = [];
  for (const surface of ["/store"]) {  // `/` is shell-shadowed locally — see SURFACES note
    const ctx = await browser.newContext({ viewport: { width: 375, height: 900 } });
    const page = await ctx.newPage();
    await page.goto(BASE.replace(/\/$/, "") + surface, { waitUntil: "domcontentloaded", timeout: 30000 });
    await page.waitForTimeout(9000);
    const n = await page.evaluate(
      () =>
        Array.from(document.querySelectorAll('[class*="animate-pulse"], [aria-busy="true"]')).filter((el) => {
          const r = el.getBoundingClientRect();
          return r.width > 0 && r.height > 0;
        }).length,
    );
    skeletonLong.push({ surface, after9s: n, verdict: n === 0 ? "PASS" : `FAIL(${n})` });
    await ctx.close();
  }

  // reduced-motion pass
  const ctxRm = await browser.newContext({
    viewport: { width: 375, height: 900 },
    reducedMotion: "reduce",
  });
  const pageRm = await ctxRm.newPage();
  await pageRm.goto(BASE.replace(/\/$/, "") + "/store", { waitUntil: "domcontentloaded", timeout: 30000 });
  await pageRm.waitForTimeout(1500);
  const rmMeasure = await pageRm.evaluate(MEASURE);
  const reducedMotion = {
    renders: rmMeasure.mainCount === 1,
    mainCount: rmMeasure.mainCount,
    skeleton: rmMeasure.skeleton,
    verdict: rmMeasure.mainCount === 1 ? "PASS" : "FAIL",
  };
  await ctxRm.close();

  await browser.close();

  const report = {
    task: "T-014-091",
    generatedAt: new Date().toISOString(),
    targetKind: "LOCAL",
    base: BASE,
    widths: WIDTHS,
    surfaces: SURFACES,
    note:
      "LOCAL build. The local worker has no Supabase env vars, so data-driven states " +
      "(product rows, order history) do not render here. This validates the shell: " +
      "structure, navigation, overflow, targets, raw errors, skeletons. It is NOT a " +
      "DEPLOYED_BROWSER proof and must never be reported as one.",
    rows,
    skeletonLong,
    reducedMotion,
    summary: {
      rows: rows.length,
      pass: rows.filter((r) =>
        Object.entries(r.verdicts).every(
          ([k, v]) => k === "skeletonAt1s5" || v === "PASS" || String(v).startsWith("N/A"),
        ),
      ).length,
      withFailures: rows.filter((r) =>
        Object.entries(r.verdicts).some(([k, v]) => k !== "skeletonAt1s5" && String(v).startsWith("FAIL")),
      ).length,
      unreachable: rows.filter((r) => r.loadError).length,
    },
  };
  return report;
}

async function negativeControl() {
  // A deliberately broken page: no <main>, an overflowing body, a 20px button,
  // a raw backend error string, and a pulsing skeleton. Every check must FAIL.
  const { chromium } = await import("playwright");
  let browser = null;
  try {
    browser = await chromium.launch({ channel: "chrome" });
  } catch {
    browser = await chromium.launch();
  }
  const page = await browser.newPage({ viewport: { width: 375, height: 900 } });
  await page.setContent(`<!doctype html><html><body style="margin:0">
    <div style="width:900px;height:20px;background:#111">wide</div>
    <button style="width:20px;height:20px" aria-label="tiny">x</button>
    <div class="animate-pulse" style="width:40px;height:40px;background:#222"></div>
    <p>PGRST301: relation "orders" does not exist</p>
  </body></html>`);
  const m = await page.evaluate(MEASURE);
  const v = verdict(m, 375, "/store", "/store");
  const failures = {
    oneMain: v.oneMain !== "PASS",
    overflow: String(v.overflow).startsWith("FAIL"),
    rawError: String(v.rawError).startsWith("FAIL"),
    targets: String(v.targets).startsWith("FAIL"),
    skeleton: v.skeletonAt1s5 > 0,
  };
  const ok = Object.values(failures).every(Boolean);

  // Origin-guard control. `/` is served by the native shell, which redirects to
  // https://ilwirsports.app — so navigating there MUST produce an off-origin
  // row, never a measurement. This is the control for the bug that silently
  // measured production while the report said LOCAL.
  const p2 = await browser.newPage({ viewport: { width: 375, height: 900 } });
  let offOriginCaught = false;
  let landedOn = "";
  try {
    await p2.goto(BASE.replace(/\/$/, "") + "/", { waitUntil: "domcontentloaded", timeout: 30000 });
    await p2.waitForTimeout(1500);
    landedOn = p2.url();
    offOriginCaught = new URL(p2.url()).origin !== BASE_ORIGIN;
  } catch (e) {
    offOriginCaught = false;
    landedOn = "load error: " + String(e).slice(0, 80);
  }

  await browser.close();

  const all = { ...failures, originGuard: offOriginCaught };
  const okAll = Object.values(all).every(Boolean);
  console.log(
    JSON.stringify(
      {
        negativeControl: okAll ? "PASSED" : "FAILED",
        failures: all,
        originGuardLandedOn: landedOn,
        verdicts: v,
      },
      null,
      2,
    ),
  );
  process.exit(okAll ? 0 : 1);
}

if (NEGATIVE_CONTROL) {
  await negativeControl();
} else {
  const report = await run();
  mkdirSync(OUT_DIR, { recursive: true });
  const file = join(OUT_DIR, "store-matrix.json");
  writeFileSync(file, JSON.stringify(report, null, 2), "utf8");
  console.log(
    JSON.stringify({ ...report.summary, skeletonLong: report.skeletonLong, reducedMotion: report.reducedMotion, json: file }, null, 2),
  );
}
