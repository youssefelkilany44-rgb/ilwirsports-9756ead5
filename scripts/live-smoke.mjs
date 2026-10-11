#!/usr/bin/env node
/**
 * LIVE SMOKE — run after EVERY Publish (owner rule 2026-10-11: no local builds;
 * test the live URL). Critical user journeys against https://ilwirsports.app,
 * with real client-side navigation, because both 2026-10-11 store bugs only
 * appeared on in-app navigation (stale cache, degraded loader) and never on a
 * fresh page load or in a unit test.
 *
 *   node scripts/live-smoke.mjs                     # guest journeys
 *   node scripts/live-smoke.mjs --expect-sha <sha>  # also pin /version.json
 *   ILWIR_STORAGE_STATE=<file> node scripts/live-smoke.mjs --signed-in
 *       signed-in cart journey. The file is a Playwright storageState the
 *       OWNER exports from a browser they signed into. Never a password, never
 *       committed (keep it in .secrets_vault).
 *
 * Exit 0 = every check passed; 1 = at least one FAIL (printed with evidence).
 */
import { chromium } from "playwright";

const BASE = process.env.ILWIR_BASE_URL || "https://ilwirsports.app";
const args = process.argv.slice(2);
const expectSha = args.includes("--expect-sha") ? args[args.indexOf("--expect-sha") + 1] : null;
const signedIn = args.includes("--signed-in");
const results = [];
const record = (name, ok, evidence) => {
  results.push({ name, ok, evidence });
  process.stdout.write(`${ok ? "PASS" : "FAIL"}  ${name}${evidence ? ` — ${evidence}` : ""}\n`);
};

// Copy that must never be on a working screen.
const BROKEN = /Something went wrong|Piece unavailable|Couldn't load|NaN|undefined|STEP NAN/i;
const settle = (page, ms = 2500) => page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {}).then(() => page.waitForTimeout(ms));
const mainText = (page) => page.evaluate(() => (document.querySelector("main") || document.body).innerText);

async function run() {
  if (expectSha) {
    const v = await fetch(`${BASE}/version.json`, { cache: "no-store" }).then((r) => r.json()).catch(() => ({}));
    // Lovable sometimes builds without git metadata and stamps "unknown":
    // that is "cannot verify", never a pass. Fingerprint by behaviour instead.
    const unknown = !/^[a-f0-9]{7,40}$/.test(String(v.build || ""));
    record("version.json = expected SHA", !unknown && String(v.build).startsWith(expectSha),
      unknown ? `UNVERIFIABLE: live build "${v.build}" (no git SHA stamped)` : `live ${String(v.build).slice(0, 9)}`);
  }

  // Use the machine's Chrome (no browser download); fall back to Playwright's.
  const browser = await chromium.launch({ headless: true, channel: "chrome" })
    .catch(() => chromium.launch({ headless: true }));
  try {
    // ---- Guest journeys (375px, mobile is first-class) ----------------------
    const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true });
    const page = await ctx.newPage();
    const pageErrors = [];
    page.on("pageerror", (e) => pageErrors.push(String(e.message).slice(0, 120)));

    for (const path of ["/", "/store", "/sessions", "/leagues", "/tournaments", "/compete", "/leaderboards", "/clubs", "/membership", "/blog", "/about"]) {
      const t0 = Date.now();
      const errsBefore = pageErrors.length;
      const res = await page.goto(BASE + path, { waitUntil: "domcontentloaded", timeout: 30000 }).catch((e) => ({ status: () => `ERR ${e.message}` }));
      await settle(page);
      const text = await mainText(page);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      const status = typeof res?.status === "function" ? res.status() : "?";
      const bad = BROKEN.exec(text)?.[0];
      record(`guest ${path}`, status === 200 && !bad && !overflow, `${status} ${Date.now() - t0}ms${bad ? ` "${bad}"` : ""}${overflow ? " horizontal overflow" : ""}`);
      // Per-route hydration check (React #418 = server HTML != first client render).
      const newErrs = pageErrors.slice(errsBefore);
      record(`guest ${path} hydrates cleanly`, newErrs.length === 0, newErrs.map((e) => e.match(/#\d+/)?.[0] || e.slice(0, 40)).join(", "));
    }

    // Store → every listed product via IN-APP navigation must show a real CTA.
    await page.goto(BASE + "/store", { waitUntil: "domcontentloaded" });
    await settle(page);
    const slugs = await page.evaluate(() => [...new Set([...document.querySelectorAll('a[href^="/product/"]')].map((a) => a.getAttribute("href")))]);
    record("store lists products", slugs.length > 0, `${slugs.length} product links`);
    for (const href of slugs.slice(0, 8)) {
      await page.goto(BASE + "/store", { waitUntil: "domcontentloaded" });
      await settle(page, 1500);
      const t0 = Date.now();
      await page.locator(`a[href="${href}"]`).first().click().catch(() => {});
      // In-app nav waits on the SEO loader before painting the PDP; wait for a
      // real CTA (up to 15 s) and record how long the old screen stayed up.
      await page.waitForFunction(
        () => /add to cart|buy it now|get it free|sign in to buy|select size|claim|piece unavailable/i.test((document.querySelector("main") || document.body).innerText) && !/Official Store/i.test((document.querySelector("main") || document.body).innerText.slice(0, 200)),
        null, { timeout: 15000 },
      ).catch(() => {});
      const paintMs = Date.now() - t0;
      const text = await mainText(page);
      const cta = /add to cart|buy it now|get it free|sign in to buy|select size|choose your kit|claim/i.test(text);
      const bad = BROKEN.exec(text)?.[0];
      record(`in-app PDP ${href}`, cta && !bad, `${bad ? `"${bad}"` : cta ? "CTA present" : "no buy/claim CTA"} after ${paintMs}ms`);
      record(`in-app PDP ${href} paints < 3 s`, paintMs < 3000, `${paintMs}ms on the previous screen`);
    }

    // Signed-out private pages ask to sign in; never pretend to be empty (D-055).
    await page.goto(BASE + "/orders", { waitUntil: "domcontentloaded" });
    await settle(page);
    const ordersText = await mainText(page);
    record("guest /orders asks to sign in", !/don't have any orders yet/i.test(ordersText), ordersText.replace(/\s+/g, " ").slice(0, 80));

    record("no uncaught page errors (guest)", pageErrors.length === 0, pageErrors.slice(0, 3).join(" | "));
    await ctx.close();

    // ---- Signed-in cart journey (stale-cache regression, 2026-10-11) --------
    if (signedIn) {
      const state = process.env.ILWIR_STORAGE_STATE;
      if (!state) record("signed-in journey", false, "set ILWIR_STORAGE_STATE to an owner-exported storageState file");
      else {
        const sctx = await browser.newContext({ storageState: state, viewport: { width: 375, height: 812 }, isMobile: true });
        const p = await sctx.newPage();
        await p.goto(BASE + "/cart", { waitUntil: "domcontentloaded" }); // prime the cache
        await settle(p);
        const before = await p.evaluate(() => document.querySelectorAll('[data-testid="cart-success"] li, [data-testid^="cart-line"]').length);
        await p.goto(BASE + "/store", { waitUntil: "domcontentloaded" });
        await settle(p);
        const target = slugs.find((s) => /qa-ramadan-training-plan/.test(s)) || slugs[0];
        await p.locator(`a[href="${target}"]`).first().click();
        await settle(p);
        const add = p.getByRole("button", { name: /^add to cart$/i }).first();
        if (!(await add.isVisible().catch(() => false))) record("signed-in add to cart", false, `no Add to cart on ${target}`);
        else {
          await add.click();
          await p.getByRole("button", { name: /view bag/i }).first().click({ timeout: 10000 }).catch(() => {});
          await settle(p);
          const text = await mainText(p);
          record("signed-in: bag shows the item right after 'added to bag'", !/bag awaits/i.test(text), text.replace(/\s+/g, " ").slice(0, 100));
          record("signed-in: line count did not drop", (await p.evaluate(() => document.querySelectorAll('[data-testid="cart-success"] li, [data-testid^="cart-line"]').length)) >= before, "");
        }
        await sctx.close();
      }
    }
  } finally {
    await browser.close();
  }

  const failed = results.filter((r) => !r.ok);
  process.stdout.write(`\nLIVE SMOKE: ${results.length - failed.length}/${results.length} passed${failed.length ? ` — ${failed.length} FAIL` : ""}\n`);
  process.exit(failed.length ? 1 : 0);
}

run().catch((e) => {
  process.stdout.write(`LIVE SMOKE crashed: ${e.stack || e}\n`);
  process.exit(1);
});
