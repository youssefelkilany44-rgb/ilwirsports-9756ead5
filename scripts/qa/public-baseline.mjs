/** Read-only guest baseline of an explicitly supplied deployed origin.
 * No authentication fixtures, local server/build, forms, cart or account mutations.
 * Reports observations per URL/viewport; timings are LAB samples, never field CWV.
 */
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { createHash } from "node:crypto";
import { chromium } from "playwright";

const input = new URL(process.argv[2]);
assert.ok(input.protocol === "https:" && !input.username && !input.password &&
  !input.search && !input.hash && input.pathname === "/", "Use an explicit bare HTTPS origin");
const base = input.origin;
const output = resolve(process.env.QA_OUT ?? ".qa/r10-public-baseline");
const widths = (process.env.QA_WIDTHS ?? "320,375,768,1280").split(",").map(Number);
assert.ok(widths.length && widths.every((x) => Number.isInteger(x) && x >= 320 && x <= 2560));
const routes = (process.env.QA_ROUTES ?? "/,/sessions,/clubs,/store,/blog,/library,/orders,/login").split(",");
assert.ok(routes.length && routes.every((p) => /^\/(?:sessions|clubs|store|blog|library|orders|login|product\/[a-z0-9]+(?:-[a-z0-9]+)*)?$/.test(p)), "Use supported read-only public routes");
const extraSettleMs = Number(process.env.QA_SETTLE_MS ?? 0);
assert.ok(Number.isInteger(extraSettleMs) && extraSettleMs >= 0 && extraSettleMs <= 20000);
mkdirSync(output, { recursive: true });
const report = {
  origin: base, startedAt: new Date().toISOString(), kind: "PUBLIC_DEPLOYMENT_BASELINE",
  versions: [], probes: [], journeys: [], lab: [], completed: false,
  environment: { headless: true, serviceWorkers: "block", reducedMotion: "reduce", widths, routes, extraSettleMs },
  limits: [
    "Observed deployed production only; no claim that the pending Agent03 branch is deployed.",
    "Fresh guest context; no owner-approved authenticated fixture was supplied or inferred.",
    "No cart, order, reaction, comment, notification, signup or administrative submission.",
    "Keyboard samples and DOM checks are not a full WCAG or screen-reader audit.",
    "Single cold/warm headless lab samples are not field Core Web Vitals or mobile hardware results.",
    "No heap snapshots or memory-leak claims. Timing trace omits event arguments and URLs.",
    "Service workers are blocked and reduced motion is enabled; this does not establish PWA acceptance.",
    "Unknown build identities cannot establish stable deployment during a run, even when payload fingerprints match.",
  ],
};
const cleanUrl = (raw) => {
  try {
    const u = new URL(raw, base);
    if (!["http:", "https:"].includes(u.protocol)) return u.protocol;
    const path = /\/storage\/v1\/object\/(?:sign|authenticated)\//.test(u.pathname)
      ? "/storage/private-resource" : u.pathname;
    return u.origin + path;
  } catch { return "unavailable"; }
};
const category = (text) => /#418|hydrat/i.test(text) ? "hydration" :
  /dynamically imported module/i.test(text) ? "dynamic_import" :
  /Minified React error #\d+/i.exec(text)?.[0] ??
  (/Failed to load resource/i.test(text) ? "resource_load" : "unclassified_text_omitted");
const errorInfo = (error) => ({
  name: error.name, code: error.code ?? null, category: category(error.message),
  summary: String(error.message).split(/\r?\n/, 1)[0]
    .replace(/https?:\/\/[^\s"'<>]+/g, cleanUrl)
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, "[redacted]")
    .slice(0, 300),
  processExit: /<process did exit:[^>]+>/.exec(String(error.message))?.[0] ?? null,
});
const save = () => writeFileSync(join(output, "report.json"), JSON.stringify(report, null, 2));
async function version(stage) {
  const row = { stage, at: new Date().toISOString(), url: base + "/version.json" };
  try {
    const r = await fetch(row.url, { cache: "no-store", signal: AbortSignal.timeout(20000) });
    row.status = r.status;
    row.date = r.headers.get("date");
    const deploymentHeader = r.headers.get("x-deployment-id");
    row.headers = {
      etag: r.headers.get("etag"), lastModified: r.headers.get("last-modified"),
      deploymentHeaderPresent: deploymentHeader !== null,
      deploymentHeaderSha256: deploymentHeader ? createHash("sha256").update(deploymentHeader).digest("hex") : null,
    };
    const body = await r.text();
    row.bodySha256 = createHash("sha256").update(body).digest("hex");
    const data = JSON.parse(body);
    row.build = typeof data.build === "string" ? data.build.slice(0, 100) : null;
    row.fullSha = /^[a-f0-9]{40}$/.test(row.build ?? "");
    row.identityStatus = row.fullSha ? "DECLARED_SHA" : "UNKNOWN_SHA";
  } catch (e) { row.error = e.name; }
  report.versions.push(row);
  save();
  console.log(JSON.stringify({ event: "version", ...row }));
  return row;
}
await version("before");
const preflightOnly = process.argv.includes("--preflight");

function observe(page, probe) {
  const empty = () => ({ console: [], page: [], failedRequests: [], http: [] });
  let errors = probe.errors = empty();
  const handlers = {
    console: (m) => {
      if (m.type() === "error" && errors.console.length < 100)
        errors.console.push({ category: category(m.text()), source: cleanUrl(m.location().url), line: m.location().lineNumber });
    },
    pageerror: (e) => {
      if (errors.page.length < 30) errors.page.push({ name: e.name, category: category(e.message) });
    },
    requestfailed: (r) => {
      if (errors.failedRequests.length < 100) errors.failedRequests.push({
        url: cleanUrl(r.url()), method: r.method(), resource: r.resourceType(), failure: r.failure()?.errorText,
      });
    },
    response: (r) => {
      if (r.status() >= 400 && errors.http.length < 100)
        errors.http.push({ url: cleanUrl(r.url()), status: r.status(), resource: r.request().resourceType() });
    },
  };
  for (const [name, handler] of Object.entries(handlers)) page.on(name, handler);
  return {
    switchTo(next) { errors = next.errors = empty(); },
    stop() { for (const [name, handler] of Object.entries(handlers)) page.off(name, handler); },
  };
}
async function settle(page) {
  await page.waitForLoadState("networkidle", { timeout: 7000 }).catch(() => {});
  await page.waitForTimeout(1200);
  if (extraSettleMs) await page.waitForTimeout(extraSettleMs);
}
async function domSnapshot(page) {
  return page.evaluate(() => {
    const visible = (el) => {
      const r = el.getBoundingClientRect(), s = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && s.display !== "none" && s.visibility !== "hidden";
    };
    const publicSrc = (raw) => {
      try { const u = new URL(raw, location.href); return u.origin + u.pathname; }
      catch { return ""; }
    };
    const main = document.querySelector("main") ?? document.body;
    const text = main.innerText.replace(/\s+/g, " ").trim();
    const images = [...document.images].filter(visible).map((i) => ({
      src: /\/storage\/v1\/object\/(?:sign|authenticated)\//.test(i.currentSrc)
        ? "private-resource-omitted" : publicSrc(i.currentSrc || i.src),
      alt: i.getAttribute("alt"), loaded: i.complete && i.naturalWidth > 0,
      width: i.naturalWidth, height: i.naturalHeight, loading: i.loading,
      top: Math.round(i.getBoundingClientRect().top),
      bottom: Math.round(i.getBoundingClientRect().bottom),
      left: Math.round(i.getBoundingClientRect().left),
      right: Math.round(i.getBoundingClientRect().right),
    }));
    return {
      title: document.title, path: location.pathname, readyState: document.readyState,
      clientWidth: document.documentElement.clientWidth,
      scrollWidth: document.documentElement.scrollWidth,
      overflowPx: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth),
      documentHeight: document.documentElement.scrollHeight, mainCount: document.querySelectorAll("main").length,
      nestedMainCount: document.querySelectorAll("main main").length,
      headings: [...document.querySelectorAll("h1,h2")].filter(visible).map((x) => ({ tag: x.tagName, text: x.textContent.trim().slice(0, 120) })).slice(0, 24),
      brokenCopy: /Something went wrong|Piece unavailable|Couldn't load|STEP NAN|\bNaN\b/.exec(text)?.[0] ?? null,
      signInPrompt: /sign in|log in|login/i.test(text),
      privateEmptyCopy: /don't have any orders yet|no purchases yet|your library is empty/i.test(text),
      downloadButtons: [...document.querySelectorAll("button,a")].filter(visible).filter((x) => /download/i.test(x.textContent ?? "")).length,
      productLinks: [...new Set([...document.querySelectorAll('a[href^="/product/"]')].filter(visible).map((a) => a.getAttribute("href")))].filter((p) => !/^\/product\/qa(?:-|$)/.test(p)).slice(0, 12),
      articleLinks: [...new Set([...document.querySelectorAll('a[href^="/blog/"]')].filter(visible).map((a) => a.getAttribute("href")))].slice(0, 12),
      reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches,
      runningAnimations: document.getAnimations().filter((a) => a.playState === "running").length,
      videos: [...document.querySelectorAll("video")].map((v) => ({ autoplay: v.autoplay, muted: v.muted, paused: v.paused, controls: v.controls, ready: v.readyState })),
      images,
      firstViewportUnreadyImages: images.filter((i) => !i.loaded && i.bottom > 0 && i.top < innerHeight && i.right > 0 && i.left < innerWidth),
      missingAltCount: images.filter((i) => i.alt === null).length,
    };
  });
}
async function focusSnapshot(page) {
  return page.evaluate(() => {
    const el = document.activeElement, r = el?.getBoundingClientRect(), s = el ? getComputedStyle(el) : null;
    return {
      tag: el?.tagName, id: el?.id, role: el?.getAttribute("role"),
      label: (el?.getAttribute("aria-label") || el?.textContent || "").trim().slice(0, 100),
      href: el?.getAttribute("href")?.split(/[?#]/)[0] ?? null,
      insideMain: !!el?.closest("main"), visible: !!r && r.width > 0 && r.height > 0,
      inViewport: !!r && r.top >= 0 && r.bottom <= innerHeight,
      focusVisible: !!el?.matches(":focus-visible"),
      outline: s ? { style: s.outlineStyle, width: s.outlineWidth, color: s.outlineColor, shadow: s.boxShadow } : null,
    };
  });
}
async function keyboardSample(page, probe, name) {
  probe.keyboard = [];
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press("Tab");
    const stop = await focusSnapshot(page);
    probe.keyboard.push({ tab: i + 1, ...stop });
    if (i === 0 && (probe.width === 320 || probe.width === 375)) {
      probe.focusScreenshot = name + "-first-focus.png";
      await page.screenshot({ path: join(output, probe.focusScreenshot) });
    }
    const isSkip = await page.evaluate(() => document.activeElement?.tagName === "A" &&
      document.activeElement?.getAttribute("href") === "#main-content" &&
      /skip/i.test(document.activeElement?.textContent ?? ""));
    if (isSkip) {
      await page.keyboard.press("Enter");
      probe.skipActivated = await focusSnapshot(page);
    }
  }
}
async function capture(context, path, width, source = "direct_navigation") {
  const name = String(width) + "-" + (path === "/" ? "home" : path.slice(1).replaceAll("/", "-"));
  const probe = { path, url: base + path, width, height: width < 768 ? 812 : 900, source, at: new Date().toISOString() };
  report.probes.push(probe);
  const page = await context.newPage();
  const observer = observe(page, probe);
  let activeProbe = probe;
  try {
    const start = Date.now();
    const r = await page.goto(probe.url, { waitUntil: "domcontentloaded", timeout: 45000 });
    probe.status = r?.status();
    if (path.startsWith("/product/")) {
      const readyAt = Date.now();
      probe.pdpReady = await page.locator('[data-testid="pdp-success"]').waitFor({ state: "visible", timeout: 15000 }).then(() => true, () => false);
      probe.pdpReadinessWaitMs = Date.now() - readyAt;
    }
    await settle(page);
    probe.elapsedMs = Date.now() - start;
    probe.finalUrl = cleanUrl(page.url());
    probe.dom = await domSnapshot(page);
    probe.screenshot = name + ".png";
    probe.fullPageScreenshot = probe.dom.documentHeight <= 12000;
    await page.screenshot({ path: join(output, probe.screenshot), fullPage: probe.fullPageScreenshot });
    await keyboardSample(page, probe, name);
    if (path === "/store" && probe.dom.productLinks.length) {
      const chosen = probe.dom.productLinks[0];
      const journey = { width, from: "/store", to: chosen, at: new Date().toISOString() };
      report.journeys.push(journey);
      activeProbe = journey;
      observer.switchTo(journey);
      await page.locator('a[href="' + chosen + '"]:visible').first().click({ timeout: 10000 });
      await page.waitForURL(base + chosen, { timeout: 20000 });
      const readyAt = Date.now();
      journey.pdpReady = await page.locator('[data-testid="pdp-success"]').waitFor({ state: "visible", timeout: 15000 }).then(() => true, () => false);
      journey.pdpReadinessWaitMs = Date.now() - readyAt;
      await settle(page);
      journey.finalUrl = cleanUrl(page.url());
      journey.dom = await domSnapshot(page);
      journey.pdpSuccess = await page.locator('[data-testid="pdp-success"]').count() > 0;
      journey.ctaVisible = await page.locator('[data-testid="pdp-primary-cta"]').evaluateAll((nodes) =>
        nodes.some((node) => {
          const r = node.getBoundingClientRect(), s = getComputedStyle(node);
          return r.width > 0 && r.height > 0 && s.display !== "none" && s.visibility !== "hidden";
        }),
      );
      journey.screenshot = String(width) + "-store-to-pdp.png";
      await page.screenshot({ path: join(output, journey.screenshot), fullPage: journey.dom.documentHeight <= 12000 });
    }
  } catch (e) {
    activeProbe.error = errorInfo(e);
    activeProbe.failureScreenshot = name + "-failure.png";
    await page.screenshot({ path: join(output, activeProbe.failureScreenshot) }).catch(() => {});
  } finally {
    observer.stop();
    await page.close();
    save();
    console.log(JSON.stringify({ event: "probe", path, width, status: probe.status, overflow: probe.dom?.overflowPx,
      pageErrors: probe.errors.page.length, httpErrors: probe.errors.http.length, error: probe.error ?? null }));
  }
}
async function lab(browser) {
  const context = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, reducedMotion: "reduce", serviceWorkers: "block" });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  try {
    await cdp.send("Network.enable");
    await cdp.send("Network.clearBrowserCache");
    await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: 200000, uploadThroughput: 93750, connectionType: "cellular4g" });
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await page.addInitScript(() => {
      const data = window.__publicLab = { lcpMs: null, shifts: [], longTasks: [] };
      for (const [type, cb] of [
        ["largest-contentful-paint", (entries) => { data.lcpMs = entries.at(-1)?.startTime ?? data.lcpMs; }],
        ["layout-shift", (entries) => { data.shifts.push(...entries.filter((e) => !e.hadRecentInput).map((e) => ({ time: e.startTime, value: e.value }))); }],
        ["longtask", (entries) => { data.longTasks.push(...entries.map((e) => ({ start: e.startTime, duration: e.duration }))); }],
      ]) { try { new PerformanceObserver((list) => cb(list.getEntries())).observe({ type, buffered: true }); } catch {} }
    });
    for (const cache of ["cold", "warm"]) {
      const row = { url: base + "/store", width: 375, cache, at: new Date().toISOString(),
        label: "LAB_SINGLE_SAMPLE", cpuSlowdown: 4, latencyMs: 150, downBitsPerSecond: 1600000, upBitsPerSecond: 750000 };
      report.lab.push(row);
      const events = [];
      const listener = ({ value }) => {
        for (const e of value) if (events.length < 60000) events.push({
          cat: e.cat, name: e.name, ph: e.ph, ts: e.ts, dur: e.dur, pid: e.pid, tid: e.tid,
          args: ["thread_name", "process_name"].includes(e.name) ? { name: String(e.args?.name ?? "").slice(0, 100) } : {},
        });
      };
      cdp.on("Tracing.dataCollected", listener);
      await cdp.send("Tracing.start", { categories: "devtools.timeline,blink.user_timing,loading", transferMode: "ReportEvents" });
      try {
        const r = await page.goto(row.url, { waitUntil: "domcontentloaded", timeout: 60000 });
        row.status = r?.status();
        await page.locator('a[href^="/product/"]').first().waitFor({ state: "visible", timeout: 25000 }).catch(() => {});
        await page.waitForTimeout(4000);
        row.metrics = await page.evaluate(() => {
          const d = window.__publicLab, n = performance.getEntriesByType("navigation")[0];
          let current = 0, best = 0, start = 0, last = 0;
          for (const s of d.shifts) {
            if (!current || s.time - last > 1000 || s.time - start > 5000) { current = 0; start = s.time; }
            current += s.value; last = s.time; best = Math.max(best, current);
          }
          return { observedAtMs: performance.now(), ttfbMs: n?.responseStart,
            domContentLoadedMs: n?.domContentLoadedEventEnd, loadMs: n?.loadEventEnd,
            fcpMs: performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? null,
            lcpObservedMs: d.lcpMs, clsMaxWindowObserved: best, longTasks: d.longTasks,
            resourceCount: performance.getEntriesByType("resource").length };
        });
        row.dom = await domSnapshot(page);
        row.screenshot = "375-lab-" + cache + ".png";
        await page.screenshot({ path: join(output, row.screenshot) });
      } catch (e) { row.error = { name: e.name, category: category(e.message) }; }
      finally {
        const done = new Promise((resolveDone) => cdp.once("Tracing.tracingComplete", resolveDone));
        await cdp.send("Tracing.end");
        await Promise.race([done, new Promise((resolveDone) => setTimeout(resolveDone, 10000))]);
        cdp.off("Tracing.dataCollected", listener);
        row.trace = "375-lab-" + cache + "-timing-trace.json";
        row.traceEventCount = events.length;
        row.traceTruncated = events.length >= 60000;
        writeFileSync(join(output, row.trace), JSON.stringify({ traceEvents: events, displayTimeUnit: "ms" }));
        save();
        console.log(JSON.stringify({ event: "lab", cache, status: row.status, metrics: row.metrics, error: row.error ?? null }));
      }
    }
  } catch (e) { report.labBlocker = { name: e.name, category: category(e.message) }; }
  finally { await cdp.detach().catch(() => {}); await context.close(); }
}
if (!preflightOnly) {
let browser;
try {
  browser = await chromium.launch({ headless: true, executablePath: process.env.QA_CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe" });
  report.browser = browser.version();
  for (const width of widths) {
    const v = await version("width-" + width);
    const context = await browser.newContext({ viewport: { width, height: width < 768 ? 812 : 900 },
      isMobile: width < 768, reducedMotion: "reduce", serviceWorkers: "block" });
    try {
      const first = report.probes.length;
      for (const path of routes)
        await capture(context, path, width);
      for (const p of report.probes.slice(first)) p.declaredBuildBeforeWidth = v.build;
    } finally { await context.close(); }
  }
  if (process.env.QA_LAB !== "0") await lab(browser);
  report.completed = true;
} catch (e) { report.fatal = errorInfo(e); console.log(JSON.stringify({ event: "fatal", ...report.fatal })); process.exitCode = 1; }
finally {
  await browser?.close();
  await version("after");
  report.finishedAt = new Date().toISOString();
  const allKnown = report.versions.length > 0 && report.versions.every((v) => v.fullSha);
  report.versionChanged = allKnown ? new Set(report.versions.map((v) => v.build)).size > 1 : null;
  report.versionStability = allKnown ? "DECLARED_SHA_OBSERVATIONS_ONLY" : "UNVERIFIABLE_UNKNOWN_SHA";
  report.versionPayloadChanged = new Set(report.versions.map((v) => v.bodySha256).filter(Boolean)).size > 1;
  save();
  console.log(JSON.stringify({ event: "complete", completed: report.completed, probes: report.probes.length,
    journeys: report.journeys.length, lab: report.lab.length, versionChanged: report.versionChanged, report: join(output, "report.json") }));
}
}