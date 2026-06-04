## Gatekeeper impact check

**Frontend impact**
- Venue picker sheet CTA currently uses router navigation from inside a Radix Sheet.
- Fullscreen map route is `/sessions/new/pin` and already renders `VenueMapPicker`.
- Add clear loading/disabled state and a visible fallback message if the navigation promise fails.

**Backend/database/auth/storage/RLS impact**
- No database, auth, storage, or RLS changes required for this click/navigation fix.
- Existing pin confirmation still uses the existing venue save backend function; this plan does not change that flow.

**Affected files**
- `src/components/sessions/VenuePickerSheet.tsx`
- `e2e/venue-picker-premium-redesign.spec.ts` or the extended venue picker spec
- `e2e/_helpers/venue-picker-analytics.ts` if shared assertion coverage is needed
- `public/version.json`

**Affected routes**
- Source: `/sessions/new` Venue picker sheet
- Target: `/sessions/new/pin`

**Affected user journey**
- Open Create Session
- Open Venue picker
- Click “See” / “Drop a pin on the map”
- App must navigate to `/sessions/new/pin`
- Fullscreen map must appear
- If SPA navigation/chunk load fails, user sees a clear fallback and the app still hard-routes to `/sessions/new/pin`

## Implementation plan

1. **Make the CTA reliably navigable**
   - Add local navigation state to the Venue picker sheet, e.g. `pinNavigating` and `pinNavigationError`.
   - Update `goToPinDrop()` to:
     - prevent duplicate clicks while navigation is already in progress,
     - write the existing handoff to `sessionStorage`,
     - track the normal open/click analytics event,
     - set the loading state immediately,
     - attempt `navigate({ to: "/sessions/new/pin" })`,
     - verify/fallback to `window.location.assign("/sessions/new/pin")` on thrown/rejected navigation.

2. **Add user-facing fallback + instrumentation**
   - If navigation throws/rejects, show an inline `role="alert"` message near the CTA such as “Map is taking longer than expected — opening the fullscreen map now.”
   - Track a dedicated failure event, e.g. `venues.drop_pin_navigation_failed`, with:
     - `target_route: "/sessions/new/pin"`
     - `error_name`
     - `error_message`
     - `sport_id`
     - `has_prefill`
   - Keep analytics fire-and-forget so it never blocks navigation.

3. **Improve the CTA state and hooks**
   - Keep the button discoverable by both current label and “See” language in tests.
   - Add/confirm stable hooks and accessibility:
     - `data-testid="venue-picker-drop-pin"`
     - `aria-label="See fullscreen map to drop a pin"` or equivalent
     - `aria-busy` while navigating
     - disabled only during the actual in-flight navigation, not permanently.
   - Change visible CTA copy during navigation to a loading state like “Opening map…” with a spinner.

4. **Add Gatekeeper E2E regression coverage**
   - Add a test that opens the Venue picker, clicks the “See” / drop-pin CTA, and asserts URL becomes `/sessions/new/pin` and the fullscreen map UI appears.
   - Add a test assertion that immediately after click the CTA exposes a loading/disabled state (`aria-busy`, disabled, and/or “Opening map…”), then navigation succeeds.
   - Add a failure-path E2E test by stubbing the client router failure path or forcing the injected navigation failure hook if practical, then assert:
     - fallback alert appears,
     - failure analytics event includes exact target route and error fields,
     - the app still attempts hard navigation to `/sessions/new/pin`.

5. **Validation**
   - Run the targeted venue picker Playwright spec only.
   - Verify the existing no-embedded-map assertions still pass.
   - Verify the fullscreen route renders `VenueMapPicker` after navigation.
   - Report what passed/failed, remaining risk, and rollback plan per Gatekeeper.