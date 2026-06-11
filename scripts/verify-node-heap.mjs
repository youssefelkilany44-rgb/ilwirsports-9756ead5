#!/usr/bin/env node
/**
 * Verifies that NODE_OPTIONS sets --max-old-space-size to at least the
 * required heap size for the production build. Prints the effective
 * NODE_OPTIONS and exits non-zero with a clear message when missing or
 * too small. See docs/build-heap.md for the reason behind the limit.
 */
const REQUIRED_MB = 8192;
const raw = process.env.NODE_OPTIONS ?? "";
console.log(`[verify-node-heap] NODE_OPTIONS="${raw}"`);

const match = raw.match(/--max-old-space-size[= ](\d+)/);
if (!match) {
  console.error(
    `::error::NODE_OPTIONS is missing --max-old-space-size. ` +
      `The Vite + Rollup production build OOMs at Node's default ~4GB heap. ` +
      `Set NODE_OPTIONS=--max-old-space-size=${REQUIRED_MB} (or use 'npm run build'). ` +
      `See docs/build-heap.md.`,
  );
  process.exit(1);
}

const mb = Number(match[1]);
if (!Number.isFinite(mb) || mb < REQUIRED_MB) {
  console.error(
    `::error::NODE_OPTIONS --max-old-space-size=${mb} is below the required ${REQUIRED_MB}MB. ` +
      `Raise it to at least ${REQUIRED_MB}. See docs/build-heap.md.`,
  );
  process.exit(1);
}

console.log(
  `[verify-node-heap] OK — heap=${mb}MB (>= required ${REQUIRED_MB}MB)`,
);
