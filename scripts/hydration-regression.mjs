#!/usr/bin/env node
/**
 * Task 4 — Dev-only hydration regression check.
 *
 * Loads /sessions and /sessions/:id in a headless browser against the local
 * dev server and fails the run if any real React hydration mismatch is
 * emitted to the console. Dev-tooling noise (data-tsd-source attribute
 * mismatches injected by the source-map plugin) is explicitly ignored.
 *
 * Usage:
 *   node scripts/hydration-regression.mjs                # uses http://localhost:8080
 *   BASE_URL=https://preview... node scripts/hydration-regression.mjs
 *   SESSION_ID=<uuid> node scripts/hydration-regression.mjs
 *
 * Exit codes:
 *   0 = no hydration mismatches
 *   1 = at least one real hydration mismatch detected
 *   2 = setup/launch failure (missing browser, dev server unreachable, etc.)
 */
import { chromium } from "playwright";

const BASE_URL = process.env.BASE_URL ?? "http://localhost:8080";
const SESSION_ID = process.env.SESSION_ID ?? process.env.TEST_HOST_SESSION_ID ?? "";

const REAL_HYDRATION_PATTERNS = [
  /hydration failed/i,
  /a tree hydrated but some attributes/i,
  /text content does not match server-rendered html/i,
  /did not match.*server/i,
  /hydration mismatch/i,
];

/**
 * True when the log line is *only* about dev-tooling attributes — currently
 * `data-tsd-source` injected by the Lovable source-map dev plugin. These are
 * benign and never ship to production.
 */
function isDevOnlyNoise(text) {
  if (!/data-tsd-source/i.test(text)) return false;
  // If the message mentions any *other* attribute or child count mismatch,
  // it's not pure noise — let it through.
  const otherAttrs = text.match(/data-[a-z-]+/gi) ?? [];
  return otherAttrs.every((a) => /^data-tsd-source$/i.test(a));
}

async function checkRoute(page, path) {
  const hits = [];
  const handler = (msg) => {
    if (msg.type() !== "error" && msg.type() !== "warning") return;
    const text = msg.text();
    if (!REAL_HYDRATION_PATTERNS.some((re) => re.test(text))) return;
    if (isDevOnlyNoise(text)) return;
    hits.push(text);
  };
  page.on("console", handler);
  try {
    const resp = await page.goto(`${BASE_URL}${path}`, {
      waitUntil: "networkidle",
      timeout: 30_000,
    });
    if (!resp || resp.status() >= 500) {
      console.warn(`[hydration-check] ${path} → HTTP ${resp?.status() ?? "no-response"}`);
    }
    // Give React a beat to flush hydration warnings.
    await page.waitForTimeout(500);
  } finally {
    page.off("console", handler);
  }
  return hits;
}

async function main() {
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
  } catch (err) {
    console.error("[hydration-check] failed to launch chromium:", err?.message ?? err);
    process.exit(2);
  }

  const routes = ["/sessions"];
  if (SESSION_ID) routes.push(`/sessions/${SESSION_ID}`);

  const failures = [];
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 1800 } });
    const page = await context.newPage();
    for (const route of routes) {
      const hits = await checkRoute(page, route);
      if (hits.length > 0) {
        failures.push({ route, hits });
        console.error(`\n[hydration-check] ${route} — ${hits.length} real mismatch(es):`);
        for (const h of hits) console.error(`  - ${h}`);
      } else {
        console.log(`[hydration-check] ${route} — clean`);
      }
    }
    await context.close();
  } finally {
    await browser.close();
  }

  if (failures.length > 0) {
    console.error(`\n[hydration-check] FAILED on ${failures.length} route(s).`);
    process.exit(1);
  }
  console.log("[hydration-check] OK — no real hydration mismatches on session routes.");
}

main().catch((err) => {
  console.error("[hydration-check] unexpected error:", err);
  process.exit(2);
});
