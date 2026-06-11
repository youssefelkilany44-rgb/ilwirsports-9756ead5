# Build Heap Size (`NODE_OPTIONS=--max-old-space-size=8192`)

## Why 8 GB?

The production build (`vite build` → Rollup) loads the entire route tree,
TanStack server-function transforms, the Cloudflare Worker SSR bundle, the
Supabase generated types, and a large set of Radix UI / Framer Motion /
Recharts / Leaflet / Firebase modules into a single process. With Node's
default heap (~4 GB) Rollup's mark-compact GC starts thrashing and the
process aborts with:

```
FATAL ERROR: Ineffective mark-compacts near heap limit
Allocation failed - JavaScript heap out of memory
```

Raising the old-space limit to 8 GB eliminates the OOM with comfortable
headroom on the CI runners we use (GitHub Actions `ubuntu-latest` = 7 GB
usable RAM + swap, Lovable build sandbox = 16 GB).

## Where it is set

- **Local + CI builds**: `package.json` `build` and `build:dev` scripts
  prefix `NODE_OPTIONS=--max-old-space-size=8192` so any caller
  (`npm run build`, `bun run build`, `pnpm build`) gets the right heap.
- **All CI workflows** that run a production build also export
  `NODE_OPTIONS: --max-old-space-size=8192` at the job/step env level so
  any direct `vite build` / `npx vite build` invocation is covered.
- **Pre-build verification**: every workflow runs
  `node scripts/verify-node-heap.mjs` before `bun run build`. It prints
  the effective `NODE_OPTIONS` and fails fast with a clear remediation
  message if the limit is missing or below 8192 MB.

## How to override

If you need a larger heap for a one-off (e.g. profiling), export a higher
value before the build:

```bash
NODE_OPTIONS="--max-old-space-size=12288" npm run build
```

Do **not** lower the limit below 8192 — the verifier will reject the
build and CI will fail.
