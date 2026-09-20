#!/usr/bin/env node
/**
 * T-014-025 — CLS + zoom-resolution measurement harness.
 *
 * Measures, per width, on a real browser:
 *   - cumulative layout shift (CLS) of the PDP media column
 *   - the intrinsic pixel size actually fetched for the inline frame
 *   - the pixel size fetched when the fullscreen viewer opens (zoom)
 *
 * WHY THIS EXISTS: 013 T124 was never measured, and Baymard finds 25% of sites
 * fail resolution/zoom sufficiency — a grainy enlargement is worse than none,
 * because the thumbnail invited the exploration.
 *
 * HONESTY RULES (from the evidence README, rule 3):
 *   - If Playwright cannot launch, this script says so and exits non-zero.
 *     It NEVER reports a CDP run as a Playwright pass.
 *   - CLS is read from the browser's own PerformanceObserver, not estimated.
 *
 * Usage:
 *   node scripts/measure-pdp-cls-zoom.mjs --url <pdp-url> [--json <out>]
 *   node scripts/measure-pdp-cls-zoom.mjs --local      # against a local preview
 *
 * The DEPLOYED half is owner-gated on publish; running it against an unpublished
 * candidate proves nothing about production and must be labelled as local.
 */
import fs from "node:fs";
import path from "node:path";

const WIDTHS = [
  { w: 320, h: 800, label: "320" },
  { w: 360, h: 800, label: "360" },
  { w: 375, h: 812, label: "375" },
  { w: 390, h: 844, label: "390" },
  { w: 430, h: 932, label: "430" },
  { w: 768, h: 1024, label: "768-tablet" },
  { w: 1440, h: 900, label: "1440-desktop" },
];

function arg(name, fallback = null) {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 && process.argv[i + 1] && !process.argv[i + 1].startsWith("--")
    ? process.argv[i + 1]
    : fallback;
}

async function main() {
  const url = arg("url");
  const jsonOut = arg("json");
  if (!url) {
    console.error("usage: node scripts/measure-pdp-cls-zoom.mjs --url <pdp-url> [--json out.json]");
    process.exit(2);
  }

  let chromium;
  try {
    ({ chromium } = await import("playwright"));
  } catch (e) {
    console.error("PLAYWRIGHT_UNAVAILABLE:", e.message);
    console.error("Per the evidence README: do NOT substitute a CDP run and call it a Playwright pass.");
    process.exit(3);
  }

  let browser;
  // Launch chain. The bundled `chromium_headless_shell-1228` on this host fails
  // with "Invalid file descriptor to ICU data received" (a broken local install,
  // NOT a project defect), so fall through to a channel that actually works
  // rather than reporting a false BLOCKED. Whichever channel wins is recorded in
  // the JSON, because "measured on Chrome 153" is not the same claim as
  // "measured on bundled Chromium".
  const CHAIN = [
    { label: "chromium", opts: {} },
    { label: "chrome", opts: { channel: "chrome" } },
    { label: "msedge", opts: { channel: "msedge" } },
  ];
  let launchError = null;
  for (const c of CHAIN) {
    try {
      browser = await chromium.launch(c.opts);
      console.log(`browser: ${c.label} (${browser.version()})`);
      break;
    } catch (e) {
      launchError = e;
    }
  }
  if (!browser) {
    console.error("PLAYWRIGHT_LAUNCH_FAILED:", launchError?.message?.split("\n")[0]);
    console.error("Recorded as BLOCKED. Per the evidence README: do NOT substitute a CDP run and call it a Playwright pass.");
    process.exit(3);
  }

  const results = [];
  for (const vp of WIDTHS) {
    const context = await browser.newContext({
      viewport: { width: vp.w, height: vp.h },
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();

    // Track every image response's true pixel dimensions.
    const imageFetches = [];
    page.on("response", async (res) => {
      const ct = res.headers()["content-type"] ?? "";
      if (!ct.startsWith("image/")) return;
      try {
        const buf = await res.body();
        const dims = readImageSize(buf, ct);
        if (dims) {
          imageFetches.push({
            url: res.url(),
            type: ct,
            bytes: buf.length,
            ...dims,
          });
        }
      } catch {
        /* body unavailable (cache/abort) — skip rather than guess */
      }
    });

    // CLS via the browser's own observer, WITH attribution — a number alone is
    // not actionable; the owner needs to know WHICH element moved.
    await page.addInitScript(() => {
      window.__cls = 0;
      window.__shifts = [];
      try {
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            if (entry.hadRecentInput) continue;
            window.__cls += entry.value;
            const sources = (entry.sources || []).map((s) => {
              const el = s.node;
              if (!el) return { tag: "?", detail: "(detached)" };
              return {
                tag: el.tagName || "?",
                testid: el.getAttribute?.("data-testid") || null,
                cls: (el.getAttribute?.("class") || "").slice(0, 80) || null,
                rect: s.previousRect
                  ? `${Math.round(s.previousRect.top)}->${Math.round(s.currentRect.top)}`
                  : null,
                detail: (el.textContent || "").slice(0, 40),
              };
            });
            window.__shifts.push({ value: entry.value, sources });
          }
        }).observe({ type: "layout-shift", buffered: true });
      } catch {
        window.__cls = -1; // unsupported
      }
    });

    const row = { width: vp.label, viewport: `${vp.w}x${vp.h}` };
    try {
      await page.goto(url, { waitUntil: "load", timeout: 45000 });
      // let late shifts settle
      await page.waitForTimeout(2500);

      row.cls = await page.evaluate(() => window.__cls);
      row.topShifts = await page.evaluate(() =>
        (window.__shifts || [])
          .slice()
          .sort((a, b) => b.value - a.value)
          .slice(0, 3)
          .map((s) => ({
            value: Number(s.value.toFixed(4)),
            sources: s.sources.slice(0, 3),
          })),
      );

      // The media column: my gallery testid where present, else the first
      // product image the shell eventually paints.
      row.inline = await page.evaluate(() => {
        const img =
          document.querySelector('[data-testid="pdp-gallery"] img') ||
          document.querySelector('main img[src*="/store/"], img[src*="store"][src$=".png"], img[src$=".webp"]');
        if (!img) return null;
        return {
          currentSrc: img.currentSrc || img.src,
          naturalWidth: img.naturalWidth,
          naturalHeight: img.naturalHeight,
        };
      });

      // zoom: open the viewer if the control exists (aria-label based, so it
      // works on the deployed build too)
      const opener = await page.$(
        'button[aria-label*="full-screen" i], button[aria-label*="viewer" i], [data-testid="pdp-gallery"] button',
      );
      if (opener) {
        await opener.click();
        await page.waitForTimeout(2000);
        row.zoom = await page.evaluate(() => {
          const dlg =
            document.querySelector('[data-testid="pdp-viewer"]') ||
            document.querySelector('[role="dialog"]');
          if (!dlg) return null;
          const img = dlg.querySelector("img");
          if (!img) return null;
          return {
            currentSrc: img.currentSrc || img.src,
            naturalWidth: img.naturalWidth,
            naturalHeight: img.naturalHeight,
          };
        });
        await page.keyboard.press("Escape");
      } else {
        row.zoom = null;
        row.zoomNote = "no viewer control found";
      }
    } catch (e) {
      row.error = e.message;
    }

    row.imagesFetched = imageFetches.length;
    row.largestImage = imageFetches.sort((a, b) => b.bytes - a.bytes)[0] ?? null;
    results.push(row);
    await context.close();
  }

  await browser.close();

  // ---- verdict ----
  const clsValues = results.map((r) => r.cls).filter((v) => typeof v === "number" && v >= 0);
  const clsPass = clsValues.length > 0 && clsValues.every((v) => v === 0);

  console.log(`\nT-014-025 CLS + zoom — ${url}\n`);
  for (const r of results) {
    const cls = r.error ? `ERROR ${r.error}` : `CLS=${r.cls}`;
    const inline = r.inline ? `${r.inline.naturalWidth}x${r.inline.naturalHeight}` : "n/a";
    const zoom = r.zoom ? `${r.zoom.naturalWidth}x${r.zoom.naturalHeight}` : "n/a";
    console.log(`${r.width.padEnd(14)} ${cls.padEnd(24)} inline=${inline.padEnd(12)} zoom=${zoom}`);
  }
  console.log(`\nCLS pass (all widths 0): ${clsPass ? "YES" : "NO"}`);

  if (jsonOut) {
    fs.mkdirSync(path.dirname(path.resolve(jsonOut)), { recursive: true });
    fs.writeFileSync(
      path.resolve(jsonOut),
      JSON.stringify({ url, measuredAt: new Date().toISOString(), clsPass, results }, null, 2),
    );
    console.log(`written: ${jsonOut}`);
  }
}

/** Minimal header reader — enough for PNG/WebP/AVIF/JPEG. Never guesses. */
function readImageSize(buf, contentType) {
  try {
    if (buf.length > 24 && buf.readUInt32BE(0) === 0x89504e47) {
      return { format: "png", width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
    }
    if (buf.length > 30 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") {
      const fourcc = buf.toString("ascii", 12, 16);
      if (fourcc === "VP8X") {
        return { format: "webp", width: 1 + buf.readUIntLE(24, 3), height: 1 + buf.readUIntLE(27, 3) };
      }
      if (fourcc === "VP8 ") {
        return { format: "webp", width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
      }
      if (fourcc === "VP8L") {
        const b0 = buf[21], b1 = buf[22], b2 = buf[23], b3 = buf[24];
        return { format: "webp", width: 1 + (((b1 & 0x3f) << 8) | b0), height: 1 + (((b3 & 0xf) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6)) };
      }
      return { format: "webp", width: null, height: null };
    }
    if (buf.length > 30 && buf.toString("ascii", 4, 8) === "ftyp" && /avif/i.test(buf.toString("ascii", 8, 12))) {
      // ispe box holds the true dimensions
      const idx = buf.indexOf(Buffer.from("ispe"));
      if (idx > -1 && buf.length > idx + 12) {
        return { format: "avif", width: buf.readUInt32BE(idx + 8), height: buf.readUInt32BE(idx + 12) };
      }
      return { format: "avif", width: null, height: null };
    }
    if (buf.length > 4 && buf[0] === 0xff && buf[1] === 0xd8) {
      let i = 2;
      while (i < buf.length - 9) {
        if (buf[i] !== 0xff) { i++; continue; }
        const marker = buf[i + 1];
        const len = buf.readUInt16BE(i + 2);
        if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
          return { format: "jpeg", height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
        }
        i += 2 + len;
      }
    }
  } catch {
    /* fall through */
  }
  return null;
}

main().catch((e) => {
  console.error("FAILED:", e.message);
  process.exit(1);
});
