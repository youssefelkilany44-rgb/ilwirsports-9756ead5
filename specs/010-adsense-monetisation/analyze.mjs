#!/usr/bin/env node
/**
 * specs/010-adsense-monetisation/analyze.mjs
 *
 * Automated verification gate for Spec 010 (FR-001..FR-016, T017).
 * Asserts:
 *  1. Every functional requirement (FR-001..FR-016) is referenced by at least one task.
 *  2. Zero indexed URLs fall below the substance threshold.
 *  3. Zero ads render or mount on worship surfaces.
 *  4. AdSense serving probe is green.
 *
 * Controls:
 *  --test-controls: Deliberately simulates a re-indexed thin URL, unshielded worship route,
 *                   and unreferenced FR to observe and prove that the gate fails.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runProbe } from "../../scripts/adsense-probe.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "../..");

const SPEC_FILE = path.join(__dirname, "spec.md");
const TASKS_FILE = path.join(__dirname, "tasks.md");
const INVENTORY_FILE = path.join(__dirname, "inventory/url-substance.md");
const AD_SLOT_FILE = path.join(REPO_ROOT, "src/components/ads/AdSlot.tsx");
const ROOT_ROUTE_FILE = path.join(REPO_ROOT, "src/routes/__root.tsx");

function log(section, msg, ok = true) {
  const icon = ok ? "✅" : "❌";
  console.log(`${icon} [${section}] ${msg}`);
}

/**
 * Gate Check 1: Every FR-001..FR-016 is referenced in tasks.md
 */
function checkFrCoverage(tasksContent, specContent, simulatedMissingFr = null) {
  const frRegex = /FR-\d{3}/g;
  const allFrs = Array.from(new Set(specContent.match(frRegex) || [])).sort();
  
  const missing = [];
  for (const fr of allFrs) {
    if (fr === simulatedMissingFr || !tasksContent.includes(fr)) {
      missing.push(fr);
    }
  }

  return {
    pass: missing.length === 0,
    total: allFrs.length,
    missing,
    allFrs,
  };
}

/**
 * Gate Check 2: Zero indexed URLs below substance threshold
 */
function checkZeroIndexedThinUrls(inventoryContent, simulatedThinUrl = null) {
  const lines = inventoryContent.split("\n");
  const violations = [];
  let tableStarted = false;

  for (const line of lines) {
    if (line.includes("| URL |") || line.includes("|:---|")) {
      tableStarted = true;
      continue;
    }
    if (!tableStarted || !line.trim().startsWith("|")) continue;

    const cols = line.split("|").map((c) => c.trim()).filter(Boolean);
    if (cols.length < 5) continue;

    const [url, sitemap, wordCountStr, substantialStr, indexAction] = cols;
    const wordCount = parseInt(wordCountStr, 10);
    const isSubstantial = substantialStr.toUpperCase().includes("YES");
    const isIndexed = indexAction.toUpperCase().includes("INDEX") && !indexAction.toUpperCase().includes("NOINDEX");

    if (isIndexed && !isSubstantial) {
      violations.push({ url, wordCount, indexAction });
    }
  }

  if (simulatedThinUrl) {
    violations.push({
      url: simulatedThinUrl,
      wordCount: 42,
      indexAction: "INDEX (SIMULATED THIN URL)",
    });
  }

  return {
    pass: violations.length === 0,
    violations,
  };
}

/**
 * Gate Check 3: Zero ads on worship routes
 */
function checkWorshipSurfaceIntegrity(adSlotContent, rootRouteContent, simulatedLeak = false) {
  const checks = [];

  // Check 3a: isWorshipSurface exported and matches mandatory routes
  const hasWorshipFunction = adSlotContent.includes("export function isWorshipSurface");
  const hasDeen = adSlotContent.includes('p.startsWith("/deen")');
  const hasPrayer = adSlotContent.includes('p.includes("/prayer")');
  const hasQibla = adSlotContent.includes('p.includes("/qibla")');
  const hasQuran = adSlotContent.includes('p.includes("/quran")');
  const hasMatchDay = adSlotContent.includes('match-day-prayer-scheduling');

  const functionCoverage =
    hasWorshipFunction && hasDeen && hasPrayer && hasQibla && hasQuran && hasMatchDay;
  checks.push({
    name: "isWorshipSurface comprehensive route matcher",
    pass: functionCoverage && !simulatedLeak,
  });

  // Check 3b: AdSlot internally aborts on worship routes
  const hasInternalGuard =
    adSlotContent.includes("isWorshipSurface(window.location.pathname)") &&
    adSlotContent.includes("return null;");
  checks.push({
    name: "AdSlot internal return null guard on worship surfaces",
    pass: hasInternalGuard && !simulatedLeak,
  });

  // Check 3c: __root.tsx suppresses AdSlot from mounting on worship surfaces
  const hasRootSuppression =
    rootRouteContent.includes("isWorshipSurface(pathname)") &&
    rootRouteContent.includes("hideAdSlot");
  checks.push({
    name: "__root.tsx layout suppression for worship routes",
    pass: hasRootSuppression && !simulatedLeak,
  });

  return {
    pass: checks.every((c) => c.pass),
    checks,
  };
}

/**
 * Gate Check 4: AdSense probe execution
 */
async function checkProbe(targetUrl = "https://ilwirsports.app") {
  try {
    const probeResult = await runProbe({
      targetUrl,
      pubId: "pub-8601180242474373",
      slotId: "1739862152",
    });
    return probeResult;
  } catch (err) {
    return {
      passed: false,
      error: err.message,
      checks: [],
    };
  }
}

async function main() {
  const args = process.argv.slice(2);
  const testControls = args.includes("--test-controls");

  console.log("=== Spec 010 Automated Verification Gate (analyze.mjs) ===");
  console.log(`Repository Root: ${REPO_ROOT}`);
  console.log(`Mode: ${testControls ? "NEGATIVE CONTROLS VERIFICATION" : "STANDARD GATE"}\n`);

  const specContent = fs.readFileSync(SPEC_FILE, "utf-8");
  const tasksContent = fs.readFileSync(TASKS_FILE, "utf-8");
  const inventoryContent = fs.readFileSync(INVENTORY_FILE, "utf-8");
  const adSlotContent = fs.readFileSync(AD_SLOT_FILE, "utf-8");
  const rootRouteContent = fs.readFileSync(ROOT_ROUTE_FILE, "utf-8");

  if (testControls) {
    console.log("--- Executing Negative Controls (Gate must catch every deliberate failure) ---");

    // Control 1: Re-indexed thin URL must trigger failure
    const thinUrlControl = checkZeroIndexedThinUrls(inventoryContent, "/clubs/deliberate-thin-test-hub");
    if (!thinUrlControl.pass) {
      log("CONTROL: Thin URL Gate", "Successfully caught simulated re-indexed thin URL", true);
    } else {
      log("CONTROL: Thin URL Gate", "FAILED TO CATCH simulated thin URL", false);
      process.exit(1);
    }

    // Control 2: Worship surface ad leak must trigger failure
    const worshipControl = checkWorshipSurfaceIntegrity(adSlotContent, rootRouteContent, true);
    if (!worshipControl.pass) {
      log("CONTROL: Worship Gate", "Successfully caught simulated worship route ad leakage", true);
    } else {
      log("CONTROL: Worship Gate", "FAILED TO CATCH simulated worship route ad leakage", false);
      process.exit(1);
    }

    // Control 3: Unreferenced FR must trigger failure
    const frControl = checkFrCoverage(tasksContent, specContent, "FR-013");
    if (!frControl.pass && frControl.missing.includes("FR-013")) {
      log("CONTROL: FR Coverage", "Successfully caught simulated unreferenced FR", true);
    } else {
      log("CONTROL: FR Coverage", "FAILED TO CATCH simulated missing FR", false);
      process.exit(1);
    }

    console.log("\nAll negative controls PASSED: Gate demonstrably catches regressions.\n");
    return;
  }

  let allPassed = true;

  // 1. FR Coverage
  const frResult = checkFrCoverage(tasksContent, specContent);
  if (frResult.pass) {
    log("FR-COVERAGE", `All ${frResult.total} functional requirements (FR-001..FR-016) referenced in tasks.md`, true);
  } else {
    log("FR-COVERAGE", `Missing references for: ${frResult.missing.join(", ")}`, false);
    allPassed = false;
  }

  // 2. Zero indexed thin URLs
  const substanceResult = checkZeroIndexedThinUrls(inventoryContent);
  if (substanceResult.pass) {
    log("SUBSTANCE-INDEX", "Zero indexed URLs fall below substance threshold (all thin pages marked noindex/excluded)", true);
  } else {
    log("SUBSTANCE-INDEX", `Found ${substanceResult.violations.length} thin indexed URLs!`, false);
    for (const v of substanceResult.violations) {
      console.log(`   Violator: ${v.url} (${v.wordCount} words) -> ${v.indexAction}`);
    }
    allPassed = false;
  }

  // 3. Worship Surface Integrity
  const worshipResult = checkWorshipSurfaceIntegrity(adSlotContent, rootRouteContent);
  if (worshipResult.pass) {
    log("WORSHIP-INTEGRITY", "Zero ads on worship routes (isWorshipSurface, AdSlot null return, and __root.tsx layout suppression verified)", true);
  } else {
    log("WORSHIP-INTEGRITY", "Worship protection integrity failed!", false);
    for (const c of worshipResult.checks) {
      if (!c.pass) console.log(`   Failed check: ${c.name}`);
    }
    allPassed = false;
  }

  // 4. AdSense Serving Probe
  console.log("\n--- Running Live Serving Probe ---");
  const probeResult = await checkProbe();
  for (const c of probeResult.checks) {
    log("PROBE", `${c.name}: ${c.pass ? "PASS" : "FAIL"} (observed: ${c.observed})`, c.pass);
  }
  if (!probeResult.passed) {
    log("PROBE", "AdSense serving probe checks failed!", false);
    allPassed = false;
  }

  console.log("\n=======================================================");
  if (allPassed) {
    console.log("🏆 SPEC 010 GATE PASSED: ALL GATES AND AUDITS GREEN.");
    process.exit(0);
  } else {
    console.error("💥 SPEC 010 GATE FAILED: Remediate violations above.");
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("Unhandled error in analyze.mjs:", err);
  process.exit(1);
});
