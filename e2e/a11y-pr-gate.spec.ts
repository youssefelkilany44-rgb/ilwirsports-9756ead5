/**
 * T082–T084 — axe-core accessibility PR gate (spec 007 Phase 10).
 *
 * Provenance: harness started by the first A3 pass (untracked WIP), finished
 * by the second A3 pass. Both passes are the proof lane; no product code.
 *
 * Gate rules:
 *  1. axe-core engine version is PINNED — a dependency bump without updating
 *     AXE_PIN here fails the gate, so a silent scanner change can never
 *     redefine what "passing" means.
 *  2. The WCAG coverage limit is PRINTED on every result: axe with
 *     wcag2a+2aa+21aa tags covers roughly HALF of WCAG success criteria
 *     (~57% of 2.x A+AA by axe's own rule documentation). A green gate is
 *     necessary, not sufficient — it does not certify WCAG conformance.
 *  3. Negative control first: all three local detectors must be seen FIRING
 *     (missing label, focus trap, sub-12px text) before any pass is trusted.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
/** Engine version, resolved without tripping package.json "exports".
 *  createRequire keeps this independent of any export-map allowlist. */
const axePkgPath = require.resolve("axe-core/package.json");
const AXE_ENGINE_VERSION: string = require(axePkgPath).version;
/** The pin. Bump this and this comment together, deliberately.
 *  Matches the installed axe-core engine (hoisted from @axe-core/playwright
 *  ^4.12.1 in package.json — verified 4.12.1 at gate-authoring time). */
const AXE_PIN = "4.12.1";
/** Printed everywhere a result is reported (T083). */
const COVERAGE_LIMIT =
  "LIMIT: axe-core with wcag2a+wcag2aa+wcag21aa tags covers ~50% of WCAG 2.x A/AA success criteria — a green gate is necessary, not sufficient.";

type GateFailure = "missing-label" | "keyboard-trap" | "text-below-12px";

async function runLocalGate(page: Page): Promise<GateFailure[]> {
  const failures: GateFailure[] = [];
  const axe = await new AxeBuilder({ page }).include("#a3-negative-control").analyze();
  if (axe.violations.some((violation) => violation.id === "label")) failures.push("missing-label");
  await page.locator("#a3-focus-trap").focus();
  await page.keyboard.press("Tab");
  if (await page.evaluate(() => document.activeElement?.id === "a3-focus-trap"))
    failures.push("keyboard-trap");
  const textBelowMinimum = await page
    .locator("#a3-too-small")
    .evaluate((element) => Number.parseFloat(getComputedStyle(element).fontSize) < 12);
  if (textBelowMinimum) failures.push("text-below-12px");
  return failures;
}

test.describe("Spec 007 T082-T084 accessibility PR gate", () => {
  test("gate identity: axe engine is the pinned version, coverage limit stated", async () => {
    console.log(`AXE-CORE ENGINE: ${AXE_ENGINE_VERSION} (pin ${AXE_PIN})`);
    console.log(COVERAGE_LIMIT);
    expect(
      AXE_ENGINE_VERSION,
      `axe-core must be pinned at ${AXE_PIN}; found ${AXE_ENGINE_VERSION}. If this bump is deliberate, update AXE_PIN and re-run the negative control.`,
    ).toBe(AXE_PIN);
  });

  test("T084 negative control proves all three blocking detectors fire", async ({ page }) => {
    await page.goto("/admin/login", { waitUntil: "domcontentloaded" });
    await page.evaluate(() => {
      const fixture = document.createElement("section");
      fixture.id = "a3-negative-control";
      fixture.innerHTML =
        '<input id="a3-unlabelled"><button id="a3-focus-trap">trap</button><p id="a3-too-small" style="font-size: 10px">too small</p>';
      fixture
        .querySelector("#a3-focus-trap")
        ?.addEventListener("keydown", (event) => event.preventDefault());
      document.body.append(fixture);
    });
    await expect(runLocalGate(page)).resolves.toEqual([
      "missing-label",
      "keyboard-trap",
      "text-below-12px",
    ]);
  });

  test("blocking axe scan: public admin-login must have no serious or critical violations", async ({
    page,
  }) => {
    await page.goto("/admin/login", { waitUntil: "networkidle" });
    const result = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    const blockers = result.violations.filter((violation) =>
      ["serious", "critical"].includes(violation.impact ?? ""),
    );
    console.log(`AXE-CORE ENGINE: ${AXE_ENGINE_VERSION} (pin ${AXE_PIN})`);
    console.log(COVERAGE_LIMIT);
    console.log(
      `axe rules run: ${result.testEngine.version}; passes=${result.passes.length} violations=${result.violations.length} incomplete=${result.incomplete.length} (incomplete rules are NOT counted as pass)`,
    );
    expect(
      blockers,
      JSON.stringify(
        blockers.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length })),
      ),
    ).toEqual([]);
  });
});
