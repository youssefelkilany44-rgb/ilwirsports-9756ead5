## Goal

Redesign `PremiumSessionCard` to combine the structural clarity of photo 1 with the energy of photo 2, and make the primary CTA route to the existing session detail page (photo 3) where the user submits a Request to Join. Keep the dark ILWIR aesthetic everywhere the card is used (Sessions list, Home carousel).

## Card layout (single dark variant)

Top row
- Sport medallion circle on the left (existing emoji + sport-motion animation, kept).
- Title line built like photo 1: `⚽ 5v5 FUTSAL  📅 Sat 16 May  ⏰ 8:45 PM` — emojis inline, 2-line clamp.
- Top-right cluster: capacity ratio chip `3/20` + a live "X left" pill (color-shifts: emerald when plenty, gold when ≤30%, rose when full → "Full"). Drives off the existing realtime `liveCount`.

Sub-header row
- Sport name + venue + start time on one muted line (photo 1 style).
- Host line below with crown when `is_host`.

Meta chips row (photo 1 bottom strip)
- Fee chip: `Free` or `RM 11.00` (gold accent when paid).
- Status chip: `Open` / `Almost full` / `Full` / `Live`.
- Tag chips: skill (`Casual`, `Intermediate`…), gender (`Men Only`, `Women Only`, hidden for `any`), plus first 1–2 `tags[]` entries.
- Right side: `3.0 km away ›` pill.

Prayer-break banner (photo 2)
- Conditional, sits above the progress + CTA when `prayer_break === true`.
- Computes Maghrib-ish copy from `start_at`: `🕌 Prayer break planned during this session`. (No new data — uses existing flag.)

Capacity progress + slots-left (photo 2)
- Existing animated progress bar, restyled thicker (h-1.5) with the gold gradient when ≥70% full.
- Right-aligned label: `2 Slots Left` in gold; switches to `Full — join waitlist` at capacity.

Primary CTA (photo 2 style, photo 3 destination)
- Full-width gold gradient button: `+ Join Session` (or `Request to Join` when private/club; `Join Waitlist` when full).
- Tapping CTA OR anywhere on the card navigates to `/sessions/$sessionId` (photo 3). No more inline join. Removes JoinPill states entirely from the card.
- Keeps `Start matching` as a small ghost pill in the action row alongside the expand chevron.

Expandable detail drawer
- Stays, with tap-safe stopPropagation. Used for description / extra tags / recurrence / prayer details without leaving the list.

## Detail page (photo 3) alignment

`src/routes/sessions.$sessionId.tsx` already exists and already renders the detail with a join action; no structural rewrite. Two small alignments only:
- Ensure the primary action label reads `Request to Join` (with `Join Waitlist` when full, `Cancel Request` when pending) so it matches the language now used on the card CTA.
- Ensure the cost subline `Join cost: MYR X per person` is shown under the button when `fee_cents > 0` (photo 3).

These are surface-level copy/conditional tweaks inside the existing detail screen — no new routes, no schema changes, no new server functions.

## Files touched

- `src/components/cards/PremiumSessionCard.tsx` — full layout rebuild as above. Removes `JoinPill`, `joinState`, `errorMsg`, `handleJoin`, and the `joinSession` import. CTA becomes a `Link`/`navigate` to detail. Keeps realtime subscription, expand drawer, sport motion, Start-matching pill.
- `src/routes/sessions.$sessionId.tsx` — copy + cost subline tweaks only.
- `src/test/start-matching-cta.test.tsx` — keep; still asserts CTA filters since Start-matching pill is unchanged. Add one extra assertion: clicking the primary `Join Session` button navigates to `/sessions/$sessionId` with the right `sessionId`.

## Out of scope

- No light card variant.
- No new database fields, prayer-time API, or scheduling logic — `prayer_break` boolean drives the banner.
- No changes to home-feed data shape, Sessions list filters, or `listNearbySessions` server function.
- Sponsor tile, AI personalization, store redesign — separate scopes.

## Risks / edge cases

- Removing inline join means the optimistic-join cache update on the card disappears; the detail page is the single source of truth for joining (it already updates the same caches).
- Title line with three emojis must stay readable at 390px width — uses `truncate` on the date/time tail and a 2-line clamp on the title block.
- "X left" pill colors must be derived from the realtime `liveCount`, not the prop, to stay in sync as players join from other devices.
