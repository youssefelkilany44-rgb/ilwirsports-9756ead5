#!/usr/bin/env node
/**
 * ILWIR launch-trailer render harness.
 *
 * Solves the "Old Headless mode has been removed" failure seen when the
 * sandbox Chromium (v144+) is paired with Remotion's legacy --headless flag,
 * and adds: debug mode, Chromium fallback chain, per-scene frame previews,
 * and a configurable rerender CLI.
 *
 * Usage (from repo root):
 *   node scripts/render-trailer.mjs --debug
 *   node scripts/render-trailer.mjs --preview-only
 *   node scripts/render-trailer.mjs --concurrency 4 --resolution 1080 --bitrate 8M
 *
 * Env:
 *   REMOTION_PROJECT_DIR   path to the remotion project (default /tmp/ilwir-trailer)
 *   PUPPETEER_EXECUTABLE_PATH  override Chromium binary
 *   OUTPUT_PATH            output mp4 (default /mnt/documents/ilwir-launch-trailer.mp4)
 */
import { existsSync, mkdirSync, statSync } from "node:fs";
import { execSync } from "node:child_process";
import path from "node:path";
import process from "node:process";

// ---------- args ----------
const argv = process.argv.slice(2);
const flag = (name, fallback = null) => {
  const i = argv.indexOf(`--${name}`);
  if (i === -1) return fallback;
  const v = argv[i + 1];
  return v && !v.startsWith("--") ? v : true;
};
const DEBUG = !!flag("debug", false);
const PREVIEW_ONLY = !!flag("preview-only", false);
const SKIP_PREVIEW = !!flag("skip-preview", false);
const CONCURRENCY = Number(flag("concurrency", 2));
const RES = Number(flag("resolution", 1080)); // 720 | 1080
const BITRATE = String(flag("bitrate", "8M"));

const PROJECT_DIR = process.env.REMOTION_PROJECT_DIR || "/tmp/ilwir-trailer";
const OUTPUT = process.env.OUTPUT_PATH || "/mnt/documents/ilwir-launch-trailer.mp4";
const PREVIEW_DIR = "/tmp/ilwir-trailer-previews";

// ---------- chromium fallback ----------
const CHROMIUM_CANDIDATES = [
  process.env.PUPPETEER_EXECUTABLE_PATH,
  "/bin/chromium",
  "/bin/chromium-browser",
  "/usr/bin/chromium",
  "/usr/bin/google-chrome",
].filter(Boolean);

function resolveChromium() {
  for (const c of CHROMIUM_CANDIDATES) {
    try {
      if (existsSync(c) && statSync(c).isFile()) return c;
    } catch {}
    try {
      const found = execSync(`command -v ${c}`, { stdio: ["ignore", "pipe", "ignore"] })
        .toString()
        .trim();
      if (found) return found;
    } catch {}
  }
  throw new Error(`No Chromium binary found. Tried: ${CHROMIUM_CANDIDATES.join(", ")}`);
}

// ---------- preflight ----------
if (!existsSync(PROJECT_DIR)) {
  console.error(`✗ Remotion project not found at ${PROJECT_DIR}`);
  console.error(`  Re-run the ilwirvideo skill to scaffold it, or set REMOTION_PROJECT_DIR.`);
  process.exit(1);
}

const chromium = resolveChromium();
const compositorMusl = path.join(
  PROJECT_DIR,
  "node_modules/@remotion/compositor-linux-x64-musl/remotion",
);
const compositorGnu = path.join(
  PROJECT_DIR,
  "node_modules/@remotion/compositor-linux-x64-gnu/remotion",
);
const compositor = existsSync(compositorGnu)
  ? compositorGnu
  : existsSync(compositorMusl)
    ? compositorMusl
    : null;

if (DEBUG) {
  console.log("── DEBUG ──────────────────────────────────────────────");
  console.log("PROJECT_DIR        :", PROJECT_DIR);
  console.log("Chromium binary    :", chromium);
  console.log(
    "Chromium version   :",
    (() => {
      try {
        return execSync(`${chromium} --version`).toString().trim();
      } catch (e) {
        return `unavailable (${e.message})`;
      }
    })(),
  );
  console.log("Compositor binary  :", compositor || "NOT FOUND");
  console.log(
    "ffmpeg             :",
    (() => {
      try {
        return execSync("which ffmpeg").toString().trim();
      } catch {
        return "missing";
      }
    })(),
  );
  console.log(
    "ffprobe            :",
    (() => {
      try {
        return execSync("which ffprobe").toString().trim();
      } catch {
        return "missing";
      }
    })(),
  );
  console.log("Node               :", process.version);
  console.log("CONCURRENCY        :", CONCURRENCY);
  console.log("RESOLUTION         :", RES + "p");
  console.log("BITRATE            :", BITRATE);
  console.log("OUTPUT             :", OUTPUT);
  console.log(
    "Env (filtered)     :",
    Object.fromEntries(
      Object.entries(process.env).filter(([k]) => /^(PUPPETEER|REMOTION|CHROME|NODE|PATH)/.test(k)),
    ),
  );
  console.log("───────────────────────────────────────────────────────");
}

process.env.PUPPETEER_EXECUTABLE_PATH = chromium;

// ---------- import Remotion lazily (uses project's node_modules) ----------
const req = (await import("node:module")).createRequire(path.join(PROJECT_DIR, "package.json"));
const { bundle } = req("@remotion/bundler");
const { renderMedia, renderStill, selectComposition, openBrowser } = req("@remotion/renderer");

const entry = path.resolve(PROJECT_DIR, "src/index.ts");

console.log("▶ Bundling…");
const serveUrl = await bundle({ entryPoint: entry, webpackOverride: (c) => c });

console.log("▶ Launching Chromium (chrome-for-testing mode)…");
const browser = await openBrowser("chrome", {
  browserExecutable: chromium,
  chromiumOptions: {
    args: ["--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage", "--headless=new"],
  },
  chromeMode: "chrome-for-testing",
});

const composition = await selectComposition({ serveUrl, id: "main", puppeteerInstance: browser });
const { durationInFrames, fps } = composition;
console.log(
  `  composition: ${composition.width}×${composition.height} @ ${fps}fps, ${durationInFrames} frames`,
);

// ---------- scene previews ----------
if (!SKIP_PREVIEW) {
  mkdirSync(PREVIEW_DIR, { recursive: true });
  // 6 scenes evenly distributed; sample mid-frame of each
  const SCENES = 6;
  console.log(`▶ Exporting ${SCENES} scene preview frames → ${PREVIEW_DIR}`);
  for (let i = 0; i < SCENES; i++) {
    const frame = Math.floor(((i + 0.5) / SCENES) * durationInFrames);
    const out = path.join(PREVIEW_DIR, `scene-${i + 1}-frame-${frame}.png`);
    await renderStill({
      composition,
      serveUrl,
      output: out,
      frame,
      puppeteerInstance: browser,
    });
    console.log(`  ✓ scene ${i + 1} (frame ${frame}) → ${out}`);
  }
}

if (PREVIEW_ONLY) {
  await browser.close({ silent: false });
  console.log("✓ Preview frames generated. Skipping full render (--preview-only).");
  process.exit(0);
}

// ---------- full render ----------
const scale = RES / composition.height;
console.log(
  `▶ Rendering full ${durationInFrames / fps}s trailer (scale=${scale.toFixed(3)}, bitrate=${BITRATE}, concurrency=${CONCURRENCY})…`,
);

mkdirSync(path.dirname(OUTPUT), { recursive: true });
await renderMedia({
  composition,
  serveUrl,
  codec: "h264",
  outputLocation: OUTPUT,
  puppeteerInstance: browser,
  muted: true,
  concurrency: CONCURRENCY,
  scale,
  videoBitrate: BITRATE,
  onProgress: ({ progress }) => {
    if (DEBUG) process.stdout.write(`\r  progress: ${(progress * 100).toFixed(1)}%   `);
  },
});

await browser.close({ silent: false });
console.log(`\n✓ Rendered → ${OUTPUT} (${(statSync(OUTPUT).size / 1e6).toFixed(2)} MB)`);
