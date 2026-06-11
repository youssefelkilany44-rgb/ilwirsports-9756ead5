# Release note — ChunkLoadError toast & reload-loop prevention

**Audience:** Support, QA
**Area:** Web app (TanStack Start)
**File:** `src/lib/dynamic-import-recovery.ts`

## What changed

When the browser fails to load a JS chunk (typical after a deploy that
invalidates the previous build's hashed asset URLs), the app now:

1. **Reports** the failure to `report_client_error` **before** reloading,
   with a sanitized `url` (sensitive query params like `token`, `code`,
   `access_token`, `secret`, `signature`, etc. are replaced with
   `[redacted]`, and the `#hash` is stripped).
2. **Tracks** the event in analytics as `chunk_load.error` with `{ route,
   source, reloadCount, offline }` so we can chart frequency per route.
3. **Shows a sonner toast** `"New version available — tap to refresh"`
   for ~500ms before auto-reloading, so users understand the flash.
4. **Caps auto-reloads at 2** consecutive attempts per session via
   `sessionStorage["ilwir:dynamic-import-reload-count"]`. Past the cap,
   we show a full-screen manual refresh screen instead of looping.
5. **Resets the counter** on the first successful `safeClientImport`.

## Manual refresh screen

Triggered when:
- 3rd consecutive ChunkLoadError in the same session, **or**
- The device is offline at the time of failure (skips the doomed reload).

Contains:
- `role="alert"` + `aria-live="assertive"` container
- `<h1>` heading: "A new version is available" (online) or
  "You appear to be offline" (offline)
- Primary CTA **"Reload now"** with a visible spinner loading state when
  clicked, ≥44px tap target, full ARIA label
- Secondary CTA **"Go to homepage"** (`<a href="/">`)
- Live-updates copy if the user toggles offline while the screen is shown

## Analytics events (new)

| Event | Props |
| --- | --- |
| `chunk_load.error` | `route, source, reloadCount, offline` |
| `chunk_load.auto_reload` | `route, source, reloadCount` |
| `chunk_load.loop_capped` | `route, reloadCount` |
| `chunk_load.offline_blocked` | `route, reloadCount` |
| `chunk_load.manual_refresh_clicked` | `offline` |
| `chunk_load.manual_home_clicked` | — |

## How QA can verify

1. **Toast + auto-reload:** In DevTools → Network, block `*/assets/*.js`,
   navigate to `/sessions`. Expect the toast "New version available — tap
   to refresh" and a page reload within ~500ms.
2. **Loop cap:** Keep the block on and force the failure 3 times. The 3rd
   attempt must render `#ilwir-manual-refresh` instead of reloading again.
   Verify both **Reload now** and **Go to homepage** CTAs are present and
   focusable; clicking Reload shows the spinner state.
3. **Offline path:** With the network blocked and DevTools "Offline"
   checked, trigger one ChunkLoadError. The manual screen must appear
   immediately with the "You appear to be offline" heading — no reload.
4. **Sanitization:** Visit
   `/sessions?token=abc.def.ghi&id=123#frag`, force a chunk load error,
   inspect the row in `client_errors`: `context.url` must contain
   `token=%5Bredacted%5D` and no `#frag`.
5. **Counter reset:** After a successful page load, check
   `sessionStorage["ilwir:dynamic-import-reload-count"]` is cleared.

## Rollback

Revert `src/lib/dynamic-import-recovery.ts` to the previous commit. No DB
migration is involved. No new env vars or secrets.
