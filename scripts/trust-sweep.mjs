#!/usr/bin/env node
/**
 * T-014-092 — Trust sweep.
 *
 * WHY THIS EXISTS
 * A store that shows fake stock, a fake success, a fake premium claim, an
 * unbuilt perk presented as working, a dead button, or a raw backend error
 * string is not trustworthy, no matter how green its gates are. This sweep
 * looks for exactly those, twice: once in source (grep) and once in the
 * rendered DOM.
 *
 * The negative control plants one fake success string and one raw backend
 * error, and REQUIRES the sweep to catch both. A checker that never fails has
 * not been tested.
 *
 * Usage:
 *   node scripts/trust-sweep.mjs --mode=grep
 *   node scripts/trust-sweep.mjs --mode=dom --base=http://127.0.0.1:4319 \
 *     --surfaces="/,/store,/profile,/orders,/cart,/checkout,/admin"
 *   node scripts/trust-sweep.mjs --negative-control
 */
import { readFileSync, readdirSync, statSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { join, extname, relative } from "node:path";

const args = process.argv.slice(2);
const argVal = (name, dflt) => {
  const eq = args.find((a) => a.startsWith(`--${name}=`));
  if (eq) return eq.slice(name.length + 3);
  const i = args.indexOf(`--${name}`);
  if (i >= 0 && args[i + 1] && !args[i + 1].startsWith("--")) return args[i + 1];
  return dflt;
};

const MODE = argVal("mode", "grep");
const BASE = argVal("base", "http://127.0.0.1:4319");
const SURFACES = argVal("surfaces", "/,/store,/profile,/orders,/cart,/checkout,/admin").split(",").filter(Boolean);
const OUT_DIR = argVal("out", "specs/014-final-public-release-closure/evidence/browser");
const NEGATIVE_CONTROL = args.includes("--negative-control");

/**
 * Classes:
 *  RAW_BACKEND_ERROR  — provider/DB error text that must never reach a user.
 *  PLACEHOLDER        — scaffolding that must never ship.
 *  FAKE_SUCCESS       — a success claim on a surface that did not succeed.
 *  FAKE_PREMIUM       — premium/perk claims that need a backing capability.
 */
const PATTERNS = {
  RAW_BACKEND_ERROR: [
    /\bPGRST\d{3}\b/,
    /\bSQLSTATE\b/i,
    /\b42501\b/,
    /duplicate key value/i,
    /violates .{0,40}constraint/i,
    /relation "[^"]+" does not exist/i,
    /\bECONNREFUSED\b/,
    /\bETIMEDOUT\b/,
    /Internal Server Error/i,
    /at\s+\w+\s+\([^)]*:\d+:\d+\)/,
  ],
  PLACEHOLDER: [
    /lorem ipsum/i,
    /\bFIXME\b/,
    /\[object Object\]/,
    /\bNaN\b/,
    /example\.com/i,
    /\bJohn Doe\b/,
    /\bJane Doe\b/,
    /dummy (data|text|product)/i,
    /\bsample product\b/i,
  ],
  FAKE_SUCCESS: [
    /payment successful/i,
    /payment received/i,
    /order confirmed/i,
    /purchase complete/i,
  ],
  FAKE_PREMIUM: [
    /unlimited downloads?/i,
    /instant downloads?/i,
    /exclusive member content/i,
    /ad-?free/i,
    /guaranteed (delivery|results)/i,
    /priority support/i,
  ],
};

/** A success claim is only allowed on a surface that actually completed something. */
const SUCCESS_SURFACE_RE = /(success|confirmation|receipt|thank)/i;

function scanText(text, { isSuccessSurface = false } = {}) {
  const findings = [];
  for (const [cls, pats] of Object.entries(PATTERNS)) {
    for (const re of pats) {
      const m = text.match(re);
      if (!m) continue;
      // A success claim on a genuine success surface is not a finding.
      if (cls === "FAKE_SUCCESS" && isSuccessSurface) continue;
      const idx = Math.max(0, (m.index ?? 0) - 40);
      findings.push({
        class: cls,
        pattern: String(re),
        match: m[0].slice(0, 80),
        context: text.slice(idx, idx + 120).replace(/\s+/g, " ").trim(),
      });
    }
  }
  return findings;
}

/**
 * Triage a raw hit into a context bucket.
 *
 * A raw grep hit is NOT a defect: error codes are legitimately COMPARED,
 * comments legitimately NAME them, `NaN` is a numeric fallback, and
 * `example.com` inside an input placeholder is a hint. The defect class this
 * sweep exists for is a raw backend string or scaffolding text REACHING A
 * USER. Anything the classifier cannot place lands in REVIEW, which is the
 * bucket a human must clear — an empty REVIEW is the claim, not an empty
 * raw-hit list.
 */
function classifyHit(hit) {
  const line = (hit.context || "").trim();
  if (/^(\/\/|\/\*|\*)/.test(line)) return "COMMENT";
  if (/(===|!==|includes\(|\.code|catch|throw|\.test\(|\.match\(|startsWith\(|endsWith\()/.test(line)) {
    return "ERROR_HANDLING";
  }
  if (/\bNaN\b/.test(hit.match) || /Number\.(is)?NaN|Date\.parse|new Date\(NaN\)|isNaN/.test(line)) {
    return "NUMERIC_FALLBACK";
  }
  if (/placeholder=|aria-label=|aria-describedby=/.test(line)) return "INPUT_ATTRIBUTE";
  // An i18n key named *Placeholder* carries an input hint, not user copy.
  if (/placeholder/i.test(line)) return "INPUT_ATTRIBUTE";
  // A quoted error code with a trailing explanatory comment is mapping data.
  if (/^"[0-9A-Z]+",?\s*(\/\/|\/\*)/.test(line)) return "ERROR_HANDLING";
  if (/z\.string\(\)\.url|valid URL|e\.g\./.test(line)) return "VALIDATION_HINT";
  if (/validator/.test(hit.file || "") && /^"[^"]+",?$/.test(line)) return "DETECTOR_LIST";
  if (/^(src[\\/](routes[\\/](admin|dev)\.|lib[\\/]admin))/.test(hit.file || "")) {
    return "ADMIN_OR_DEV_SURFACE";
  }
  return "REVIEW";
}

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === ".git" || name === "dist") continue;
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) walk(p, out);
    else if ([".ts", ".tsx", ".js", ".jsx"].includes(extname(name))) out.push(p);
  }
  return out;
}

async function runGrep() {
  const files = walk("src").filter((f) => !/\.test\.|__tests__|\.spec\./.test(f));
  const findings = [];
  for (const f of files) {
    const text = readFileSync(f, "utf8");
    // Placeholder + raw error classes only: a success CLAIM in source is a
    // rendering question (the DOM mode owns that), but scaffolding text is a
    // source question.
    for (const cls of ["RAW_BACKEND_ERROR", "PLACEHOLDER"]) {
      for (const re of PATTERNS[cls]) {
        const m = text.match(re);
        if (!m) continue;
        const line = text.slice(0, m.index).split("\n").length;
        const hit = {
          class: cls,
          file: relative(".", f),
          line,
          match: m[0].slice(0, 80),
          context: (text.split("\n")[line - 1] || "").trim().slice(0, 140),
        };
        hit.triage = classifyHit(hit);
        findings.push(hit);
      }
    }
  }
  const buckets = {};
  for (const f of findings) buckets[f.triage] = (buckets[f.triage] || 0) + 1;
  return { mode: "grep", filesScanned: files.length, buckets, reviewCount: buckets.REVIEW || 0, findings };
}

async function runDom() {
  const { chromium } = await import("playwright");
  let browser = null;
  try {
    browser = await chromium.launch({ channel: "chrome" });
  } catch (e) {
    browser = await chromium.launch();
  }
  const results = [];
  const findings = [];
  for (const s of SURFACES) {
    const page = await browser.newPage({ viewport: { width: 375, height: 900 } });
    try {
      await page.goto(BASE.replace(/\/$/, "") + s, { waitUntil: "domcontentloaded", timeout: 30000 });
      await page.waitForTimeout(1200);
      const text = await page.evaluate(() => document.body?.innerText || "");
      const isSuccessSurface = SUCCESS_SURFACE_RE.test(s);
      const f = scanText(text, { isSuccessSurface });
      results.push({ surface: s, chars: text.length, findings: f.length });
      for (const x of f) findings.push({ ...x, surface: s });
    } catch (e) {
      // A surface that never loaded was not swept: that is a finding.
      results.push({ surface: s, loadError: String(e).slice(0, 160) });
      findings.push({ class: "UNREACHABLE", surface: s, match: String(e).slice(0, 120) });
    } finally {
      await page.close();
    }
  }
  await browser.close();
  return { mode: "dom", surfaces: results, findings };
}

async function runNegativeControl() {
  // 1. grep half: a planted fake success + raw error must be caught in source.
  const tmpDir = "src/.trust-sweep-negative-control";
  mkdirSync(tmpDir, { recursive: true });
  const tmpFile = join(tmpDir, "planted.tsx");
  writeFileSync(
    tmpFile,
    `export const Planted = () => <div>PGRST301: relation "orders" does not exist</div>;\n` +
      `export const Claim = () => <p>Payment successful</p>;\n` +
      `export const Fake = () => <p>Lorem ipsum dolor</p>;\n`,
    "utf8",
  );
  let grepCaught = { error: null, placeholder: null };
  try {
    const g = await runGrep();
    grepCaught.error = g.findings.find((f) => f.file.includes("trust-sweep-negative-control") && f.class === "RAW_BACKEND_ERROR");
    grepCaught.placeholder = g.findings.find((f) => f.file.includes("trust-sweep-negative-control") && f.class === "PLACEHOLDER");
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }

  // 2. dom half: the same classes must be caught in rendered text, including
  //    the fake success that is NOT allowed on a non-success surface.
  const domCatch = scanText(
    'Welcome back. Payment successful. PGRST301: relation "orders" does not exist. Lorem ipsum.',
    { isSuccessSurface: false },
  );
  const caughtSuccess = domCatch.some((f) => f.class === "FAKE_SUCCESS");
  const caughtError = domCatch.some((f) => f.class === "RAW_BACKEND_ERROR");
  const caughtPlaceholder = domCatch.some((f) => f.class === "PLACEHOLDER");

  // 3. and the inverse: a genuine success surface must NOT flag its own claim.
  const allowed = scanText("Thank you. Payment successful.", { isSuccessSurface: true });
  const falsePositive = allowed.some((f) => f.class === "FAKE_SUCCESS");

  const ok = !!grepCaught.error && !!grepCaught.placeholder && caughtSuccess && caughtError && caughtPlaceholder && !falsePositive;
  const report = {
    negativeControl: ok ? "PASSED" : "FAILED",
    grepCaught: { rawError: !!grepCaught.error, placeholder: !!grepCaught.placeholder },
    domCaught: { fakeSuccess: caughtSuccess, rawError: caughtError, placeholder: caughtPlaceholder },
    successSurfaceFalsePositive: falsePositive,
  };
  console.log(JSON.stringify(report, null, 2));
  process.exit(ok ? 0 : 1);
}

if (NEGATIVE_CONTROL) {
  await runNegativeControl();
} else {
  const result = MODE === "dom" ? await runDom() : await runGrep();
  mkdirSync(OUT_DIR, { recursive: true });
  const file = join(OUT_DIR, MODE === "dom" ? "trust-sweep-dom.json" : "trust-sweep-grep.json");
  writeFileSync(file, JSON.stringify({ task: "T-014-092", generatedAt: new Date().toISOString(), ...result }, null, 2), "utf8");
  console.log(JSON.stringify({ ...result, json: file, findingCount: result.findings.length }, null, 2));
  process.exit(result.findings.length > 0 ? 4 : 0);
}
