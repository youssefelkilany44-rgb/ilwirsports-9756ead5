/**
 * Pre-renders the raster share cards used by `og:image`.
 *
 * WHY THIS EXISTS: WhatsApp, Facebook, X and iMessage silently drop an
 * `og:image` that serves `image/svg+xml`. The app's dynamic `/og/*`
 * endpoints all return SVG, so every share rendered with no image at all.
 * These cards are rendered to PNG once, committed, and served as static
 * files — no rasteriser in the request path, no serverless font problem,
 * and the same bytes for every crawler.
 *
 * Run: node scripts/generate-og-cards.mjs
 * Output: public/og/cards/<sport>.png  +  public/og/cards/default.png
 *
 * The slug list here is mirrored by OG_CARD_SLUGS in src/lib/og-cards.ts,
 * and src/test/og-cards-raster.test.ts fails if the two drift apart or if
 * a listed card is missing from disk.
 */
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import sharp from "sharp";

const OUT_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "public",
  "og",
  "cards",
);

// Jewel tones against obsidian — one family, distinguishable at thumbnail
// size. Deliberately NOT the neon web palette the old SVG endpoint used.
const CARDS = [
  { slug: "futsal", label: "Futsal", accent: "#10b981" },
  { slug: "football", label: "Football", accent: "#22c55e" },
  { slug: "badminton", label: "Badminton", accent: "#d4a24c" },
  { slug: "padel", label: "Padel", accent: "#14b8a6" },
  { slug: "pickleball", label: "Pickleball", accent: "#65d98b" },
  { slug: "basketball", label: "Basketball", accent: "#e0a558" },
  { slug: "tennis", label: "Tennis", accent: "#c9bd5f" },
  { slug: "squash", label: "Squash", accent: "#cf8f57" },
  { slug: "volleyball", label: "Volleyball", accent: "#2dd4bf" },
  { slug: "running", label: "Running", accent: "#34d399" },
  { slug: "cycling", label: "Cycling", accent: "#3fc9d4" },
  { slug: "golf", label: "Golf", accent: "#0d9d6e" },
  { slug: "swimming", label: "Swimming", accent: "#38bdf8" },
  { slug: "default", label: "Sports", accent: "#d4a24c" },
];

const FONT = "'Segoe UI', 'Helvetica Neue', Helvetica, Arial, sans-serif";

function card({ label, accent }) {
  const headline = label === "Sports" ? "No Ego. Just ILWIR." : label;
  const headlineSize = headline.length > 14 ? 96 : 132;
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="ground" x1="0" y1="0" x2="0.7" y2="1">
      <stop offset="0%" stop-color="#0b1714"/>
      <stop offset="55%" stop-color="#050d0b"/>
      <stop offset="100%" stop-color="#020504"/>
    </linearGradient>
    <radialGradient id="accentGlow" cx="78%" cy="26%" r="62%">
      <stop offset="0%" stop-color="${accent}" stop-opacity="0.34"/>
      <stop offset="60%" stop-color="${accent}" stop-opacity="0.07"/>
      <stop offset="100%" stop-color="${accent}" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="goldGlow" cx="12%" cy="92%" r="55%">
      <stop offset="0%" stop-color="#d4a24c" stop-opacity="0.20"/>
      <stop offset="100%" stop-color="#d4a24c" stop-opacity="0"/>
    </radialGradient>
  </defs>

  <rect width="1200" height="630" fill="url(#ground)"/>
  <rect width="1200" height="630" fill="url(#accentGlow)"/>
  <rect width="1200" height="630" fill="url(#goldGlow)"/>

  <!-- hairline frame -->
  <rect x="34" y="34" width="1132" height="562" fill="none"
        stroke="#d4a24c" stroke-opacity="0.28" stroke-width="1.5" rx="10"/>

  <!-- accent rail -->
  <rect x="84" y="212" width="4" height="206" fill="${accent}" fill-opacity="0.9" rx="2"/>

  <!-- concentric arcs, top right -->
  <g fill="none" stroke="${accent}" stroke-linecap="round">
    <circle cx="1010" cy="176" r="86" stroke-opacity="0.30" stroke-width="1.5"/>
    <circle cx="1010" cy="176" r="126" stroke-opacity="0.16" stroke-width="1.5"/>
    <circle cx="1010" cy="176" r="168" stroke-opacity="0.08" stroke-width="1.5"/>
    <circle cx="1010" cy="176" r="30" stroke-opacity="0.55" stroke-width="2.5"/>
  </g>

  <g font-family="${FONT}">
    <text x="84" y="112" font-size="21" font-weight="700" letter-spacing="9"
          fill="${accent}" fill-opacity="0.95">ILWIR · SPORTS</text>

    <text x="120" y="300" font-size="${headlineSize}" font-weight="700"
          fill="#f5f1e8" letter-spacing="-1.5">${headline}</text>

    <text x="120" y="368" font-size="30" font-weight="500"
          fill="#a9bdb5">Sessions · Clubs · Hosts · Prayer-aware</text>

    <text x="84" y="556" font-size="20" font-weight="700" letter-spacing="7"
          fill="#d4a24c" fill-opacity="0.92">ILWIRSPORTS.APP</text>
  </g>
</svg>`;
}

await mkdir(OUT_DIR, { recursive: true });

for (const spec of CARDS) {
  const png = await sharp(Buffer.from(card(spec)))
    .png({ compressionLevel: 9, palette: true })
    .toBuffer();
  await writeFile(path.join(OUT_DIR, `${spec.slug}.png`), png);
  console.log(`${spec.slug}.png  ${(png.length / 1024).toFixed(1)} KB`);
}
console.log(`\n${CARDS.length} cards -> ${OUT_DIR}`);
