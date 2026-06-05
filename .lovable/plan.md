## Scope

Refine the venue confirmation step in `VenuePickerSheet` (the WebConfirmForm subview that mounts after selecting a web/AI venue) to feel like Airbnb/Uber/Playtomic confirmation. Four work items, in order.

### 1. Confirm-only error + Retry
- Today: any save error toasts immediately and the takeover stays mounted.
- Change: gate error UI behind an actual Confirm tap. Store the last save error in local state; render an inline error card above the sticky Confirm bar with:
  - human-friendly reason (network / duplicate / invalid address / generic),
  - a primary **Retry** button that re-runs the same save mutation,
  - a secondary **Edit details** link that opens the existing "Fix venue name or address" collapsible.
- Suppress the immediate `toast.error(...)` on save; only toast on success.

### 2. Selected-card thumbnail / logo / facility image
- Add an image slot at the top-left of the compact selected card.
- Source order: `venue.photo_url` → `venue.logo_url` → first `venue.facility_images[]` → graceful fallback to a sport-tinted `MapPin` tile.
- Use `<SmartImage>` (already in repo) with skeleton placeholder while loading and `onError` → fallback tile.
- Keep card height stable; reserve a fixed 56×56 (mobile) / 72×72 (desktop) slot.

### 3. Social proof chips on the selected card
Derive purely from existing `venue_signals` / activity counts already fetched in this sheet (no new server fn). Render up to 3 chips, prioritized:
1. **Verified Venue** — if `venue.verified === true`
2. **Community Favourite** — if `favorite_count >= 5` OR badge kind is `community`
3. **Trending This Week** — if `recent_session_count >= 3` OR badge kind is `trending`
4. **N hosted sessions** — if `session_count > 0`
5. **N players joined** — if `attendance_count > 0` (else `favorite_count`)
Reuse `<VenueSocialProof>` + `<VenueBadgeChip>` so styling matches session cards.

### 4. Nearby Similar Venues
- New section "Similar nearby" beneath the selected card.
- Source: top 3 venues from the same sport bucket already loaded in `rankedVenues`, excluding the current selection, sorted by distance from selected coords.
- Render as horizontal scroller of quick-switch tiles (thumbnail + name + distance + 1 chip). Tap → swaps selection in-place (calls the same `onSelect` path); no extra sheet/route.
- Hide section if fewer than 2 candidates.

### 5. E2E tests — `e2e/venue-picker-confirmation-premium.spec.ts`
Cover:
- No raw URLs (`/maps`, `https://`) or raw coordinate strings (`/-?\d+\.\d{4,}/`) visible in the confirmation viewport — only in the collapsed "Advanced details" pane.
- Sticky Confirm bar visible without scrolling; tap completes flow.
- Forced save failure (intercept network) → no toast pre-confirm; after Confirm, inline error + Retry are visible and Retry re-fires the mutation.
- Change flow: tapping "Change" returns to results, picking a different venue updates the hero name & thumbnail.
- Premium-only layout: thumbnail slot rendered; ≥1 social proof chip rendered when stats exist; "Similar nearby" rail rendered when ≥2 candidates.
Gate auth-required paths with the same `gotoOrSkip()` helper used in sibling specs.

## Technical Details

- All UI work in `src/components/sessions/VenuePickerSheet.tsx` (specifically the `WebConfirmForm` subview + a small `SimilarNearby` helper component co-located in the same file). No business-logic / server-fn changes.
- Reuse: `SmartImage`, `VenueBadgeChip`, `VenueSocialProof`, `VenueMeta`, `normalizeVenueMeta`, `formatDistance`, `rankedVenues` (already computed upstream).
- Error mapping helper:
  ```ts
  function humanizeSaveError(e: unknown): { title: string; hint: string } {
    const msg = (e as any)?.message?.toLowerCase() ?? "";
    if (msg.includes("network") || msg.includes("fetch")) return { title: "Connection lost", hint: "Check your internet and try again." };
    if (msg.includes("duplicate") || msg.includes("unique")) return { title: "Already in your venues", hint: "This venue is already saved — pick it from the list." };
    if (msg.includes("coord") || msg.includes("lat") || msg.includes("lng")) return { title: "Location looks off", hint: "Edit the address or drop a pin to fix the coordinates." };
    return { title: "Couldn't save venue", hint: "Try again, or edit the details and re-confirm." };
  }
  ```
- State: `const [saveError, setSaveError] = useState<unknown | null>(null);` cleared on each new Confirm tap and on selection change.
- Bump `public/version.json`.

## Out of Scope
- No DB migrations, no new server functions, no changes to discovery tabs or map.
- No new icons in `lucide-react` beyond ones already imported (`BadgeCheck`, `Flame`, `Users`, `Activity`, `Star`).
- No changes to motion policy — additions stay static-premium per project memory.
