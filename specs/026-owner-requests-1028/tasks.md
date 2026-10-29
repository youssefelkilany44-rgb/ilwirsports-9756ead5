# Tasks — spec 026 (execution-grade; Phase B workers implement exactly this)

Format: `- [ ] T### [Lane] Action — files`. Each task lists **Test** (the ONE focused file to write first, red →
green, plus one negative control), **Skills** (read the SKILL.md before coding; list them in your SKILLS TABLE only
if you really read them), **Keep** (invariants), **Wrong** (tempting bad implementation), **Done when**.
Skill paths: repo skills under `.claude/skills/<name>/SKILL.md`; global skills under
`C:\Users\joo\.agents\skills\<name>\SKILL.md`. Expert personas are skills too (e.g. `wb-expert-code-review-expert`).

Priority order (owner, 2026-10-28): **N0 → N2 → N7/N6-store → N1 → N3 → N4 → N5 → N8 → N9**.
Never edit `src/routes/sessions.$sessionId.tsx` (SB-G/SB-H own it); if a task needs a prop wired there, write the
exact 1-line change into your lane status file for the coordinator.

## N0 — Sessions: lineup tap-to-pick for players who have not joined (P0)

- [x] T001 [N0] Let a signed-in, not-yet-joined player tap an open circle and reach the pick-and-join confirmation — `src/components/lineup/SessionLineupBlock.tsx` — done 2026-10-28 bf0fb513c: `canJoinAndPick` + join-mode picker wiring; `026-lineup-join-and-pick.test.tsx` 2/2 and the join suites 28/28.
  - Purpose: today `pickable = canPick && member && !mySpot` and `canPick` is documented "joined player only", so a
    player who has not joined sees the pitch in view mode and cannot tap a circle (owner O2).
  - Surface: add optional prop `canJoinAndPick?: boolean`; `pickable = (canPick || canJoinAndPick) && !!member && !member.mySpot`.
    No other behaviour change. Record for the coordinator: `sessions.$sessionId.tsx` passes
    `canJoinAndPick={signedIn && !isHost && !joined && joinsOpen}` and its existing `onPick` opens `PickSpotSheet` in `join` mode.
  - Keep: guests (signed out) never pick; hosts never pick; private guest view unchanged; paid sessions still go
    through `onJoinPaid` (PickSpotSheet already handles it).
  - Wrong: calling `joinAndClaimLineupSpot` from the block directly; showing pick mode to signed-out visitors.
  - Test: `src/test/026-lineup-join-and-pick.test.tsx` (render block with `canJoinAndPick`, assert "+" buttons are
    enabled and `onPick` fires with team/slot; negative control: signed-out/guest view shows no pick buttons).
  - Skills: `react-testing`, `tdd`, `better-accessibility`. Expert: `wb-expert-senior-developer`.
  - Done when: test green; coordinator wiring line recorded; 375 px check listed for Phase D.

## N2 — Discovery map: Mapbox with premium OSM fallback, pins, live location, directions (P0)

- [x] T020 [N2] Tile provider module with runtime fallback — `src/lib/map/tile-provider.ts` (new) — done 2026-10-28 bf0fb513c: `src/test/026-map-tile-provider.test.ts` 6/6 in the coordinator tree.
  - Mapbox raster: `https://api.mapbox.com/styles/v1/mapbox/dark-v11/tiles/512/{z}/{x}/{y}@2x?access_token=${import.meta.env.VITE_LOVABLE_CONNECTOR_MAPBOX_PUBLIC_TOKEN}`
    (`tileSize: 512, zoomOffset: -1`, attribution "© Mapbox © OpenStreetMap"). Fallback CARTO Dark Matter
    `https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png` (attribution "© OpenStreetMap contributors © CARTO").
    Export `createBaseLayer(L, opts)` that swaps to fallback after > 6 `tileerror` events in 5 s and reports which provider is active.
  - Keep: token only from `import.meta.env`; never log it. No new npm dependency.
  - Test: `src/test/026-map-tile-provider.test.ts` (token present → mapbox url; absent → carto; error burst → swap; negative: 3 errors no swap).
  - Skills: `search-first`, `react-patterns`. Done when: test green.
- [x] T021 [N2] Use the provider in all maps — `src/routes/sessions.map.tsx`, `src/components/sessions/PremiumSessionMap.tsx`, `src/components/sessions/VenueLiveMapCard.tsx` — done 2026-10-28 bf0fb513c: `src/test/026-map-provider-adoption.test.ts` green in the coordinator tree.
  - Test: `src/test/026-map-provider-adoption.test.ts` (static: none of the 3 files contains a raw `tile.openstreetmap.org` URL; each imports `createBaseLayer`).
  - Skills: `react-patterns`. Done when: green.
- [x] T022 [N2] Branded pins, cluster bubbles, selected state — `src/lib/map/pins.ts` (new), map CSS block appended to `src/styles.css` (`/* map-026 */` section only) — done 2026-10-28 bf0fb513c: `src/test/026-map-pins.test.ts` green in the coordinator tree.
  - Pins: `L.divIcon` with sport glyph, emerald core + gold ring for joined/hosted, ≥ 44 px hit area, selected = scale + glow
    (`motion-safe`). Clusters: `iconCreateFunction` rendering count in a dark glass bubble.
  - Test: `src/test/026-map-pins.test.ts` (icon html contains aria-label with session title; selected class toggles; cluster count rendered).
  - Skills: `impeccable`, `better-ui`, `better-colors`, `emil-design-eng`. Expert: `design-ui-designer` (global). Done when: green.
- [x] T023 [N2] Chip and sheet contrast — `src/routes/sessions.map.tsx` — done 2026-10-28 bf0fb513c: `src/test/026-map-chip-contrast.test.tsx` 4/4; ratios pearl/onyx 18.13:1, onyx/emerald 10.31:1.
  - Chips: solid dark surface + 1 px border, text ≥ 4.5:1, active chip emerald fill; sheet shows real `listNearbySessions` rows or the existing honest empty state.
  - Test: `src/test/026-map-chip-contrast.test.tsx` (render chips; assert class tokens from the contrast-safe set; empty state copy present when no rows).
  - Skills: `better-colors`, `better-accessibility`, `apple-design`. Done when: green.
- [x] T024 [N2] Live location dot with accuracy ring — `src/lib/map/use-live-location.ts` (new), consumers in T021 files — done 2026-10-28 bf0fb513c: `src/test/026-live-location.test.ts` 6/6 (hook only; the dot is not rendered yet).
  - `watchPosition` with states `idle|prompt|granted|denied|unavailable`; pulsing dot (`motion-safe`), accuracy circle; "Enable location" CTA on denied. Client-only; never sent to the server.
  - Test: `src/test/026-live-location.test.ts` (mock geolocation: granted updates coords; denied state; cleanup calls `clearWatch`).
  - Skills: `react-patterns`, `better-accessibility`. Done when: green.
- [x] T025 [N2] Directions server function via Mapbox connector gateway — `src/lib/map-directions.functions.ts` (new) — done 2026-10-28 bf0fb513c: `src/test/026-map-directions.test.ts` 8/8 and the guardrail suite 10/10.
  - `createServerFn` POST, input `{from:{lat,lng}, to:{lat,lng}, profile:"driving"|"walking"}` (zod, bounds-checked);
    calls `https://connector-gateway.lovable.dev/mapbox/directions/v5/mapbox/{profile}/{lng,lat;lng,lat}?geometries=geojson&overview=full`
    with headers exactly like `src/lib/geocode.server.ts` (`Authorization: Bearer LOVABLE_API_KEY`, `X-Connection-Api-Key`).
    Returns `{ok:true, coords, durationS, distanceM}` or `{ok:false, code:"not_configured"|"no_route"|"upstream"}`. 6 s timeout.
  - Keep: server-only file imported lazily (`await import`) from client handlers; never a fake straight line as a "route".
  - Wrong: calling Mapbox from the browser with the secret; importing a `.server` module at module top of a client file.
  - Test: `src/test/026-map-directions.test.ts` (mock fetch: ok path parses geometry; missing env → not_configured; 500 → upstream).
  - Skills: `security-review`, `api-design`. Expert: `engineering-backend-architect` (global). Done when: green + guardrail test green.
- [x] T026 [N2] Animated route and ETA chip — `src/lib/map/route-layer.ts` (new), consumers in T021 files — done 2026-10-28: `routePolyline` + `routeLineStyle` + CSS; `VenueLiveMapCard` now calls `getMapDirections` and draws the real road, showing a drive time only when one exists. `026-route-layer.test.ts` 12/12 + `026-map-route-adoption.test.ts` 4/4, negative control restored byte-identically.
  - Draw-on polyline (`stroke-dasharray/dashoffset` transition), ETA chip moving along the route, "Open in Google Maps" + "Waze" buttons
    (existing `buildVenueDirectionsUrl`). `prefers-reduced-motion` → static line.
  - Test: `src/test/026-route-layer.test.ts` (reduced motion → no transition class; external links built from venue coords).
  - Skills: `motion-ui`, `emil-design-eng`, `make-interfaces-feel-better`. Done when: green.
- [ ] T027 [N2] OWNER-ASSIST (Mapbox only): confirm the Lovable Mapbox connection has a **public** token (`pk.`) so `VITE_LOVABLE_CONNECTOR_MAPBOX_PUBLIC_TOKEN` exists in the build, and a **secret** token for directions. Ask the Lovable bot ONLY this Mapbox question if the owner allows a message; otherwise ask the owner. Record the answer in `docs/agentic/bus/pc-lanes/PHASE_STATE.md`.

## N7 — Store: zero errors, no dead buttons (P1)

- [x] T070 [N7] Click-path audit of every store route — read-only; output `specs/026-owner-requests-1028/store-click-path-audit.md` — done 2026-10-28: 10 routes inventoried, 0 dead handlers, 2 non-blocking honesty findings (T071, T072).
  - Routes: store home, product, bag/cart, checkout, checkout success, orders/order detail, library, rewards/boosts, wishlist, membership checkout, guest checkout.
    For every button/link: handler exists, loading/disabled/error/success states, no `onClick={() => {}}`, no dead `href="#"`.
  - Skills: `click-path-audit` (global), `testing-reality-checker`. Expert: `wb-expert-code-review-expert`.
  - Done when: findings table with file:line and severity; each finding appended below as T071+ fix tasks (one per finding).
- [x] T071 [N7] `/wishlist` shows a failed read as an error with retry, never as an empty wishlist — done 2026-10-28: `src/routes/_authenticated/wishlist.tsx`, `src/test/026-store-fix-1.test.tsx` 3/3, negative control restored byte-identically.
- [x] T072 [N7] `/rewards` keeps stale numbers with no indication when a refetch fails — done 2026-10-28: `RewardsLoadError` banner with `stale` copy + retry, wired on `isError`/`refetch`; `src/test/026-store-fix-2.test.tsx` 5/5, negative control restored byte-identically.
- [ ] T071+ [N7] One fix task per audit finding (appended by T070). Each: focused test in `src/test/026-store-fix-<n>.test.tsx`. HitPay stays sandbox; money paths need `security-review` and coordinator line-by-line review. — standing template, deliberately left open: it is the row shape for findings T070's audit has not produced yet, not a deliverable in itself. The two findings filed so far are closed above (T071 wishlist error state, T072 rewards stale banner). It closes when the audit is exhausted, not when one fix lands.

## N6 — MCP: 24/7 health, store tool error contract, photos (P1 store part first)

- [x] T062 [N6] Store MCP error contract — `src/lib/mcp/tools/store-*.ts` (wrap only), helper `_safe-store-error.ts`
  - Test: `src/test/026-mcp-store-error-contract.test.ts` (static scan: every `store-*.ts` tool handler routes thrown errors through `_safe-store-error`; one runtime case returns `[code] message — hint`). — done 2026-10-28: 5/5; every store tool that catches routes through `safeStoreToolError` or the local `safeDatabaseError`, and no tool returns a raw `error.message`.
  - Skills: `mcp-server-patterns`, `agent-mcp-builder` (global). Done when: green.
- [x] T063 [N6] Product photos through MCP — `src/lib/mcp/tools/store-manage-product-media.ts`, `attach-product-media-with-confirmation.ts`
  - Verify attach/replace by public image URL rehosts to Supabase Storage as WebP per `ilwir-product-media-standard`; add the missing path only if absent. Preview → confirm token (S013/S015 decisions).
  - Test: `src/test/026-mcp-product-photo.test.ts` (mock storage: URL → WebP upload → media row; refusal without confirm token). — done 2026-10-28: the path already existed (`rehostImage` → `brandImageAssetForStore` → `products/*.webp`, confirm-only). Pinned 4/4.
  - Skills: `ilwir-product-media-standard`, `ilwir-product-importer`, `security-review`. Done when: green.
- [x] T060 [N6] Assistant connection health + reconnect guidance — `src/routes/settings.account.connections.tsx`, `src/lib/assistant-status.ts`
  - States connected / expired / never, with plain reconnect steps ("Open ChatGPT/Claude → Connectors → ILWIR → Reconnect; finish within 2 minutes so the app's callback is still listening").
  - Test: `src/test/026-assistant-health.test.tsx`. Skills: `better-writing`, `react-testing`. Done when: green. — done 2026-10-28: `expired` is evidence-only (server reports the latest call's `error_code`, or the last success is older than the same 30-day window `calls30d` uses); `AssistantReconnectSteps` shared by /connect and Settings; 8/8 green, 4 negative controls red then byte-identical restore, `tsc` clean.
- [x] T061 [N6] Document OAuth/session lifetimes — `docs/agentic/bus/MCP_D9_SMOKE.md` §Lifetimes (read Supabase Auth docs for refresh-token rotation/reuse interval and session inactivity; read-only check of current settings is OWNER/dashboard). Skills: `documentation-lookup`, `study-first`. — done 2026-10-28: `docs/agentic/bus/MCP_D9_SMOKE.md` §Lifetimes (1 h JWT default, one-shot refresh tokens, 10 s reuse interval, reuse outside it revokes the session, time-box/inactivity are Pro and off by default, 24 h cleanup) plus the owner dashboard checklist marked UNVERIFIED.
- [x] T064 [N6] MCP D9 smoke list — `docs/agentic/bus/MCP_D9_SMOKE.md` (every tool in `src/lib/mcp/index.ts`: one call, expected result, role). Skills: `mcp-server-patterns`. — done 2026-10-28: 150 rows generated from the registration surface by `scripts/mcp-d9-smoke-list.mjs` (role 41 Admin / 55 Staff / 19 Host / 35 User), with `--check` for staleness and a hard failure on an orphan tool file. 161 files = 150 tools + 11 `_*.ts` helpers; 0 orphans.

## N1 — Clubs: policy toggle and club→team→league (P3, small)

- [x] T010 [N1] Gate the club CTAs — `src/components/clubs/detail/Competitions.tsx` — done 2026-10-29 aec913a72: `src/test/026-club-cta-policy.test.tsx` 8/8. Flag OFF hides all seven create testids from a club owner; staff bypass shows them; the "Enter a league" action stays. Note: `useStaffPermissions()` never exposed `isStaff`, so the staff signal comes from `useStaffLens()` (same cached read, same server check).
  - `const flagOn = useFeatureFlag("clubs_may_create_leagues").enabled`; `isIlwirStaff` from `useStaffPermissions()` (ILWIR roles, NOT club roles; fall back to `useIsAdmin()`).
    Show "Launch a league" and "Run a tournament" only when `isAdmin && (flagOn || isIlwirStaff)`; otherwise show the "Enter a league" path.
  - Test: `src/test/026-club-cta-policy.test.tsx` (4 cases: flag off/on × club admin/staff; negative control: flag off + club admin → neither CTA).
  - Skills: `react-testing`, `tdd`. Done when: green.
- [x] T011 [N1] Server gate for club-scoped tournament create — `src/lib/tournaments.functions.ts` + `src/lib/tournaments/club-tournament-create.ts` (new) — done 2026-10-29 aec913a72: `src/test/026-tournament-create-gate.test.ts` 7/7. The gate runs inside `if (data.club_id)` before any `.from("tournaments")`; deleting the block turns 4 tests red.
  - Mirror LG-2 (`src/lib/leagues/club-league-create.ts`): club-scoped create refused when flag OFF and actor is not ILWIR staff, fixed message.
  - Test: `src/test/026-tournament-create-gate.test.ts`. Skills: `security-review`. Done when: green.
- [x] T012 [N1] Regression pin for the honours read (fixed live 2026-10-28) — `src/test/026-club-honours-grant.test.ts` (static: migration `20261028090100` grants SELECT to anon+authenticated; `getClubDetail` reads `club_honours`). Done when: green. — done 2026-10-29 aec913a72: 6/6.
- [x] T013 [N1] Club → team → league explainer — `Competitions.tsx` copy + `src/lib/i18n/domains/clubs*.ts` (7 locales) — done 2026-10-29 aec913a72: `clubs.competitions.flowTitle` / `.flowBody` in en/ms/ar/id/tr/ur/fr, none carrying the English string; pinned in `026-club-cta-policy.test.tsx`.
  - Two-line explainer on the "Enter a league" card: "Your club creates a team. The team enters an ILWIR league." Test: i18n key parity test. Skills: `better-writing`, `engineering-i18n-engineer`.

## N3 — Ask ILWIR: live chat feel + guides (P3)

- [x] T030 [N3] Harvest PRD 11 / PIP 11 leftovers — done 2026-10-29 `w-ms-1028`: 8 rows written (T038, T039, T043–T048) under "T030 harvest" below. Each was verified against the working tree before it was written, and three PIP items are deliberately **not** listed as unbuilt: PIP 3.4's voice/locale half is already covered by T033 + `ask-ilwir-effective-locale.test.ts` (only its geolocation half remains, and there is no geolocation call anywhere in `src/lib/ask-ilwir` or `src/components/ask-ilwir` — `find_mosque` is a walkthrough id, not a location action, so there is nothing to guard yet); PIP 0.2 is a baseline inventory note, not a work item; and `ai_coach_snapshots` already exists as a real table, which is why T044 can read it without a migration. — read `specs/021-trust-admin-mcp-closure/prds-v2/11-chats-notifications.md` and `pips/11-chats-notifications.md`; list every unbuilt Ask ILWIR item as T038+ rows below with file + test. No code. Skills: `spec-converge`.
- [x] T031 [N3] Message list never hides messages — done 2026-10-29 `w-ms-1028`: `src/test/026-ask-message-list.test.tsx` 5 → 10, all green. `AskMessageList.tsx` now owns its scroll region (`data-testid="ask-thread-scroll"`, `min-h-0 flex-1 overflow-y-auto`, `aria-live="polite"` + `aria-relevant="additions text"`), keeps a `nearBottomRef` measured at `NEAR_BOTTOM_PX = 48`, auto-scrolls only when the reader is already at the bottom, and otherwise raises a `ask-new-messages` pill that clears on scroll-to-bottom. The pill's body lost its competing `overflow-y-auto`, so there is exactly one scroll container. New `ask.pill.newMessages` key in all 7 locales. Negative control: raising `NEAR_BOTTOM_PX` to 100000 makes the "offers a way back instead of yanking the view" test fail (`scrollIntoView` called 1 time when it must not be), then the file was restored byte-identical and re-run green. — `src/components/ask-ilwir/AskMessageList.tsx`, `src/components/ask-ilwir/FloatingAskPill.tsx`
  - Flex column: header, chips row (collapses to one horizontal scroll row after first message), scroll container (`min-h-0 flex-1 overflow-y-auto`), sticky composer.
    Auto-scroll on new message when near bottom; "New messages" pill when scrolled up; `aria-live="polite"`.
  - Test: `src/test/026-ask-message-list.test.tsx` (20 messages → last in view; scrolled up → pill; negative: chips row hidden doesn't remove messages).
  - Skills: `impeccable`, `better-layout`, `react-testing`, `better-accessibility`. Expert: `design-ux-architect`. Done when: green; existing `src/test/*ask*` suites green.
- [x] T032 [N3] Typing indicator + timestamps — done 2026-10-29 `w-ms-1028`: `src/test/026-ask-typing-timestamps.test.tsx` 3/3. Every row carries `<time dateTime={iso}>` with the locale clock as its visible text, placed as a sibling of the bubble `<p>` so a screen reader announces the message and the time as separate nodes rather than one run-on sentence. `AskTypingIndicator` renders `role="status"`, an `sr-only` label, `aria-hidden` decorative dots, and `motion-reduce:animate-none` so nothing pulses under reduced motion. — `src/components/ask-ilwir/AskTypingIndicator.tsx` (new), `src/components/ask-ilwir/AskMessageList.tsx`
- [x] T033 [N3] Curated voice picker — done 2026-10-29 `w-ms-1028`: `src/test/026-ask-voice-picker.test.tsx` 16/16; `ask-ilwir-voice-locale` + `ask-ilwir-effective-locale` still 22/22 after `pickBestVoice` was re-pointed at the new ranker. `rankVoices(voices, locale, limit=5)` orders by language tier (exact BCP-47 → documented regional fallbacks → bare base), then voice quality by name (`Natural` 30 / `Online` 20 / `Premium|Enhanced|Neural` 10 / browser `default` 5), then the browser's own order so an unchanged device never reshuffles. Voices sharing no language with the locale are **dropped, not ranked last**. `pickBestVoice` is now `rankVoices(...,1)[0]`, so the default selection and the visible shortlist can never disagree. New `AskVoicePicker.tsx`: native radios in a labelled `<fieldset>` (44px rows, full keyboard support), "More voices" disclosure with a `type="search"` filter over name **and** language tag, honest `ask-voice-none` / `ask-voice-no-matches` / `ask-voice-unsupported` notes. Wired into the pill, replacing the old `<select>` that listed every `^en` voice and its duplicate unsupported note; the pill no longer computes `usableVoices` itself. New key `ask.voice.noMatches` in all 7 locales. Negative control: making voice quality outrank the locale tier turns exactly one test red (the en-MY-plain-beats-en-US-Natural case). `floating-ask-pill.test.tsx` keeps its 4 pre-existing failures (proved at HEAD before this change); no new ones. — `src/components/ask-ilwir/AskVoicePicker.tsx` (new), `src/lib/ask-ilwir/voice-locale.ts`
  - Default: best 1–5 voices for the active locale (prefer "Natural"/"Online" matching locale), "More voices" opens a searchable list; persisted; unsupported → honest note.
  - Test: `src/test/026-ask-voice-picker.test.tsx` (mock 60 voices → ≤ 5 defaults for en-MY/en-GB; search filters). Skills: `better-ui`, `better-accessibility`.
- [x] T034 [N3] Small talk + never dead-end — done 2026-10-29 `w-ms-1028`: `src/test/026-ask-small-talk.test.ts` 6/6. Intents live in `src/lib/ask-ilwir/intent.ts` (`classifyAsk`) — NOT `registry.server.ts`, which is an action registry, not a classifier. `greeting`/`thanks`/`help`/`unknown` all return `NEVER_DEAD_END_CHIPS` (3 chips, localised label + canonical English prompt so a translated chip still classifies), while `action`/`tour`/`checkin` return `[]` because those replies already carry data. The pill maps the chips into the list's `suggestions`, which render as buttons that send `chip.prompt`. — `src/lib/ask-ilwir/reply-chips.ts`, `src/components/ask-ilwir/FloatingAskPill.tsx`
  - Greeting/small-talk intent returns a warm grounded line + 3 suggestion chips (Find a session · My profile · How check-in works); unknown → same chips + "Ask me about sessions, clubs, store, Deen".
  - Test: `src/test/026-ask-small-talk.test.ts` ("how is everything" → non-empty reply + 3 chips). Skills: `better-writing`, `brand-voice`.
- [x] T035 [N3] Guides surfaced — done 2026-10-29 `w-ms-1028`: `src/test/026-ask-guides.test.tsx` 4/4. `guide-cards.ts` picks three of the existing walks (`join_session`, `check_in_qr`, `create_session`) through `getGuide(id, locale)` and drops unknown ids rather than faking a card; the pill passes them to the list's empty-state `footer` as links to each guide's real destination. Verified the destinations resolve: `_tabs.deen.tsx` / `_tabs.store.tsx` are pathless-layout files whose `fullPath` is `/deen` / `/store`, so `to="/_tabs/deen"` matches the route id and navigates to `/deen` — not a 404. Three cards, not four: a fourth pushes the composer off a 375 px screen. — `src/lib/ask-ilwir/guide-cards.ts`, `src/components/ask-ilwir/FloatingAskPill.tsx`
- [x] T036 [N3] i18n for all new Ask copy (7 locales, RTL) — done 2026-10-29 `w-ms-1028`: `src/test/026-ask-i18n-parity.test.ts` 5/5, plus the 6-key subset already inside `026-ask-small-talk.test.ts`. 13 keys × 7 locales in `src/lib/i18n/domains/ask.ts`. The dedicated file exists because `i18n-domain-files-structure.test.ts` cannot catch this: the resolver builds each locale as `{ ...en, ...overrides }`, so a forgotten key silently renders English and still satisfies "exactly the English key set". The parity test checks missing **and** extra keys, blank values, values still equal to English, and that ar/ur contain Arabic-script characters. Negative control: deleting the `ms` `ask.voice.noMatches` line fails with `ms: missing ask.voice.noMatches`, then the file was restored byte-identical. — `src/lib/i18n/domains/ask.ts`

### T030 harvest — unbuilt Ask ILWIR items (from PRD 11 / PIP 11, verified against source on 2026-10-29)

Every row below was checked against the working tree, not against the PRD's own claim. T040–T042 are already used by N4, so the harvest continues at T043.

- [x] T038 [N3] Ask-open deep link (MSG-FR-10 / ORL D2) — done 2026-10-29 `w-ms-1028`: `src/test/026-ask-open-deeplink.test.tsx` 7/7.
  - `src/lib/ask-ilwir/deep-link.ts` (new) owns the rule: `parseAskDeepLink("?chat=open")` opens, `?chat=closed`, absent, `OPEN` and `banana` all leave the sheet shut. The pill reads it once after hydration, so a **cold** load of `/ask-ilwir?chat=open` renders the thread with no click.
  - `src/routes/ask-ilwir.tsx` now has `validateSearch`. It returns **optional** keys (`{ chat?, setup? }`) — a validator that returns required keys makes the router demand `search` on every `<Link to="/ask-ilwir">`, which tsc caught at `deep.walkthrough.$id.tsx:174` before it shipped. Junk values are dropped, never an error, because this page is public.
  - `?setup=assistant` scrolls `#assistant-setup` (the connection shell) into view and focuses it.
  - Negative controls: the pill's `setOpen(true)` replaced by `void 0` → 1 red; `params.get("chat") === "open"` replaced by `params.has("chat")` → 2 red. Both restored, 7/7.
  - Lint note: the pill and the route each carry the same number of eslint findings as at HEAD (23 and 1); none of them fall inside the blocks added here.

- [ ] T039 [N3] One connect-guide model (MSG-FR-11 / ORL D4) — **next code batch, not blocked.** Extracting the model touches two live routes and the row's own test needs both to render the same step ids; it was not started in this window so that the security rows (T043–T046) landed with full negative controls. `src/lib/ask-ilwir/connect-guide.ts` does not exist; `/connect` and `/ask-ilwir/connect` are two separate surfaces with their own step copy.
  - Extract the step model (platform → copy/manual fallback → external browser → consent/read/revoke state) into one module both routes render. Guidance must admit an unsupported plan rather than promising a permanent menu path.
  - Test: `src/test/026-connect-guide-parity.test.ts` — both routes render the same step ids in the same order; a failed consent read shows the manual fallback, never a "connected" badge. Owner gate: the *real* connector consent/revoke test needs the owner's scope approval; the model itself does not.
- [x] T043 [N3] Ask action state: cancel and retry, no fake timer (MSG-FR-08 / ORL C1) — done 2026-10-29 `w-ms-1028`: `src/test/026-ask-action-state.test.tsx` 6/6.
  - `send` now creates an `AbortController` per request and races the server call against an abort promise. **The race is the whole point:** awaiting a promise that ignores the signal leaves `pending` true forever, which is exactly the "only waited out" behaviour the row describes. Cancel rejects the race, `finally` clears `pending`, and no assistant bubble is appended — a cancelled request has no answer.
  - Failure sets the error note to `ask.pill.actionFailed` and a Retry control that re-runs the *same* action with `{ retry: true }` (the player's message is not appended twice). `signal` is passed to `runAskActionFn`, so the fetch is really aborted, not just ignored.
  - Removed the fabricated failure bubble: a rejected action used to append "Something went wrong reaching ILWIR" as an assistant message. It is now an alert with a retry, never a message that looks like a reply.
  - Three new keys (`ask.pill.cancel`, `ask.pill.retry`, `ask.pill.actionFailed`) in all 7 locales; `026-ask-i18n-parity` stays green.
  - Negative controls: `aborted` replaced by a never-settling promise → the cancel test fails (pending never clears); Retry's handler replaced by `void 0` → the retry test fails. Both restored byte-identical, 6/6.
  - Test note: the pill needs `LocaleStoreProvider`, so the suite renders through `renderInLocale`. The 4 long-standing failures in `floating-ask-pill.test.tsx` are that same missing provider, not this change.

- [x] T044 [N3] Self-only sporting snapshot read (MSG-FR-09 / ORL C2) — done 2026-10-29 `w-ms-1028`: `026-companion-snapshot.test.ts` 18/18 + `026-companion-snapshot-note.test.tsx` 6/6.
  - `src/lib/companion-snapshot.ts` is the only reader of `ai_coach_snapshots`. Two layers stop a forged actor: `SNAPSHOT_INPUT_SCHEMA` is **empty and strict**, so a request carrying `user_id` is a 400 at the validator and the field cannot even be expressed; `resolveActorId` is the second layer and refuses a mismatched id loudly rather than ignoring it. `readOwnSnapshot` issues no query at all without an actor.
  - Payload allowlist of 7 training keys (`headline`, `summary`, `focus`, `next_action`, `streak_days`, `sessions_last_30d`, `xp_last_30d`) — no identity, contact or worship field. A planted `user_id` inside `payload` is dropped.
  - Four honest states, all renderable: `none`, `ok`, `stale` (with `ageDays`), `malformed` (with a reason). `parseSnapshotRow` is total, so a bad row can never blank the card.
  - `src/lib/companion.functions.ts` takes **no input** and reads `context.userId`. `CompanionSnapshotNote` renders the strip on `ReminderCompanionCard`, keyed by `user?.id` with `enabled` gating (T046's rule).
  - Negative controls: actor comparison disabled → 2 red; allowlist replaced by `Object.assign` → 3 red; stale branch disabled → 1 red. All restored byte-identical, 24/24.
  - **Owner gate still open:** *generation* needs the owner's provider and retention decision. The read is built; until a generator writes rows the card honestly says "No coaching snapshot yet".

- [x] T045 [N3] Worship telemetry boundary (MSG-FR-15 / PRD 12) — done 2026-10-29 `w-ms-1028`: `src/test/026-companion-worship-boundary.test.ts` 23/23.
  - New `src/lib/privacy/worship-boundary.ts` is the one boundary both emitters share: `isWorshipPath` matches on a **segment** boundary (so `/deen` and `/deen/prayer` match, `/deenx` and `/sessions/deen` do not), `redactRoute` returns `null` for a worship path, `stripWorshipFields` deep-copies while dropping worship-shaped keys, and `worshipSafeDetails` applies the rule that matters — **on a worship surface the entire detail is dropped**, because key filtering cannot see a worship value behind a generic key (`mode: "deen"`).
  - `logCompanion` (`FloatingAskPill.tsx:137-158`) and `reportWalkthroughEvent` (`walkthrough-telemetry.ts:44-71`) both go through it. Non-worship routes keep their route and their detail unchanged, so diagnostics are not weakened.
  - Negative controls: `redactRoute` made a pass-through → 3 red (both emitters plus the unit case); `stripWorshipFields` made a no-op → 2 red. Both reverted byte-identical, 23/23.
  - NOT changed: `HIDDEN_PREFIXES` still does not include `/deen`, so the pill stays available on Deen. That is deliberate — the pill is how a player reaches prayer times; the leak was the telemetry, not the entry point.

- [x] T046 [N3] Connect status scoped to the actor (MSG-FR-11 / PIP 2.3) — done 2026-10-29 `w-ms-1028`: `026-connect-status-scope.test.ts` 8/8 + `026-connect-status-signout-wiring.test.ts` 2/2.
  - **Both halves.** `settings.account.connections.tsx:180` now keys `["mcp","assistant-status",userId]` with `enabled: !!userId`, matching what `connect.tsx:92` already did. And `src/lib/query-client-registry.ts` (new) lets `auth-boot.ts:273-279` empty the cache on `SIGNED_OUT` — the systemic fix, so any other user-scoped key that forgets the actor cannot serve the previous account either.
  - The registry exists because `auth-boot.ts` must not import React Query (it boots before a router exists) and `router.tsx` owns the client. The router registers; auth-boot resets; neither imports the other.
  - **A first attempt was a weak test and the negative control proved it.** `026-connect-status-scope` calls the reset directly, so it stayed green with the call commented out of `auth-boot.ts`. Added `026-connect-status-signout-wiring.test.ts`, which drives the real `onAuthStateChange` callback with a mocked supabase client — commenting the call out now fails it with `expected [ 2 ] to have a length of +0`.
  - Second negative control: unscope the route key → the source scanner reports `settings.account.connections.tsx:180`. Third: the scanner's own Windows path filter was wrong at first (`/test/` never matches `	est\`), which made it scan the test file containing the planted literal — the same class of bug as a grep with the wrong separator. Fixed to split on both separators.
  - Not changed: `connect.tsx` was already correct.

- [ ] T047 [N3] Role-scoped task recipes (MSG-FR-12 / ORL K1) — **next code batch, not blocked.** `listActions(staff)` already filters, so the remaining work is the display grouping plus a server-side refusal test; deferred for the same reason as T039. — `src/lib/ask-ilwir/registry.server.ts` exposes one flat action list (`join_session`, `leave_session`, `update_profile_contact`, `start_walkthrough`, three store actions, `find_sessions`, `my_profile_summary`); there is no separate player/staff recipe surface.
  - Group the recipes by role for display only. Execution must keep its own authorization — a visible guide is never permission.
  - Test: `src/test/026-role-recipes.test.ts` — a free player sees own-account recipes and no staff mutation; a staff mutation from the player surface is refused server-side, not merely hidden. Owner gate: none for the grouping; the store mutation itself is already gated.
- [ ] T048 [N3] Phase D evidence for M14–M19 (PIP 4.1 slice) — **BLOCKED (owner-gated):** needs an owner-approved deployment, a build that reports a real SHA, and the QA accounts. Measured 2026-10-29: `/version.json` serves `build: "unknown"` (`docs/agentic/DEPLOY_PROOF_2026-10-29.md`), so even the SHA line cannot be recorded until a deploy lands after the `bump-version.mjs` fix. Pro remains BLOCKED.
  - Capture the Ask/setup states at 375×812 and ≥1024, ar/ur RTL, keyboard and 200% zoom, with the build SHA recorded from `/version.json`. Owner gate: deployment + device/inbox access.
  - Test: `src/test/026-ask-evidence-manifest.test.ts` (manifest completeness) + the screenshots themselves.

## N4 — Staff home pulse (P3)

- [x] T040 [N4] Staff pulse server function — `src/lib/staff-pulse.functions.ts` (new) — done 2026-10-29 7f674501e: `src/test/026-staff-pulse.test.ts` 9/9. Role check before any read (0 `from:` calls for a non-staff caller); sections independent (visitors failing leaves the other three real); MYT day boundary pinned at 2026-10-28T16:00Z; error ids carry no contact data; row reads capped and flagged `truncated`.
  - Staff check (`has_role` admin/staff) before any read; service-role counts (`count: "exact", head: true`): signups today/2 d/7 d (MYT day boundary),
    distinct users in `client_errors` 2 d/7 d (+ ids for admin links, no contact data), visitors/active from `analytics_events` 7 d (738 rows live on
    2026-10-28 → tracked), needs-action counts (pending club join requests, open reports, payment checks). Each section independent `{ok, value}|{ok:false}`.
  - Test: `src/test/026-staff-pulse.test.ts` (non-staff refused before any read; one failing section does not fail others).
  - Skills: `security-review`, `postgres-patterns`. Expert: `engineering-database-optimizer`.
- [x] T041 [N4] Render in staff-lens diagnostics — `src/components/home/HomeFeedDiagnosticsPanel.tsx`. Test: `src/test/026-staff-pulse-panel.test.tsx` (loading/empty/error/"not tracked") — done 2026-10-29 7f674501e: 10/10. The panel now carries two levels: the pulse for any staff member with the lens on, the carousel probes behind `isAdmin`. Copy in all 7 locales via `STAFF_LENS_ROWS`. Skills: `dashboard-builder` (global), `better-ui`.
- [x] T042 [N4] Admin route sweep — CORRECTED 2026-10-29. The first pass (`3b0074fb8`) reported "only 3 routes lacked a branch", but its guard matched the bare word `error`, which `toast.error(...)` inside a mutation handler satisfies. Re-measured with a matcher that accepts only a real failure surface (`<StoreAdminSurfaceState>`, a route `errorComponent`, `isError`, a query's `.error`, or an error value used in a condition): **25 routes matched only a toast, and 8 of them had no error branch at all** — competitions queue, organizers, payouts, reports, roles, security findings, store preview, venues. All 8 now render `<StoreAdminSurfaceState>` with a working Retry; the component's `children` became optional so a route can keep its own loading/empty JSX. Evidence: `026-admin-routes-error-states.test.ts` 4 passed with the tight matcher; `022-c3-a-admin-nav-coverage` and `026-admin-nav-liveness` still green. The five `_authenticated/admin*` routes (debug-clubs, debug-serverfn, rpc-errors, sw-errors, uk-seo) sit outside the admin shell and have no menu entry; they are engineering diagnostics documented in `docs/agentic/ADMIN_URL_ONLY_ROUTES.md`, not owner-facing screens — adding them to `ADMIN_NAV_HIDDEN` is refused by `022-c3-a-admin-nav-coverage` because that map requires a `src/routes/admin*` file. — `src/test/026-admin-routes-error-states.test.ts`

## N5 — WhatsApp review link, code-ready, flag OFF (P3)

- [x] T050 [N5] Migration `supabase/migrations/20261028100000_whatsapp_opt_in_and_log.sql`
  - `whatsapp_preferences(user_id uuid pk references auth.users on delete cascade, opted_in bool not null default false, opted_in_at timestamptz)`; RLS: owner select/upsert own row.
    `whatsapp_message_log(id, kind text, session_id uuid, user_id uuid, status text, provider_message_id text, created_at)` service-role only; `prune_whatsapp_message_log()` deletes > 90 days.
    `SET lock_timeout='8s'`, idempotent, GRANTs explicit (learned 2026-10-28: policies without GRANTs fail). Never ALTER `session_participants`.
  - Test: `src/test/026-whatsapp-migration.pglite.test.ts`. Skills: `database-migrations`, `postgres-patterns`. Coordinator applies.
- [x] T051 [N5] Opt-in toggle in Settings (requires verified phone) — settings notifications route file. Test: `src/test/026-whatsapp-optin-ui.test.tsx`. Skills: `better-writing`, `better-accessibility`.
- [x] T052 [N5] Adapter + gateway + policy — `src/lib/whatsapp/adapter.server.ts`, `gateway.server.ts`, `policy.server.ts` (new)
  - Policy: flag `whatsapp_review_links` (feature flag, default OFF) AND connector env present AND opted in AND monthly sent < cap (default 950, env `WHATSAPP_MONTHLY_CAP`).
    Gateway returns `not_configured` until the owner links the connector (env names confirmed then).
  - Test: `src/test/026-whatsapp-policy.test.ts` (each gate blocks; cap reached → fallback reason). Skills: `security-review`, `api-connector-builder` (global).
- [x] T053 [N5] Hook into the review pipeline — one call in `src/lib/session-review/reminders.server.ts`; idempotent per (session, user) via log; non-WhatsApp users keep push + email.
  - Test: `src/test/026-whatsapp-review-dispatch.test.ts`. Skills: `tdd`.
- [x] T054 [N5] Receiver route — `src/routes/api/public/whatsapp/webhook.ts`: accept forwarded status/inbound, store status only, no raw payload/phone in logs. Test: `src/test/026-whatsapp-webhook.test.ts`. Skills: `security-review`.
- [x] T055 [N5] Host one-tap WhatsApp share card for the review link (existing share pattern, `src/test/whatsapp-share-*.test.ts` must stay green). Test: `src/test/026-review-share-card.test.tsx`. — done 28d0e8870
- [x] T056 [N5] Template spec doc — `specs/026-owner-requests-1028/whatsapp-template.md` (`session_review_request`, Utility, en + ms, variables {name},{session},{link}).
- [x] T050–T056 record (2026-10-28, lane N5, flag still OFF). Commits: T050 `474253fc2`, T051 `944cdd7d8`, T052 `a4d905e71`, T053 `8505ffbf8`, T054 `3a3a4cbdd`, T055 `28d0e8870`, T056 `d524d7e9f` (corrected `8505ffbf8`).
  - Built: `20261028100000_whatsapp_opt_in_and_log.sql` (consent + log, trigger-owned `opted_in_at`, unique retry triple, 90-day prune), `WhatsAppOptInRow` on Settings, `src/lib/whatsapp/{policy,gateway,adapter,review-dispatch,webhook}.server.ts`, the pipeline call, the receiver route, the share proof.
  - Evidence: PGlite 13/13 (unique index removed → red), happy-dom 9/9 (phone gate removed → red), policy 21 + dispatch 9 (opt-in gate and duplicate branch removed → red), webhook 12/12 (signature short-circuited → red), share 7/7 (`encodeURI` → red). Existing `023-review-reminders-claim` and the five `whatsapp-share-*` suites stay green.
  - NOT DONE: nothing is deployed, the migration is not applied, the flag is OFF, and no message has been sent. T057 (owner links the connector, submits the template) is still the gate; the env names in `gateway.server.ts` are provisional until then.
- [ ] T057 [N5] OWNER: link the WhatsApp Business connector to project `30f83fcd…` in Lovable, then submit/approve the template; then coordinator flips the flag in sandbox for one test send.

## N8 — Social commerce: TikTok Shop export, Meta catalog/Reels readiness (P1-adjacent, store)

- [ ] T080 [N8] "Export TikTok Shop template (.xlsx)" button in admin store products — owner-gated: the exporter must refuse a row when parcel weight/length/width/height is missing, and the product model has **no such fields anywhere** (`products`, `product_variants`, `metadata` — checked 2026-10-28). Shipping it now would add a button that always produces zero rows. Question for the owner: add parcel weight + dimensions to the product form (and where — product-level or per variant), or keep TikTok Shop as a manual seller-centre step? — `src/routes/admin.store.products*.tsx` (button only), `src/lib/store/tiktok-shop-export.ts` (new, pure), template asset `src/assets/tiktok-shop/batchupload_template_v5.0.2.xlsx` (copy of the owner's `C:\Users\joo\Downloads\Tiktoksellercenter_batchupload_20261024_template.xlsx`)
  - Fill the owner's template, not a new workbook: keep rows 1–5 (row 2 holds TikTok's `V5.0.2 create_product` config) and all hidden sheets; write data from row 6 into sheet `Template`
    using `fflate` (already a dependency) to unzip/zip and inline-string cells. Columns (row 1 keys): category (`Ball Sports/Football` or the matching Category-sheet value), brand
    `ILWIR SPORTS (7700129694745659144)` only if present in the Brand sheet, product_name ≤ 255, product_description, main_image + image_2..9 (public URLs, 3:4–4:3, ≤ 5 MB),
    property_name_1 `Size` + property_value_1 per variant row, parcel_weight/length/width/height from product data (refuse row if missing — never invent), price (MYR, no symbol), quantity (real stock), seller_sku.
    Physical active products only; digital/XP items excluded (TikTok Shop forbids them).
  - Test: `src/test/026-tiktok-shop-export.test.ts` (fixture product with 2 sizes → 2 rows, row 2 config untouched, digital product excluded, missing weight → row refused with reason).
  - Skills: `ilwir-product-media-standard`, `tdd`. Expert: `wb-expert-senior-developer`. Done when: green; downloaded file opens with TikTok headers intact.
- [x] T081 [N8] Meta catalog + Reels readiness card — `src/routes/admin.connectors.tsx` (card only)
  - Facts to show (VERIFY each on Meta's own pages before writing copy; cite in the PR): product tags in posts/Reels need a Meta Shop, which requires a **supported country**;
    a secondary source (2026) states Malaysia is not supported, so Malaysian sellers use the **catalog** (our `/api/public/store-feed/meta.csv`) + **Meta Pixel** for
    Advantage+ catalog ads in Reels/Stories. Checklist: catalog fetching the feed daily, pixel present, pixel `content_ids` equal feed `id`s, domain verified.
  - Test: `src/test/026-meta-pixel-feed-ids.test.ts` (ids emitted by `src/lib/commerce-events.ts` for a product equal the `id` column the meta feed writes for that product).
  - Skills: `ads` (global), `seo`, `deep-research`. Done when: green; copy cites Meta URLs. — done 2026-10-28: the test found a real defect — the pixel sent the GA4 `items` key, which Meta does not read, so no event could be matched to a catalog product. `commerce-events.ts` now sends `content_ids`/`contents`/`content_type` alongside the unchanged GA4 payload. `026-meta-pixel-feed-ids.test.ts` 7/7, 1 NC; card `MetaCatalogReadinessCard` mounted on `/admin/connectors`, cites the pixel reference and the domain-verification page, and states that Shop eligibility for Malaysia is **not claimed** (the country list was not readable).
- [x] T082 [N8] Channel matrix doc — `specs/026-owner-requests-1028/social-commerce-channels.md`: Google Merchant (live feed), Meta catalog ads, TikTok Ads catalog (live feed) vs TikTok Shop (xlsx, physical only),
  Shopee/Lazada (batch upload, parked), Pinterest catalog (CSV, could). Each: requirement, cost, what ILWIR already has, owner step. Skills: `deep-research`, `competitive-platform-analysis`. — done 2026-10-28: `specs/026-owner-requests-1028/social-commerce-channels.md`, seven channels. A **Verified** column marks exactly which rows rest on a page read today (Meta pixel parameters and domain verification) and which are our reading of the brief; no cost figure is quoted from a platform page, and Malaysia's Meta Shop eligibility is left unclaimed.

## N9 — HitPay sandbox/live switch: verify what exists (owner asked for the toggle + two inputs)

- [x] T090 [N9] Verify the existing admin HitPay panel (`src/components/admin/HitpaySettingsPanel.tsx` on `/admin/payments`, core `src/lib/hitpay-settings.server.ts`, migration `20261024100000` APPLIED live 2026-10-28; `hitpay_settings` has no row → mode still from `HITPAY_MODE` env = sandbox)
  - It already has: sandbox key + salt and live key + salt write-only inputs (last 4 shown), "GO LIVE" phrase, live connectivity probe, DB refusal without probe.
    Task: run `src/test/022-c2-hitpay-settings-core.test.ts` (must be green), add a UI test `src/test/026-hitpay-panel-ui.test.tsx` (two inputs per mode render as password fields; switch disabled until both live slots saved), and a Phase D checklist row.
  - Keep: HitPay stays SANDBOX — never press GO LIVE; never read or print a key. Skills: `hitpay`, `security-review`. Done when: both tests green. — done 2026-10-28: `022-c2-hitpay-settings-core.test.ts` 15/15 green; `src/test/026-hitpay-panel-ui.test.tsx` 4/4 (password fields, last-four only, disabled until `liveReady`, exact GO LIVE phrase) with 2 negative controls red then byte-identical restore; Phase D row **D4-07** added. No production change was needed — the panel already enforced all three rules.

## Coordinator-only rows
- [x] T100 Wire T001's prop in `sessions.$sessionId.tsx` after SB-G/SB-H integrate (1 line). — done 2026-10-29 `w-ms-1028`: verified in source at `src/routes/sessions.$sessionId.tsx:1739` — `canJoinAndPick={lineupJoinEligible && !pickOpen}`, so an eligible signed-in non-host opens the picker in join mode, a joined player keeps claim mode, and both pick props are gated on `!pickOpen`. Committed (the 2026-10-28 note said "SHA pending commit"; it is in the tree now and `tsc --noEmit` is clean).
- [ ] T101 Apply `20261028100000` after review (lock-timeout method), regenerate `src/integrations/supabase/types.ts`. — open: migration not applied; owner-gated release action
- [~] T102 Phase C gate for spec 026: tsc once, guardrail, review-diff, session-core-contract; then push. — GATE RUN 2026-10-29 @ 8a05c3f62: `tsc --noEmit` clean (8 GiB heap), guardrail tests 39/39, `review-diff` 0 blocking (1 pre-existing minor in session-qa-rule.test.ts), `verify-session-core-contract` 39 assertions PASS. **Push NOT done — owner-gated.**
