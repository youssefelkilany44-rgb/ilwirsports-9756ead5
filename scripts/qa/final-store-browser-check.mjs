/** Public Store smoke gate. No cart submission, purchase or administrative mutation. */
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { assertFullTarget, assertNoPageOverflow, assertPdpShellPadding, assertStickyBarClearance, displayedPrice, pricedProductLinks, verifyGateControls } from "./store-browser-assertions.mjs";

const selfTest = process.argv[2] === "--self-test";
const baseUrl = selfTest ? null : new URL(process.argv[2]).origin;
if (!selfTest) {
  const supplied = new URL(process.argv[2]);
  assert.ok(["https:", "http:"].includes(supplied.protocol) && !supplied.username && !supplied.password &&
    !supplied.search && !supplied.hash && supplied.pathname === "/", "Supply an explicit bare origin");
}
const label = selfTest ? "harness-controls" : process.argv[3] ?? "candidate";
assert.match(label, /^[a-zA-Z0-9_-]+$/, "Unsafe report label");
const expectedSha = process.env.QA_EXPECTED_SHA ?? null;
if (expectedSha) assert.match(expectedSha, /^[a-f0-9]{40}$/);
const outDir = process.env.QA_OUT ?? "outputs/browser";
mkdirSync(outDir, { recursive: true });
const report = { baseUrl, expectedSha, at: new Date().toISOString(), controls: [], probes: [], verdict: "NOT_RUN",
  limits: ["Read-only smoke, not order/payment proof", "DOM RTL is not translated-copy coverage", "Headless viewport is not a native keyboard test"] };
let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.QA_CHROME ?? process.env.PW_CHROMIUM_EXE });
  report.controls = await verifyGateControls(browser);
  if (selfTest) {
    report.verdict = "HARNESS_CONTROLS_PASS";
  } else {
    const context = await browser.newContext({ reducedMotion: "reduce", serviceWorkers: "block" });
    const version = await context.request.get(`${baseUrl}/version.json`);
    assert.equal(version.status(), 200, "Build identity unavailable");
    report.observedSha = (await version.json()).build;
    assert.match(report.observedSha ?? "", /^[a-f0-9]{40}$/, "Malformed build identity");
    if (expectedSha) assert.equal(report.observedSha, expectedSha, "Wrong candidate build");
    const missing = await context.request.get(`${baseUrl}/__ilwir_qa_missing_route__`);
    assert.equal(missing.status(), 404, "Missing-route negative control failed");
    const widths = (process.env.QA_WIDTHS ?? "320,360,375,390,414,768,1280").split(",").map(Number);
    assert.ok(widths.length > 0 && widths.every((width) => Number.isInteger(width) && width >= 320 && width <= 2560));
    for (const width of widths) for (const direction of ["ltr", "rtl"]) {
      const page = await context.newPage();
      await page.setViewportSize({ width, height: width < 768 ? 812 : 900 });
      const probe = { width, direction, errors: [], verdict: "NOT_RUN" };
      report.probes.push(probe);
      page.on("pageerror", (error) => probe.errors.push(/dynamically imported module/i.test(error.message)
        ? "dynamic-import-failed" : "page-runtime-error"));
      page.on("console", (message) => {
        if (message.type() === "error" && /hydrat/i.test(message.text())) probe.errors.push("hydration-error");
      });
      try {
        const response = await page.goto(`${baseUrl}/store`, { waitUntil: "domcontentloaded", timeout: 45000 });
        assert.equal(response?.status(), 200, "Store did not load");
        await page.locator('a[href*="/product/"]').first().waitFor({ state: "visible", timeout: 15000 });
        const links = await pricedProductLinks(page, baseUrl);
        assert.ok(links.length > 0, "No genuine priced product links");
        assert.deepEqual(probe.errors, [], "Store runtime errors");
        await page.evaluate((dir) => { document.documentElement.dir = dir; }, direction);
        probe.storeGeometry = await assertNoPageOverflow(page);
        // Filtering and restoring products proves hydration beyond an SSR screenshot.
        const search = page.locator("input[placeholder]").first();
        await search.fill("__ilwir_no_product_match__");
        await page.waitForFunction(() => ![...document.querySelectorAll('a[href*="/product/"]')]
          .some((node) => node.getClientRects().length && /\b(?:MYR|RM|SGD|USD)\s*\d/.test(node.textContent ?? "")), {}, { timeout: 5000 });
        assert.deepEqual(await pricedProductLinks(page, baseUrl), [], "Search did not filter products");
        await search.fill("");
        probe.productPath = process.env.QA_PRODUCT_SLUG ? `/product/${encodeURIComponent(process.env.QA_PRODUCT_SLUG)}` : links[0].path;
        const productLink = page.locator(`a[href="${probe.productPath}"]`).filter({ hasText: /\b(?:MYR|RM|SGD|USD)\s*\d/ }).first();
        await productLink.waitFor({ state: "visible", timeout: 5000 });
        await page.screenshot({ path: join(outDir, `${label}-${width}-${direction}-store.png`), fullPage: true });
        await productLink.click();
        await page.waitForURL(`${baseUrl}${probe.productPath}`, { timeout: 15000 });
        await page.getByTestId("pdp-success").waitFor({ state: "visible", timeout: 15000 });
        await page.evaluate((dir) => { document.documentElement.dir = dir; }, direction);
        probe.pdpGeometry = await assertNoPageOverflow(page);
        probe.stickyClearance = await assertStickyBarClearance(page);
        probe.shellPadding = await assertPdpShellPadding(page);
        probe.price = displayedPrice(await page.locator('[data-testid="pdp-effective-price"], [data-testid="pdp-price"]').first().innerText());
        assert.ok(await page.locator('[data-testid="pdp-gallery-hero-stills"] img, [data-testid="pdp-success"] [role="img"] > img').evaluateAll((nodes) => nodes.some((node) =>
          node.getClientRects().length && node.complete && node.naturalWidth > 0)), "No rendered product image");
        const sizes = page.getByRole("button", { name: /^(XS|S|M|L|XL|XXL|2XL|3XL)$/ });
        for (let index = 0; index < await sizes.count(); index++) {
          if (await sizes.nth(index).isEnabled()) {
            await sizes.nth(index).click();
            assert.equal(await sizes.nth(index).getAttribute("aria-pressed"), "true");
            break;
          }
        }
        if (process.env.QA_REQUIRE_PERSONALIZATION === "1") {
          const kit = page.getByRole("region", { name: "Kit personalization" });
          await kit.getByRole("button", { name: "Name + number", exact: true }).click();
          await kit.getByLabel("Printed name", { exact: true }).fill("QA PLAYER");
          const number = kit.getByLabel("Player number", { exact: true });
          await number.fill("07");
          await number.blur();
          assert.equal(await number.inputValue(), "07", "Leading zero lost");
          const confirmation = await kit.locator("dl").innerText();
          assert.match(confirmation, /QA PLAYER/, "Printed name missing from Your kit");
          assert.match(confirmation, /Number\s+07\b/, "Printed number missing from Your kit");
          probe.personalization = "QA PLAYER / 07 entered; no purchase submitted";
        }
        const controls = page.getByTestId("pdp-primary-cta");
        probe.controls = [];
        for (let index = 0; index < await controls.count(); index++) {
          const control = controls.nth(index);
          if (!(await control.isVisible())) continue;
          probe.controls.push(await assertFullTarget(control));
          await control.focus();
          assert.ok(await control.evaluate((node) => document.activeElement === node), "CTA cannot receive focus");
        }
        assert.ok(probe.controls.length > 0, "Missing primary CTA");
        assert.deepEqual(probe.errors, [], "PDP runtime errors");
        await page.screenshot({ path: join(outDir, `${label}-${width}-${direction}-pdp.png`), fullPage: true });
        probe.verdict = "PASS_READ_ONLY";
      } catch (error) {
        probe.verdict = "FAIL";
        probe.error = error.message;
        await page.screenshot({ path: join(outDir, `${label}-${width}-${direction}-failed.png`), fullPage: true }).catch(() => {});
        throw error;
      } finally { await page.close(); }
    }
    await context.close();
    report.verdict = expectedSha ? "PASS_READ_ONLY_CANDIDATE" : "UNVERIFIED_BUILD";
    if (!expectedSha) process.exitCode = 2;
  }
} catch (error) {
  report.verdict = "FAIL";
  report.error = error.message;
  process.exitCode = 1;
} finally {
  await browser?.close();
  const file = join(outDir, `final-store-${label}.json`);
  writeFileSync(file, JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ verdict: report.verdict, controls: report.controls, probes: report.probes.length, error: report.error, report: file }));
}
