#!/usr/bin/env node
/**
 * T271 / S-G03 — is the stale-order sweeper actually firing?
 *
 * The sweeper flips `pending` orders to `abandoned` after 15 minutes. The claim
 * under test is that it is NOT firing: A3's probe orders were still `pending`
 * at 25+ minutes.
 *
 * There is no heartbeat table, so the only honest evidence available without
 * database access is the product's own surface. A `pending` order whose
 * reservation hold has already expired is an order the sweeper should have
 * collected. If those exist, the sweeper is not running — that is a confirmed
 * observation, not an inference.
 *
 * Negative control: the same page must render at least one order at all. An
 * empty page proves nothing, because "no stale orders" and "no orders" look
 * identical and only one of them is good news.
 *
 * Usage: node scripts/sweeper-observation.mjs [--out DIR]
 */
import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const BASE = process.env.WALK_BASE ?? "https://ilwirsports.app";
const EMAIL = process.env.WALK_EMAIL;
const PASSWORD = process.env.WALK_PASSWORD;
const OUT = (() => {
  const i = process.argv.indexOf("--out");
  return i > -1 ? process.argv[i + 1] : "docs/agentic/evidence/sweeper";
})();

if (!EMAIL || !PASSWORD) {
  console.error("WALK_EMAIL and WALK_PASSWORD must be set.");
  process.exit(2);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch(
    process.env.WALK_CHANNEL === "bundled" ? {} : { channel: process.env.WALK_CHANNEL ?? "chrome" },
  );
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

  await page.goto(`${BASE}/login`, { waitUntil: "networkidle", timeout: 60000 });
  await page.waitForSelector('input[type="password"]', { timeout: 30000 });
  await sleep(1200);
  await page.fill('input[type="email"], input[name="email"]', EMAIL);
  await page.fill('input[type="password"]', PASSWORD);
  await Promise.all([
    page.waitForURL((u) => !u.pathname.includes("/login"), { timeout: 60000 }),
    page.press('input[type="password"]', "Enter"),
  ]);

  await page.goto(`${BASE}/admin/orders`, { waitUntil: "networkidle", timeout: 60000 });
  await page.waitForSelector("main", { timeout: 30000 });
  await sleep(2500);

  // Click the `pending` filter so the page asks the server for that status only.
  const pendingButton = page.locator("button", { hasText: /^pending/i }).first();
  const hasFilter = (await pendingButton.count()) > 0;
  if (hasFilter) {
    await pendingButton.click();
    await sleep(2500);
  }

  const bodyText = (await page.evaluate(() => document.querySelector("main")?.innerText ?? "")) ?? "";
  await page.screenshot({ path: join(OUT, "admin-orders-pending.png"), fullPage: true });

  // Each order row renders "#<id-prefix>" and a status chip.
  const rows = await page.evaluate(() => {
    const main = document.querySelector("main");
    if (!main) return [];
    const out = [];
    for (const el of main.querySelectorAll("*")) {
      const t = (el.textContent ?? "").trim();
      if (!/^#[0-9a-f]{8}$/i.test(t)) continue;
      // Walk up to the row container and take its text once.
      let node = el;
      for (let i = 0; i < 4 && node.parentElement; i += 1) node = node.parentElement;
      const rowText = (node.textContent ?? "").replace(/\s+/g, " ").trim();
      out.push({ id: t, rowText });
    }
    return out;
  });

  const unique = [...new Map(rows.map((r) => [r.id, r])).values()];
  const expired = unique.filter((r) => /Hold expired/i.test(r.rowText));
  const pending = unique.filter((r) => /\bpending\b/i.test(r.rowText));

  const verdict = {
    base: BASE,
    checkedAt: new Date().toISOString(),
    filterClicked: hasFilter,
    ordersOnPage: unique.length,
    pendingOnPage: pending.length,
    pendingWithExpiredHold: expired.length,
    // The negative control: an empty page cannot support any conclusion.
    negativeControlPassed: unique.length > 0,
    conclusion:
      unique.length === 0
        ? "INCONCLUSIVE — no orders rendered; this page cannot answer the question."
        : expired.length > 0
          ? "NOT FIRING — pending orders exist whose hold has already expired and were not swept."
          : "NO EVIDENCE OF FAILURE — no pending order is past its hold on this page. Does not prove the cron runs; proves nothing is stuck right now.",
    samples: expired.slice(0, 10).map((r) => ({ id: r.id, text: r.rowText.slice(0, 220) })),
    pageTextHead: bodyText.slice(0, 800),
  };

  writeFileSync(join(OUT, "sweeper-observation.json"), JSON.stringify(verdict, null, 2));
  await browser.close();

  console.log(`orders on page        : ${verdict.ordersOnPage}`);
  console.log(`pending on page       : ${verdict.pendingOnPage}`);
  console.log(`pending, hold expired : ${verdict.pendingWithExpiredHold}`);
  console.log(`negative control      : ${verdict.negativeControlPassed ? "passed" : "FAILED"}`);
  console.log(`\n${verdict.conclusion}`);
  for (const s of verdict.samples) console.log(`  ${s.id} — ${s.text}`);
  process.exitCode = verdict.negativeControlPassed ? 0 : 1;
}

main().catch((e) => {
  console.error("sweeper observation failed:", e?.message ?? e);
  process.exit(1);
});
