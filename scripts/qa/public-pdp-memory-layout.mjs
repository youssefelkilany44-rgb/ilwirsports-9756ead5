/**
 * Opt-in guest-only CDP memory capture and ephemeral PDP layout comparison.
 * No authentication state, form submission, production mutation, or leak verdict.
 * Run only after the shared validation/browser slot is explicitly released.
 */
import assert from "node:assert/strict";
import {
  existsSync, mkdirSync, openSync, closeSync, writeSync, writeFileSync,
  renameSync, readFileSync,
} from "node:fs";
import { resolve, relative, join, sep, isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { chromium } from "playwright";

const mode = process.argv[2];
const origin = process.argv[3];
assert.ok(["memory", "layout"].includes(mode), "Choose memory or layout");
assert.equal(origin, "https://ilwirsports.app", "Use the explicitly authorized public origin");
const PRODUCT = "/product/ilwir-obsidian-energy";
const FIX_SHA = "1a554bf4e597862452a615db28b5d6face574873";
const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const MAX_RUNTIME_MS = mode === "memory" ? 360_000 : 240_000;
const MAX_SNAPSHOT_BYTES = 96 * 1024 * 1024;
const plan = {
  mode, origin, product: PRODUCT, sourceFix: FIX_SHA,
  memory: "Warm one Store/PDP/gallery cycle; baseline; ten cycles with last viewer open; target; close/unmount to Store; final.",
  layout: "320/375/768/1280 before, exact temporary grid/min-width patch, after, restore.",
  snapshotCapBytes: MAX_SNAPSHOT_BYTES, runtimeCapMs: MAX_RUNTIME_MS,
};
if (!process.argv.includes("--run")) {
  console.log(JSON.stringify({ event: "PLAN_ONLY_NO_BROWSER_OR_NETWORK", ...plan }));
} else {
  await run();
}

function safeError(error) {
  return { name: ["Error", "TypeError", "TimeoutError", "AssertionError"].includes(error?.name) ? error.name : "Error" };
}
function timeout(promise, ms, label) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(Object.assign(new Error(label), { name: "TimeoutError" })), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}
async function readVersion(stage) {
  const result = { stage, at: new Date().toISOString(), identityStatus: "UNKNOWN_SHA" };
  try {
    const response = await fetch(origin + "/version.json", {
      cache: "no-store", signal: AbortSignal.timeout(10_000),
    });
    result.status = response.status;
    const bytes = await response.arrayBuffer();
    assert.ok(bytes.byteLength <= 32_768, "Version payload limit");
    result.bodySha256 = createHash("sha256").update(Buffer.from(bytes)).digest("hex");
    const body = JSON.parse(Buffer.from(bytes).toString("utf8"));
    result.declaredSha = typeof body.build === "string" && /^[a-f0-9]{40}$/.test(body.build) ? body.build : null;
    result.identityStatus = result.declaredSha ? "DECLARED_SHA" : "UNKNOWN_SHA";
    const header = response.headers.get("x-deployment-id");
    result.deploymentHeaderSha256 = header ? createHash("sha256").update(header).digest("hex") : null;
    result.etagSha256 = response.headers.get("etag")
      ? createHash("sha256").update(response.headers.get("etag")).digest("hex") : null;
  } catch (error) { result.error = safeError(error); }
  return result;
}
async function run() {
  assert.ok(process.env.QA_OUT, "Set a unique QA_OUT under this worktree's .qa directory");
  const output = resolve(process.env.QA_OUT);
  const insideQa = relative(resolve(".qa"), output);
  assert.ok(insideQa && !isAbsolute(insideQa) && insideQa !== ".." && !insideQa.startsWith(".." + sep), "QA_OUT must be under .qa");
  assert.ok(!existsSync(output), "Refuse to overwrite an earlier observation");
  mkdirSync(output, { recursive: true });
  const report = {
    ...plan, kind: mode === "memory" ? "GUEST_CDP_MEMORY_OBSERVATION" : "EPHEMERAL_PUBLIC_LAYOUT_COMPARISON",
    startedAt: new Date().toISOString(), completed: false, stages: [], versions: [],
    sourceSha256: createHash("sha256").update(readFileSync(fileURLToPath(import.meta.url))).digest("hex"),
    bounds: {
      oneContextAtATime: true, headless: true, serviceWorkers: "block", reducedMotion: "reduce",
      snapshots: mode === "memory" ? 3 : 0, actionRepetitions: mode === "memory" ? 10 : 0,
      screenshotHeightCap: 12_000, rawHeapStringsLogged: false,
    },
    limitations: [
      "Production SHA may be unknown; this does not establish deployment of the candidate.",
      "Fresh guest context only; no PWA, authenticated, field-CWV or screen-reader acceptance.",
      "Memory counts and positive deltas alone do not establish a leak; inspect retaining paths and expected caches.",
      "Layout changes exist only in this page and are restored before closing its context.",
    ],
  };
  const save = () => writeFileSync(join(output, "report.json"), JSON.stringify(report, null, 2));
  let browser, activeContext, activeCdp, deadlineHit = false;
  const watchdog = setTimeout(() => {
    deadlineHit = true;
    void browser?.close().catch(() => {});
  }, MAX_RUNTIME_MS);
  try {
    report.versions.push(await readVersion("before"));
    report.stage = "browser-launch";
    browser = await chromium.launch({ headless: true, executablePath: CHROME, timeout: 20_000 });
    report.browser = browser.version();
    if (mode === "memory") {
      activeContext = await browser.newContext({
        viewport: { width: 375, height: 812 }, isMobile: true,
        reducedMotion: "reduce", serviceWorkers: "block",
      });
      const page = await activeContext.newPage();
      page.setDefaultTimeout(15_000);
      activeCdp = await activeContext.newCDPSession(page);
      report.stage = "cdp-profiler-enable";
      await activeCdp.send("HeapProfiler.enable");
      await activeCdp.send("Performance.enable");
      await captureMemory(page, activeCdp, browser, report, output, save);
    } else {
      for (const width of [320, 375, 768, 1280]) {
        assert.ok(!deadlineHit, "Runtime limit");
        activeContext = await browser.newContext({
          viewport: { width, height: width < 768 ? 812 : 900 }, isMobile: width < 768,
          reducedMotion: "reduce", serviceWorkers: "block",
        });
        const page = await activeContext.newPage();
        page.setDefaultTimeout(15_000);
        await captureLayout(page, width, report, output, save);
        await activeContext.close();
        activeContext = null;
      }
    }
    report.completed = !deadlineHit;
  } catch (error) {
    report.error = safeError(error);
    process.exitCode = 1;
  } finally {
    if (activeCdp) await timeout(activeCdp.detach(), 5_000, "CDP close").catch(() => {});
    if (activeContext) await timeout(activeContext.close(), 10_000, "Context close").catch(() => {});
    if (browser) {
      await timeout(browser.close(), 15_000, "Browser close").catch(() => { report.browserCloseTimedOut = true; });
      report.browserDisconnected = !browser.isConnected();
    }
    clearTimeout(watchdog);
    report.deadlineHit = deadlineHit;
    if (deadlineHit || report.browserCloseTimedOut) report.completed = false;
    report.versions.push(await readVersion("after"));
    report.versionStability = report.versions.every((v) => v.declaredSha)
      ? "DECLARED_SHA_OBSERVATIONS_ONLY" : "UNVERIFIABLE_UNKNOWN_SHA";
    report.declaredShaChanged = report.versionStability === "DECLARED_SHA_OBSERVATIONS_ONLY"
      ? new Set(report.versions.map((v) => v.declaredSha)).size > 1 : null;
    report.finishedAt = new Date().toISOString();
    save();
    console.log(JSON.stringify({
      event: "complete", mode, completed: report.completed, stages: report.stages.length,
      browserDisconnected: report.browserDisconnected, deadlineHit, error: report.error ?? null,
    }));
  }
}
function observeCounts(page) {
  const counts = { pageErrors: 0, consoleErrors: 0, httpErrors: 0, failedRequests: 0 };
  page.on("pageerror", () => counts.pageErrors++);
  page.on("console", (message) => { if (message.type() === "error") counts.consoleErrors++; });
  page.on("response", (response) => { if (response.status() >= 400) counts.httpErrors++; });
  page.on("requestfailed", () => counts.failedRequests++);
  return counts;
}
async function nativeReady(page) {
  await page.locator('[data-testid="pdp-success"]').waitFor({ state: "visible", timeout: 20_000 });
  await page.locator('[data-testid="pdp-gallery"]').waitFor({ state: "visible" });
  await page.waitForTimeout(500);
}
async function captureMemory(page, cdp, browser, report, output, save) {
  report.errors = observeCounts(page);
  const first = await page.goto(origin + "/store", { waitUntil: "domcontentloaded", timeout: 30_000 });
  report.initialHttp = first?.status();
  const timeOrigin = await page.evaluate(() => performance.timeOrigin);
  const assertSameDocument = async () => {
    assert.equal(await page.evaluate(() => performance.timeOrigin), timeOrigin, "A full navigation invalidates same-heap comparison");
  };
  const openProductViewer = async () => {
    assert.equal(new URL(page.url()).pathname, "/store");
    await page.locator('a[href="' + PRODUCT + '"]:visible').first().click();
    await page.waitForURL(origin + PRODUCT, { timeout: 20_000 });
    await nativeReady(page);
    await assertSameDocument();
    const stillThumb = page.locator('[data-testid="pdp-gallery-thumbs"] button').filter({ has: page.locator("picture") }).first();
    if (await stillThumb.count()) await stillThumb.click();
    await page.locator('[data-testid="pdp-gallery-hero-stills"] button[aria-current="true"]').click();
    await page.locator('[data-testid="pdp-viewer"]').waitFor({ state: "visible" });
    await page.keyboard.press("ArrowRight");
    await page.waitForTimeout(150);
    await page.keyboard.press("ArrowLeft");
    await page.waitForTimeout(150);
  };
  const reverseToStore = async () => {
    await page.keyboard.press("Escape");
    await page.locator('[data-testid="pdp-viewer"]').waitFor({ state: "detached" });
    await page.locator('[data-testid="pdp-success"] button[aria-label="Back"]').click();
    await page.waitForURL(origin + "/store", { timeout: 20_000 });
    await page.locator('[data-testid="pdp-success"]').waitFor({ state: "detached" });
    await page.locator('a[href="' + PRODUCT + '"]:visible').first().waitFor();
    await page.waitForTimeout(500);
    await assertSameDocument();
  };
  report.stage = "warmup";
  save();
  await openProductViewer();
  await reverseToStore();
  await takeStage("baseline", page, cdp, browser, report, output, save);
  for (let i = 1; i <= 10; i++) {
    report.stage = "action-" + i;
    await openProductViewer();
    if (i < 10) await reverseToStore();
    report.completedActions = i;
    save();
    console.log(JSON.stringify({ event: "memory_action", iteration: i, of: 10 }));
  }
  await takeStage("target", page, cdp, browser, report, output, save);
  await reverseToStore();
  await takeStage("final", page, cdp, browser, report, output, save);
  const [baseline, target, final] = report.stages;
  report.gcNormalizedDeltas = {};
  for (const [name, row] of [["targetMinusBaseline", target], ["finalMinusBaseline", final]]) {
    report.gcNormalizedDeltas[name] = {
      usedSize: row.heapUsage.usedSize - baseline.heapUsage.usedSize,
      nodes: row.domCounters.nodes - baseline.domCounters.nodes,
      documents: row.domCounters.documents - baseline.domCounters.documents,
      jsEventListeners: row.domCounters.jsEventListeners - baseline.domCounters.jsEventListeners,
    };
  }
  report.analysisStatus = "SNAPSHOTS_CAPTURED_RETAINING_PATH_ANALYSIS_PENDING";
}
async function takeStage(name, page, cdp, browser, report, output, save) {
  report.stage = name;
  const row = { name, at: new Date().toISOString(), gcPasses: 2, snapshotComplete: false };
  report.stages.push(row);
  for (let pass = 0; pass < 2; pass++) {
    await timeout(cdp.send("HeapProfiler.collectGarbage"), 15_000, "GC timeout");
    await page.waitForTimeout(200);
  }
  row.heapUsage = await cdp.send("Runtime.getHeapUsage");
  row.domCounters = await cdp.send("Memory.getDOMCounters");
  row.ui = await page.evaluate(() => ({
    path: location.pathname, timeOrigin: performance.timeOrigin,
    productRoots: document.querySelectorAll('[data-testid="pdp-success"]').length,
    viewers: document.querySelectorAll('[data-testid="pdp-viewer"]').length,
    documentElementCount: document.getElementsByTagName("*").length,
  }));
  const metrics = await cdp.send("Performance.getMetrics");
  row.performance = Object.fromEntries(metrics.metrics.filter((m) =>
    ["JSHeapUsedSize", "JSHeapTotalSize", "Nodes", "Documents", "JSEventListeners"].includes(m.name)
  ).map((m) => [m.name, m.value]));
  save();
  const partial = join(output, name + ".heapsnapshot.partial");
  const handle = openSync(partial, "wx");
  const hash = createHash("sha256");
  let bytes = 0, exceeded = false, writeFailed = false;
  const onChunk = ({ chunk }) => {
    if (exceeded || writeFailed) return;
    const buffer = Buffer.from(chunk);
    if (bytes + buffer.length > MAX_SNAPSHOT_BYTES) {
      exceeded = true;
      void browser.close().catch(() => {});
      return;
    }
    try {
      let written = 0;
      while (written < buffer.length) {
        const amount = writeSync(handle, buffer, written, buffer.length - written);
        if (!amount) throw new Error("Snapshot write unavailable");
        written += amount;
      }
      hash.update(buffer);
      bytes += buffer.length;
    } catch {
      writeFailed = true;
      void browser.close().catch(() => {});
    }
  };
  cdp.on("HeapProfiler.addHeapSnapshotChunk", onChunk);
  try {
    await timeout(cdp.send("HeapProfiler.takeHeapSnapshot", { reportProgress: false }), 60_000, "Snapshot timeout");
    assert.ok(!exceeded && !writeFailed, "Snapshot byte/write limit");
    row.snapshotComplete = true;
  } finally {
    cdp.off("HeapProfiler.addHeapSnapshotChunk", onChunk);
    closeSync(handle);
    row.snapshotBytes = bytes;
    row.snapshotSha256 = hash.digest("hex");
    row.byteLimitExceeded = exceeded;
    row.writeFailed = writeFailed;
    if (row.snapshotComplete) {
      row.snapshot = name + ".heapsnapshot";
      renameSync(partial, join(output, row.snapshot));
    } else row.partialSnapshot = name + ".heapsnapshot.partial";
    save();
    console.log(JSON.stringify({
      event: "memory_stage", stage: name, complete: row.snapshotComplete, bytes,
      usedSize: row.heapUsage.usedSize, domCounters: row.domCounters,
    }));
  }
}
async function layoutBounds(page) {
  return page.evaluate(() => {
    const gallery = document.querySelector('[data-testid="pdp-gallery"]');
    const hero = gallery?.closest("section");
    if (!gallery || !hero || hero.children.length !== 2 || !hero.querySelector("h1") || getComputedStyle(hero).display !== "grid") {
      throw new Error("Expected native hero structure unavailable");
    }
    const rect = (element) => {
      const r = element.getBoundingClientRect();
      return { x: r.x, y: r.y + scrollY, width: r.width, height: r.height, right: r.right };
    };
    const describe = (element) => {
      const style = getComputedStyle(element);
      const r = rect(element);
      let intentionalRail = false, clippingAncestor = null;
      for (let p = element.parentElement; p; p = p.parentElement) {
        if (p.matches('[data-testid="pdp-gallery-thumbs"],.embla')) intentionalRail = true;
        const ps = getComputedStyle(p);
        if (!clippingAncestor && ["hidden", "clip"].includes(ps.overflowX)) {
          clippingAncestor = { tag: p.tagName, testId: p.getAttribute("data-testid"), rect: rect(p) };
        }
      }
      return {
        tag: element.tagName, testId: element.getAttribute("data-testid"),
        rect: r, clientWidth: element.clientWidth, scrollWidth: element.scrollWidth,
        minWidth: style.minWidth, maxWidth: style.maxWidth, display: style.display,
        gridTemplateColumns: style.gridTemplateColumns, overflowX: style.overflowX,
        outsideViewportX: r.x < -0.5 || r.right > innerWidth + 0.5,
        intentionalRail, clippingAncestor,
      };
    };
    const nodes = [hero, ...hero.querySelectorAll("*")].slice(0, 1_200);
    const visible = nodes.filter((element) => {
      const r = element.getBoundingClientRect(), s = getComputedStyle(element);
      return r.width > 0 && r.height > 0 && s.display !== "none" && s.visibility !== "hidden";
    });
    const rows = visible.map((element, index) => ({ index, ...describe(element) }));
    const overflow = rows.filter((row) => row.outsideViewportX);
    const nativeControls = [...hero.querySelectorAll("button,input,select,textarea")].map(describe);
    return {
      viewport: innerWidth, documentWidth: document.documentElement.clientWidth,
      documentScrollWidth: document.documentElement.scrollWidth,
      documentHeight: document.documentElement.scrollHeight,
      scannedElements: nodes.length, elementScanTruncated: hero.querySelectorAll("*").length + 1 > 1_200,
      hero: describe(hero), gallery: describe(gallery), buyBox: describe(hero.children[1]),
      h1: describe(hero.querySelector("h1")), overflowRows: overflow.slice(0, 100),
      overflowCount: overflow.length, nonRailOverflowCount: overflow.filter((row) => !row.intentionalRail).length,
      controlOverflow: nativeControls.filter((row) => row.outsideViewportX && !row.intentionalRail).slice(0, 50),
      thumbnailRail: gallery.querySelector('[data-testid="pdp-gallery-thumbs"]')
        ? describe(gallery.querySelector('[data-testid="pdp-gallery-thumbs"]')) : null,
    };
  });
}
async function temporaryPatch(page, apply) {
  return page.evaluate((applyPatch) => {
    const styleId = "qa-ephemeral-pdp-grid";
    if (!applyPatch) {
      document.getElementById(styleId)?.remove();
      for (const node of document.querySelectorAll("[data-qa-pdp-grid],[data-qa-pdp-column],[data-qa-pdp-gallery]")) {
        node.removeAttribute("data-qa-pdp-grid");
        node.removeAttribute("data-qa-pdp-column");
        node.removeAttribute("data-qa-pdp-gallery");
      }
      return;
    }
    const gallery = document.querySelector('[data-testid="pdp-gallery"]');
    const hero = gallery?.closest("section");
    if (!gallery || !hero || hero.children.length !== 2 || !hero.querySelector("h1") || getComputedStyle(hero).display !== "grid") {
      throw new Error("Expected native hero structure unavailable");
    }
    if (document.getElementById(styleId) || document.querySelector("[data-qa-pdp-grid],[data-qa-pdp-column],[data-qa-pdp-gallery]")) throw new Error("Patch markers already present");
    hero.setAttribute("data-qa-pdp-grid", "");
    for (const child of hero.children) child.setAttribute("data-qa-pdp-column", "");
    gallery.setAttribute("data-qa-pdp-gallery", "");
    const style = document.createElement("style");
    style.id = styleId;
    style.textContent = [
      "[data-qa-pdp-grid]{min-width:0;grid-template-columns:minmax(0,1fr)}",
      "[data-qa-pdp-column]{min-width:0}",
      "[data-qa-pdp-gallery]{min-width:0;max-width:100%}",
      "@media(min-width:1024px){[data-qa-pdp-grid]{grid-template-columns:minmax(0,1.1fr) minmax(0,1fr)}}",
    ].join("\n");
    document.head.append(style);
  }, apply);
}
async function captureLayout(page, width, report, output, save) {
  const row = { width, url: origin + PRODUCT, sourceFix: FIX_SHA, ephemeral: true, errors: observeCounts(page) };
  report.stages.push(row);
  try {
    const response = await page.goto(row.url, { waitUntil: "domcontentloaded", timeout: 30_000 });
    row.status = response?.status();
    await nativeReady(page);
    await page.waitForTimeout(800);
    row.before = await layoutBounds(page);
    row.beforeScreenshot = width + "-before.png";
    await page.screenshot({ path: join(output, row.beforeScreenshot), fullPage: row.before.documentHeight <= 12_000 });
    await temporaryPatch(page, true);
    row.patchApplied = true;
    await page.waitForTimeout(300);
    row.after = await layoutBounds(page);
    row.afterScreenshot = width + "-after-ephemeral.png";
    await page.screenshot({ path: join(output, row.afterScreenshot), fullPage: row.after.documentHeight <= 12_000 });
    row.delta = {
      heroWidth: row.after.hero.rect.width - row.before.hero.rect.width,
      galleryWidth: row.after.gallery.rect.width - row.before.gallery.rect.width,
      buyBoxWidth: row.after.buyBox.rect.width - row.before.buyBox.rect.width,
      nonRailOverflow: row.after.nonRailOverflowCount - row.before.nonRailOverflowCount,
    };
  } catch (error) { row.error = safeError(error); }
  finally {
    if (row.patchApplied) await temporaryPatch(page, false).catch(() => {});
    row.patchRemoved = await page.locator("#qa-ephemeral-pdp-grid").count() === 0;
    row.restored = await layoutBounds(page).catch(() => null);
    save();
    console.log(JSON.stringify({
      event: "layout", width, beforeNonRailOverflow: row.before?.nonRailOverflowCount,
      afterNonRailOverflow: row.after?.nonRailOverflowCount, patchRemoved: row.patchRemoved,
      error: row.error ?? null,
    }));
  }
}
