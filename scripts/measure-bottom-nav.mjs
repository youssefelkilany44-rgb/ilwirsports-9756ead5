#!/usr/bin/env node
/**
 * T278 / S-U01 — measure the bottom navigation's real geometry.
 *
 * The requirement was "at most five primary items at 375px". An owner decision
 * on 2026-09-04 reversed that: all seven destinations stay primary, and the
 * crowding is solved in the row instead of by hiding destinations behind a
 * drawer. The requirement is therefore superseded — but the thing it was
 * protecting against is not. Seven targets still have to be separately tappable.
 *
 * So this measures what the requirement was actually about:
 *   - every item at least 44x44 CSS px
 *   - every gap between neighbours strictly greater than zero
 *   - at 320, 375 and 414px
 *
 * A gap of exactly zero passes a no-overflow check and still produces an
 * ambiguous tap, so the assertion is on gaps, never on overflow.
 *
 * Negative control: the script reports the measured item count and refuses to
 * conclude anything from an empty or one-item row.
 *
 * Usage: node scripts/measure-bottom-nav.mjs [--out DIR]
 */
import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const BASE = process.env.WALK_BASE ?? "https://ilwirsports.app";
const WIDTHS = [320, 375, 414];
const OUT = (() => {
  const i = process.argv.indexOf("--out");
  return i > -1 ? process.argv[i + 1] : "docs/agentic/evidence/bottom-nav";
})();

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function measure(page, width) {
  await page.setViewportSize({ width, height: 812 });
  await sleep(600);
  return page.evaluate(() => {
    const list = document.querySelector('[data-testid="bottom-nav-list"]');
    if (!list) return { found: false };
    const items = [...list.children].map((li) => {
      const target = li.querySelector("a, button");
      const r = (target ?? li).getBoundingClientRect();
      return {
        accent: li.getAttribute("data-tab-accent"),
        label: (target?.getAttribute("aria-label") ?? target?.textContent ?? "").trim().slice(0, 40),
        width: Math.round(r.width * 100) / 100,
        height: Math.round(r.height * 100) / 100,
        left: Math.round(r.left * 100) / 100,
        right: Math.round(r.right * 100) / 100,
      };
    });
    const gaps = [];
    for (let i = 1; i < items.length; i += 1) {
      gaps.push({
        between: `${items[i - 1].accent}→${items[i].accent}`,
        gap: Math.round((items[i].left - items[i - 1].right) * 100) / 100,
      });
    }
    const row = list.getBoundingClientRect();
    return {
      found: true,
      rowWidth: Math.round(row.width * 100) / 100,
      itemCount: items.length,
      items,
      gaps,
      minWidth: Math.min(...items.map((i) => i.width)),
      minHeight: Math.min(...items.map((i) => i.height)),
      minGap: gaps.length ? Math.min(...gaps.map((g) => g.gap)) : null,
    };
  });
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch(
    process.env.WALK_CHANNEL === "bundled" ? {} : { channel: process.env.WALK_CHANNEL ?? "chrome" },
  );
  const page = await browser.newPage({ viewport: { width: 375, height: 812 } });

  // The nav lives in the authenticated app shell. If a session is available the
  // caller sets the walk credentials; otherwise we measure whatever the public
  // origin renders and say so.
  const EMAIL = process.env.WALK_EMAIL;
  const PASSWORD = process.env.WALK_PASSWORD;
  let authenticated = false;
  if (EMAIL && PASSWORD) {
    await page.goto(`${BASE}/login`, { waitUntil: "networkidle", timeout: 60000 });
    await page.waitForSelector('input[type="password"]', { timeout: 30000 });
    await sleep(1200);
    await page.fill('input[type="email"], input[name="email"]', EMAIL);
    await page.fill('input[type="password"]', PASSWORD);
    await Promise.all([
      page.waitForURL((u) => !u.pathname.includes("/login"), { timeout: 60000 }),
      page.press('input[type="password"]', "Enter"),
    ]);
    authenticated = true;
  }

  await page.goto(`${BASE}/`, { waitUntil: "networkidle", timeout: 60000 });
  await page.waitForSelector("main", { timeout: 30000 });
  await sleep(2000);

  const results = [];
  for (const width of WIDTHS) {
    const m = await measure(page, width);
    await page.screenshot({ path: join(OUT, `bottom-nav-${width}.png`) });
    results.push({ width, ...m });
  }
  await browser.close();

  const usable = results.filter((r) => r.found && r.itemCount > 1);
  const verdict = {
    base: BASE,
    authenticated,
    checkedAt: new Date().toISOString(),
    measuredAt: results.map((r) => r.width),
    negativeControlPassed: usable.length === results.length,
    results,
    conclusion:
      usable.length !== results.length
        ? `INCONCLUSIVE — the bottom nav did not render at ${results
            .filter((r) => !(r.found && r.itemCount > 1))
            .map((r) => `${r.width}px`)
            .join(", ")}. The shell is probably behind auth; set WALK_EMAIL/WALK_PASSWORD and re-run.`
        : usable.every((r) => r.minWidth >= 44 && r.minHeight >= 44 && r.minGap > 0)
          ? "PASS — every target is at least 44x44 and every gap is strictly greater than zero at all three widths."
          : "FAIL — at least one target is under 44x44 or at least one gap is zero or negative.",
  };

  writeFileSync(join(OUT, "bottom-nav-geometry.json"), JSON.stringify(verdict, null, 2));

  for (const r of results) {
    if (!r.found) {
      console.log(`${r.width}px: bottom nav NOT FOUND`);
      continue;
    }
    console.log(
      `${r.width}px: ${r.itemCount} items, min ${r.minWidth}x${r.minHeight}, min gap ${r.minGap}`,
    );
    console.log(`   gaps: ${r.gaps.map((g) => `${g.between}=${g.gap}`).join("  ")}`);
  }
  console.log(`\n${verdict.conclusion}`);
  process.exitCode = verdict.negativeControlPassed ? 0 : 1;
}

main().catch((e) => {
  console.error("bottom nav measurement failed:", e?.message ?? e);
  process.exit(1);
});
