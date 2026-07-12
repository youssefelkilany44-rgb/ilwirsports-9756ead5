#!/usr/bin/env node
/**
 * Poster Parity CI runner.
 *
 * Boots a headless Chromium against the project's dev/preview URL and reads
 * the machine-readable status emitted by `/poster-diff`:
 *   - data-testid="poster-diff-status"        → "running" | "passed" | "failed"
 *   - data-testid="poster-diff-failed-count"  → number of failing checks
 *   - data-testid="poster-diff-fail-moods"    → comma-joined failing mood keys
 *
 * Exit code is 0 on pass, 1 on any failure. CI logs include the failing
 * mood keys and a screenshot path so reviewers can open the artifact.
 *
 * Usage:
 *   POSTER_DIFF_URL=https://<preview>.lovable.app/poster-diff \
 *     node scripts/poster-diff-ci.mjs
 */
import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");
const ARTIFACTS = join(ROOT, "artifacts", "poster-diff");
mkdirSync(ARTIFACTS, { recursive: true });

const URL = process.env.POSTER_DIFF_URL || "http://localhost:5173/poster-diff";
const TIMEOUT_MS = Number(process.env.POSTER_DIFF_TIMEOUT_MS ?? 120_000);

const browser = await chromium.launch();
const ctx = await browser.newContext({
  viewport: { width: 1440, height: 1800 },
  deviceScaleFactor: 1,
});
const page = await ctx.newPage();

console.log(`[poster-diff-ci] navigating to ${URL}`);
try {
  await page.goto(URL, { waitUntil: "domcontentloaded", timeout: 30_000 });
} catch (e) {
  console.error("[poster-diff-ci] failed to load:", e instanceof Error ? e.message : e);
  await browser.close();
  process.exit(2);
}

// Wait for the runner to settle (status leaves "running")
const start = Date.now();
let status = "running";
let failedCount = "0";
let failMoods = "";
while (Date.now() - start < TIMEOUT_MS) {
  status =
    (await page.getByTestId("poster-diff-status").textContent({ timeout: 5_000 })) ?? "running";
  if (status !== "running") break;
  await page.waitForTimeout(1_000);
}

failedCount = (await page.getByTestId("poster-diff-failed-count").textContent()) ?? "?";
failMoods = (await page.getByTestId("poster-diff-fail-moods").textContent()) ?? "";

const screenshotPath = join(ARTIFACTS, "poster-diff.png");
await page.screenshot({ path: screenshotPath, fullPage: true });
writeFileSync(
  join(ARTIFACTS, "result.json"),
  JSON.stringify({ status, failedCount, failMoods, url: URL }, null, 2),
);

await browser.close();

console.log(`[poster-diff-ci] status=${status} failed=${failedCount} moods=${failMoods || "none"}`);
console.log(`[poster-diff-ci] screenshot: ${screenshotPath}`);

if (status !== "passed") {
  console.error(
    `[poster-diff-ci] ❌ poster parity FAILED — ${failedCount} checks failed across moods: ${failMoods || "(none)"}`,
  );
  process.exit(1);
}
console.log("[poster-diff-ci] ✅ all posters parity-checked");
