#!/usr/bin/env node
/**
 * scripts/adsense-probe.mjs
 *
 * Repeatable serving probe for Google AdSense integration (FR-003, T003).
 * Verifies:
 *  1. ads.txt reachable (HTTP 200) and contains matching publisher ID
 *  2. Loader script in served HTML
 *  3. google-adsense-account meta tag present
 *  4. Slot ID matches /^\d{9,11}$/ and not a REPLACE_ sentinel
 *
 * Each check reports pass/fail WITH the observed value.
 * Includes built-in negative controls (--test-controls).
 */

const DEFAULT_TARGET_URL = process.env.TARGET_URL || "https://ilwirsports.app";
const DEFAULT_PUB_ID = "pub-8601180242474373";
const DEFAULT_SLOT_ID = "1739862152";

function parseArgs() {
  const args = process.argv.slice(2);
  const options = {
    targetUrl: DEFAULT_TARGET_URL,
    pubId: DEFAULT_PUB_ID,
    slotId: DEFAULT_SLOT_ID,
    testControls: false,
    json: false,
  };

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--target-url" && args[i + 1]) {
      options.targetUrl = args[++i];
    } else if (arg === "--pub-id" && args[i + 1]) {
      options.pubId = args[++i];
    } else if (arg === "--slot-id" && args[i + 1]) {
      options.slotId = args[++i];
    } else if (arg === "--test-controls") {
      options.testControls = true;
    } else if (arg === "--json") {
      options.json = true;
    }
  }

  return options;
}

export async function runProbe(options) {
  const { targetUrl, pubId, slotId } = options;
  const cleanPubId = pubId.replace(/^ca-/, "");
  const expectedClient = `ca-${cleanPubId}`;
  const results = {
    targetUrl,
    pubId: cleanPubId,
    slotId,
    timestamp: new Date().toISOString(),
    checks: [],
    passed: true,
  };

  // Check 1: ads.txt
  const adsTxtUrl = `${targetUrl.replace(/\/$/, "")}/ads.txt`;
  try {
    const res = await fetch(adsTxtUrl, { cache: "no-store" });
    const text = await res.text();
    const hasPub = text.includes(cleanPubId);
    const pass = res.ok && hasPub;
    results.checks.push({
      id: "ads_txt",
      name: "ads.txt reachable and matches publisher ID",
      pass,
      observed: `HTTP ${res.status} (${res.headers.get("content-type") || "unknown"}); contains '${cleanPubId}': ${hasPub}`,
      detail: text.trim().slice(0, 160),
    });
    if (!pass) results.passed = false;
  } catch (err) {
    results.checks.push({
      id: "ads_txt",
      name: "ads.txt reachable and matches publisher ID",
      pass: false,
      observed: `Fetch failed: ${err.message}`,
    });
    results.passed = false;
  }

  // Check 2 & 3: HTML loader script and meta tag
  const htmlUrl = `${targetUrl.replace(/\/$/, "")}/play`;
  try {
    const res = await fetch(htmlUrl, { cache: "no-store" });
    const html = await res.text();

    // Check 2: Loader script in served HTML
    const scriptRegex = new RegExp(
      `pagead2\\.googlesyndication\\.com/pagead/js/adsbygoogle\\.js\\?client=${expectedClient}`,
      "i",
    );
    const scriptMatch = scriptRegex.test(html);
    results.checks.push({
      id: "loader_script",
      name: "AdSense loader script present in served HTML",
      pass: scriptMatch,
      observed: scriptMatch
        ? `Found loader script pointing to client=${expectedClient}`
        : `Loader script with client=${expectedClient} NOT found in HTML (HTTP ${res.status}, ${html.length} bytes)`,
    });
    if (!scriptMatch) results.passed = false;

    // Check 3: google-adsense-account meta tag
    const metaRegex = /<meta[^>]+name=["']google-adsense-account["'][^>]*content=["']([^"']+)["']/i;
    const metaMatch = html.match(metaRegex);
    const observedMeta = metaMatch ? metaMatch[1] : null;
    const metaPass = observedMeta === expectedClient;
    results.checks.push({
      id: "account_meta",
      name: "google-adsense-account meta tag present and matches publisher ID",
      pass: metaPass,
      observed: observedMeta
        ? `Found meta tag with content='${observedMeta}'`
        : `Meta tag name='google-adsense-account' NOT found in HTML`,
    });
    if (!metaPass) results.passed = false;
  } catch (err) {
    results.checks.push({
      id: "loader_script",
      name: "AdSense loader script present in served HTML",
      pass: false,
      observed: `Fetch failed: ${err.message}`,
    });
    results.checks.push({
      id: "account_meta",
      name: "google-adsense-account meta tag present and matches publisher ID",
      pass: false,
      observed: `Fetch failed: ${err.message}`,
    });
    results.passed = false;
  }

  // Check 4: Slot ID validation
  const slotStr = String(slotId || "").trim();
  const slotFormatOk = /^\d{9,11}$/.test(slotStr);
  const isSentinel = slotStr.startsWith("REPLACE_") || /^(your|slot|xxx)/i.test(slotStr);
  const slotPass = slotFormatOk && !isSentinel;
  results.checks.push({
    id: "slot_id",
    name: "Slot ID valid (9-11 digits and not placeholder)",
    pass: slotPass,
    observed: `Slot ID: '${slotStr}' (length: ${slotStr.length}, formatOk: ${slotFormatOk}, isSentinel: ${isSentinel})`,
  });
  if (!slotPass) results.passed = false;

  return results;
}

export async function runControls(baseOptions) {
  const controlReport = {
    name: "T003 Negative Controls",
    passed: true,
    controls: [],
  };

  // Control 1: Point to nonsense path
  const nonsenseUrl = `${baseOptions.targetUrl.replace(/\/$/, "")}/nonsense-path-${Date.now()}`;
  try {
    const res = await fetch(nonsenseUrl, { cache: "no-store" });
    const control1Pass = !res.ok || res.status === 404;
    controlReport.controls.push({
      name: "Nonsense path returns error/404 (fails reachability)",
      pass: control1Pass,
      observed: `HTTP ${res.status} on ${nonsenseUrl}`,
    });
    if (!control1Pass) controlReport.passed = false;
  } catch (err) {
    controlReport.controls.push({
      name: "Nonsense path returns error/404 (fails reachability)",
      pass: true,
      observed: `Fetch failed as expected: ${err.message}`,
    });
  }

  // Control 2: Deliberately wrong publisher ID
  const wrongPubResult = await runProbe({
    ...baseOptions,
    pubId: "pub-0000000000000000",
  });
  const control2Pass = !wrongPubResult.passed;
  controlReport.controls.push({
    name: "Wrong publisher ID causes probe to fail",
    pass: control2Pass,
    observed: `Probe passed: ${wrongPubResult.passed} (expected false)`,
  });
  if (!control2Pass) controlReport.passed = false;

  return controlReport;
}

async function main() {
  const options = parseArgs();

  if (options.testControls) {
    const controls = await runControls(options);
    if (options.json) {
      console.log(JSON.stringify(controls, null, 2));
    } else {
      console.log("\n--- T003 Negative Controls ---");
      for (const c of controls.controls) {
        console.log(`[${c.pass ? "PASS" : "FAIL"}] ${c.name}`);
        console.log(`       Observed: ${c.observed}`);
      }
      console.log(`Overall Controls Status: ${controls.passed ? "PASSED" : "FAILED"}\n`);
    }
    if (!controls.passed) process.exit(1);
    return;
  }

  const result = await runProbe(options);

  if (options.json) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    console.log(`\n================ AdSense Serving Probe ================`);
    console.log(`Target: ${result.targetUrl}`);
    console.log(`Pub ID: ca-${result.pubId} | Slot ID: ${result.slotId}`);
    console.log(`Time:   ${result.timestamp}\n`);
    for (const check of result.checks) {
      console.log(`[${check.pass ? "PASS" : "FAIL"}] ${check.name}`);
      console.log(`       Observed: ${check.observed}`);
    }
    console.log(`======================================================`);
    console.log(`Overall Result: ${result.passed ? "ALL CHECKS PASSED (GREEN)" : "FAILED"}\n`);
  }

  if (!result.passed) {
    process.exit(1);
  }
}

// Execute when run directly
if (process.argv[1] && process.argv[1].endsWith("adsense-probe.mjs")) {
  main().catch((err) => {
    console.error("Probe fatal error:", err);
    process.exit(1);
  });
}
