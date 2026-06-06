# Drop Pin → In-Sheet Overlay

## Goal
Drop Pin opens as a fullscreen overlay on top of `VenuePickerSheet`, never navigates away from Session Creation, and returns the user to the exact same picker state (sport, query, country, GPS, prior selection) when closed.

## Approach
Extract the existing `/sessions/new/pin` page body into a reusable presentational component, render it as a fullscreen overlay inside `VenuePickerSheet`, and stop navigating.

## Changes

### 1. New file: `src/components/sessions/DropPinPanel.tsx`
- Move the body of `DropPinPage` (map, search bar, GPS chip, sticky confirm card, all reverse-geocode/search logic) into this component.
- Props:
  - `initialName?: string` — prefill from the picker's current query
  - `sportId?: string | null`
  - `onClose(): void` — back arrow + Esc
  - `onConfirm(venue): void` — fires after the existing `addHostVenueFn` save succeeds; parent decides what to do with the saved venue
- No `useRouter`, no `sessionStorage` handoff, no analytics navigation watchdog — those were route-only concerns.
- Container is a plain `<div>` styled `fixed inset-0 z-[70] bg-background`; the parent overlay positioning lives in the picker.

### 2. `src/routes/sessions.new.pin.tsx`
- Reduce to a thin wrapper that reads the legacy `sessionStorage` handoff (kept so any deep-link/back-button user still works) and renders `<DropPinPanel/>` with `onClose` → router back, `onConfirm` → existing return-to-session-creation behavior.

### 3. `src/components/sessions/VenuePickerSheet.tsx`
- Add `dropPinOpen: boolean` local state.
- Replace the existing `handleDropPinClick` (which navigates to `/sessions/new/pin` with a watchdog) with `setDropPinOpen(true)`.
- Render `{dropPinOpen && <DropPinPanel initialName={debouncedQ} sportId={sportId} onClose={() => setDropPinOpen(false)} onConfirm={(v) => { setDropPinOpen(false); handleVenueSaved(v); }} />}` as a sibling at the end of the sheet's JSX.
- Delete the `pinNavigating`, `pinWatchdogRef`, `pinNavError`, `ensureDropPinDiagnosticsRecorder`, and chunk-failure recovery code paths (they exist only to recover from navigation failures that can no longer happen).
- All picker state (`sportId`, `q`, `debouncedQ`, `country`, `geo`, `selectedVenue`) lives in the picker component, so it survives the overlay automatically — no extra preservation work needed.

### 4. Overlay design (matches ILWIR static-premium policy)
- `fixed inset-0 z-[70] bg-background flex flex-col` — covers entire sheet.
- Top header: back arrow (left), "Drop a pin" title, GPS status chip (right). Safe-area top padding.
- Search bar directly below header.
- Fullscreen map area (`flex-1`).
- Sticky bottom card with selected city (reverse-geocoded), distance from GPS, and "Confirm location" CTA. No raw coordinates, no URLs.
- Transition: simple fade-in (200ms); honor reduced-motion per project policy.

### 5. Accessibility
- `role="dialog" aria-modal="true" aria-label="Drop a pin"` on the overlay root.
- Esc key closes the overlay.
- Focus is trapped within the overlay while open; on close, focus returns to the Drop Pin trigger button.
- Back arrow has `aria-label="Back to venue picker"`.

### 6. Tests
- Update `e2e/venue-picker-confirmation-premium.spec.ts` only if it referenced the `/sessions/new/pin` URL; otherwise add a new lightweight spec `e2e/drop-pin-overlay.spec.ts` that asserts:
  - Opening Drop Pin does NOT change `page.url()`.
  - Picker state (selected sport chip, search query) is intact after closing the overlay.

## Out of scope
- Refactoring the map renderer or reverse-geocode itself — reuse `VenueMapPicker` and `reverseGeocode` as-is.
- Changing the Drop Pin map provider, search results, or analytics event names beyond removing the `venues.drop_pin_navigation_failed` event (no longer applicable).

## Risk
- Extracting `DropPinPage` body (~1100 lines) is mechanical; the risk is missing a `useRouter`/`sessionStorage` reference. Mitigated by keeping the route as a wrapper.
- Z-index conflicts with sheet's existing overlays (Toaster, BackendErrorsOverlay) — the overlay uses `z-[70]` (above sheet `z-[60]`, below Toaster `z-[9999]`) so toasts still surface.
