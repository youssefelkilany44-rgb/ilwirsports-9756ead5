#!/usr/bin/env node
/**
 * T-014-024 — responsive delivery ladder generator.
 *
 * Produces AVIF + WebP derivatives for the four flagship store images at the
 * widths their TRUE source resolution supports, and no further.
 *
 *   Source: 1254x1254 PNG  (verified via IHDR, 2026-09-20)
 *   Ladder: 320 · 480 · 640 · 960        ← all <= 1254
 *   SKIPPED: 1280 · 1600 · 2048          ← would UPSCALE. Never upscale.
 *
 * The full-size sibling (`<name>.webp`, 1254 wide) already exists and is what
 * `webpSiblingOf` resolves to — it is left untouched so the existing <picture>
 * path keeps working. This script only ADDS narrower rungs.
 *
 * Immutable source bytes are never modified. Never overwrites a source PNG.
 *
 * Usage:  node scripts/generate-media-ladder.mjs [--dry-run]
 */
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const repo = path.resolve(import.meta.dirname, "..");
const ASSET_DIR = path.join(repo, "public/store/ilwir-home-kit");

/** The ladder the task names, in order. */
const NAMED_LADDER = [320, 480, 640, 960, 1280, 1600, 2048];

const SOURCES = [
  "signal-jersey",
  "match-kit",
  "complete-player-system",
  "system-accessories",
];

const dryRun = process.argv.includes("--dry-run");

async function main() {
  const report = [];
  let generated = 0;

  for (const name of SOURCES) {
    const srcPath = path.join(ASSET_DIR, `${name}.png`);
    if (!fs.existsSync(srcPath)) {
      report.push({ name, error: "source missing", widths: [] });
      continue;
    }

    const meta = await sharp(srcPath).metadata();
    const trueWidth = meta.width ?? 0;
    const trueHeight = meta.height ?? 0;

    // Never upscale: a rung is eligible only if it is <= the true source width.
    const eligible = NAMED_LADDER.filter((w) => w <= trueWidth);
    const skipped = NAMED_LADDER.filter((w) => w > trueWidth);

    const made = [];
    for (const w of eligible) {
      const h = Math.round((trueHeight / trueWidth) * w);
      for (const fmt of ["webp", "avif"]) {
        const outPath = path.join(ASSET_DIR, `${name}-${w}.${fmt}`);
        if (dryRun) {
          made.push({ w, fmt, bytes: 0, skippedWrite: true });
          continue;
        }
        const buf = await sharp(srcPath)
          .resize(w, h, { fit: "inside", withoutEnlargement: true })
          .toFormat(fmt, fmt === "webp" ? { quality: 82, effort: 5 } : { quality: 55, effort: 5 })
          .toBuffer();
        fs.writeFileSync(outPath, buf);
        made.push({ w, fmt, bytes: buf.length });
        generated++;
      }
    }

    report.push({ name, trueWidth, trueHeight, eligible, skipped, made });
  }

  // ---- report ----
  console.log(`T-014-024 delivery ladder ${dryRun ? "(DRY RUN)" : ""}\n`);
  for (const r of report) {
    if (r.error) {
      console.log(`${r.name}: ERROR ${r.error}`);
      continue;
    }
    console.log(`${r.name}  source ${r.trueWidth}x${r.trueHeight}`);
    console.log(`  eligible: ${r.eligible.join(", ")}`);
    console.log(`  SKIPPED (would upscale): ${r.skipped.join(", ") || "(none)"}`);
    for (const m of r.made) {
      const kb = (m.bytes / 1024).toFixed(1);
      console.log(`    ${m.w}w ${m.fmt.padEnd(5)} ${kb.padStart(8)} KB`);
    }
  }
  console.log(`\nfiles written: ${generated}`);

  // machine-readable summary for the evidence file
  const out = path.join(repo, "specs/014-final-public-release-closure/evidence/media/delivery-ladder.json");
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(
    out,
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        dryRun,
        namedLadder: NAMED_LADDER,
        neverUpscale: true,
        report,
      },
      null,
      2,
    ),
  );
  console.log(`summary: ${path.relative(repo, out)}`);
}

main().catch((e) => {
  console.error("FAILED:", e.message);
  process.exit(1);
});
