# scripts/qa — real-browser QA probes

Source-grep cannot prove a screen. These probes open the app in a real Chromium
and measure the DOM. Use them before claiming any mobile / RTL / a11y result.

## Run

```bash
# 1. Start the dev server on a port that is actually free.
#    8080 is NOT safe on this machine — an unrelated app (G4F) already binds it,
#    and the QA would silently measure the wrong product.
CODEBUDDY_SAFE_DELETE_ENABLED=0 npx vite dev --port 5199 --strictPort

# 2. Point the probes at it.
QA_BASE=http://127.0.0.1:5199 node scripts/qa/mobile-rtl-matrix.mjs
QA_BASE=http://127.0.0.1:5199 node scripts/qa/tap-target-audit.mjs
QA_BASE=http://127.0.0.1:5199 node scripts/qa/failed-request-audit.mjs
```

## What each probe answers

| Script | Question |
|---|---|
| `mobile-rtl-matrix.mjs` | Does any route overflow horizontally at 320/375/430/768, LTR **and** RTL? Writes `qa-out-0914/report.json` plus screenshots. |
| `tap-target-audit.mjs` | Which interactive controls are under 44px, **excluding** WCAG 2.5.8 inline-text-link exemptions? |
| `failed-request-audit.mjs` | Which requests 4xx/fail on load, with full URLs? |
| `store-journey-preview.mjs` | Behavioural anonymous journey on a BUILT preview: store grid, PDP, membership (dark/light/RTL), add-to-cart, 320px. |
| `verify-error-leaks.mjs` | Do any money surfaces leak raw infra error text (env vars, PostgREST) into the DOM? Expect `leakCount: 0` everywhere. |
| `authenticated-free-preview.mjs` | Signed-in FREE persona (real signup, injected session): membership overview truth, orders/cart empty states, retry controls. |

## Environment gotchas (each cost real time — do not re-derive)

1. **Verify you are measuring ILWIR, not another app.** Port 8080 is taken by an
   unrelated service on this machine. Both `mobile-rtl-matrix` and the manual
   runbook should assert `/store` returns **200** — a `404` means you are on the
   wrong server, and every number you collect is meaningless.
2. **`chrome-headless-shell` cannot launch here** — it dies with
   `Invalid file descriptor to ICU data received`. Use the full Chromium build via
   `executablePath`. Playwright 1.61.1 also expects `chromium-1228` while only
   `chromium-1243` is installed, so the explicit path is required, not optional.
   Override with `QA_CHROME` if the revision changes.
3. **`cd X && cmd &` backgrounds the whole `&&` list.** The `cd` then never applies
   to the parent shell and the probe runs from the wrong directory. Use a newline
   or a subshell.
4. **Bulk-delete guard.** `vite dev` and `vite build` both clear their own output
   dirs; the WorkBuddy safe-delete shim blocks recursive deletes over 50 files, so
   they fail unless `CODEBUDDY_SAFE_DELETE_ENABLED=0` is set for that command.
   `npm run build` also needs its own `--max-old-space-size=8192`; calling
   `vite build` directly OOMs at ~4GB.
5. **`vite dev` does NOT hydrate here.** `/@id/virtual:tanstack-start-client-entry`
   404s and the client entry dynamic-import fails, so no client query ever runs —
   `/store` renders its SSR shell with ZERO products even though the catalog has
   rows. Dev-server QA can only judge SSR content (tap targets, overflow, copy).
   For anything behavioural (PDP, cart math, checkout), build and run
   `vite preview`, or use the deployed origin.
6. **`vite preview` is broken for this build; use wrangler.** The Lovable config
   applies the Cloudflare plugin build-only, so `vite preview` looks for a
   non-existent `dist/server/server.js` and every route 500s. The faithful local
   origin is the built worker itself:
   `node --max-old-space-size=8192 node_modules/vite/bin/vite.js build`, then
   `wrangler dev --config .output/server/wrangler.json --port 5299 --ip 127.0.0.1`.
   The worker needs runtime env: copy the public anon vars into `.dev.vars` in the
   worktree root AND `.output/server/` (the build wipes `.output` — re-copy after
   every build) or every SSR page 500s with "Public Store configuration is
   unavailable". **Never rebuild while `wrangler dev` is watching `.output`** — on
   Windows its file locks stall the build mid-write (observed 19-min hang after
   `nitro.json`). Stop the preview first, rebuild, then restart it.
7. **`.env` values are quoted** (`SUPABASE_URL="https://…"`) — strip quotes before
   reusing in curl. The sandbox injects a dead HTTP proxy, so curl to Supabase
   needs `--noproxy '*'` (Chromium and Node fetch directly and are unaffected).
   A fresh QA user needs no service key: `POST {SUPABASE_URL}/auth/v1/signup`
   with the publishable key returns a session immediately; inject it into
   Playwright via `localStorage["sb-<project-ref>-auth-token"]`
   (see `authenticated-free-preview.mjs`).

## Reading the results honestly

- **`.tap-44` is not a defect.** `src/styles.css` defines `.tap-44::after` with
  `min-width/height: 44px`, which grows the *hit area* without growing the visual
  box. `getBoundingClientRect()` cannot see pseudo-elements, so elements carrying
  `tap-44` are compliant by construction. `tap-target-audit.mjs` filters them out
  since 2026-09-14 — anything it reports is a genuine <44px target.
- **Decorative elements wider than the viewport are fine** if an ancestor clips
  them (`overflow-hidden` / `overflow-x-auto`). Only `documentElement.scrollWidth`
  exceeding `clientWidth` is real body overflow.
- **Dev-only noise:** `GET /@id/virtual:tanstack-start-client-entry` returns 404
  under `vite dev`. It is a virtual module and does not exist in the built output.
