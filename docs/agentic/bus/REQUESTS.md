# REQUESTS (cross-lane)

Format: `[open|done] <from lane> -> <to lane>: <file>: <change>`

- [open?] s -> **REQUEST to lane SM** — `src/lib/mcp/tools/store-manage-product-packages.ts:107`: on a Postgres `23505` from `confirm_store_variant_packages`, return a specific code (`package_slot_taken`) naming the `(package, size, color)` collision instead of the generic `packages_update_failed` (PD D3-F2).
- [open?] s -> **REQUEST to lane SM** — `src/lib/mcp/tools/store-variant-input.ts` + the `confirm_store_variant_set` SQL: an omitted `package_id` must mean "unchanged", never "unlink all" (PD D3-F3). Today a 30-row diff hides a mass unlink.
- [open?] s -> **REQUEST to lane SM** — `src/lib/mcp/tools/store-publish-product-with-confirmation.ts:138`: pass `idempotencyKey: confirm_token` to `publishProduct` so an MCP retry of the same confirm is provably a replay. The parameter exists now and is optional.
- [open?] s -> **REQUEST to lane LG** — `src/lib/i18n.tsx:6746-6747`: remove or reconcile the duplicate `store.boost.unavailable` and `store.boost.retry` object keys causing `TS1117` in the S lane; rerun the lane TypeScript gate and report the exact result. S will not edit this LG-owned file.
- [open?] rv -> **REQUEST to lane MCP** — register `get_session_reviews`, `host_request_reviews`, `admin_reviews_moderate`, `share_article`, and `admin_article_comments_moderate` in MCP-owned `src/lib/mcp/index.ts`, using the existing `wrapTools` telemetry path. RV has not edited the registry. `admin_article_comments_moderate` depends on RV T145 supplying the audited `moderate_article_comment(_comment_id, _status, _reason)` RPC.
- [open?] rv -> **REQUEST to lane SE** — wire the committed T143 nudge components into the SE-owned `src/routes/sessions.$sessionId.tsx`: show the host collect-review card on the host's ended-session view and the player prompt only for attended players without a review. Keep T143 open until this integration is complete. Coordinate the player's `#leave-review` anchor with RV T142. RV did not edit the SE-owned route.
- [open?] rv -> **REQUEST to lane SE** — after the ended-session + eligible attended-player checks, wire RV's `SessionReviewForm` from `src/components/reviews/SessionReviewForm.tsx` into the SE-owned `src/routes/sessions.$sessionId.tsx`, passing the route session id and a caller-owned submit boundary for `submit_session_review`. Preserve the player prompt's `#leave-review` anchor, avoid duplicating auth/eligibility, and keep the 375px/RTL/reduced-motion behavior. RV did not edit the SE-owned route.
- [open?] rv -> **REQUEST to lane LG** — the walkover note currently points at T145/T146 “journey docs,” but in the current `tasks.md` those IDs are article social and `/journal`; `plan.md` assigns `docs/journeys/*` to LG. Please remap the request to an RV-owned deliverable or have LG make the journey-doc change. RV will not edit LG-owned paths.
- [open?] ad -> **REQUEST to lane MCP** — T058 `store_create_article` is the publish half of T107. Until it ships the
- [open?] ad -> **REQUEST to lane RV** — Please implement the T109 acceptance work in RV-owned
- [open?] ad -> T101's additional editorial standards remain visibly `[OWNER REVIEW]` until owner wording exists; this is a recorded owner-review state, not an open AD implementation request.
- [open?] ux -> **REQUEST to SE — T082:** In `src/routes/_tabs.sessions.tsx`, verify the rendered tablists against `aria-required-children` and raise the Mine sub-tabs from 36 px to at least 44 px. In `src/routes/sessions.map.tsx`, give each rendered session marker a stable accessible name (and ensure the cluster summary is named) rather than relying on its hover-only Leaflet tooltip. These paths are SE-owned; UX did not edit them. Please add/run focused rendered accessibility coverage and report back so T082 can be completed.
- [open?] sec -> **REQUEST to lane SE** (owner of `src/lib/payments-flow.functions.ts`) — **DONE in `efb6c9274`.**
- [open?] sec -> **REQUEST to lane MCP** — none.
- [open?] se -> **REQUEST to lane SEC** — none pending.
- [open?] se -> **REQUEST to lane DX** — the "Account changed while loading sessions" error is worth a DiagnosticsCard

## SESSION_UPGRADE — owner questions answered from connectors + docs (2026-11-06)

1. **Quotes/duas** — no list supplied. Safe path with no invention: 15–30 Qur'an verses
   only, cited `surah:ayah`, from the Pickthall translation (public domain; alquran.cloud
   edition `en.pickthall`). Each entry carries `needs_owner_review: true`. Until Yusuf
   approves, the UI shows only "Pray on time. Play with ikhlas." with no source claim.
   No hadith until approved. **Owner decision still needed:** approve or replace the list.
2. **Mapbox token** — `list_connectors` shows the Mapbox connector enabled in the
   workspace catalog, but `list_custom_connectors` lists only the app's own MCP as
   connected. A `pk.` token is therefore NOT proven. Code already falls back to CARTO
   (`tile-provider.ts:52-54`). Runtime provider class decides; CARTO + "Basic map" is the
   honest outcome, not a blocker. **Owner decision:** connect Mapbox if premium tiles are wanted.
3. **Mosque keyed backup** — Mapbox Search Box `/category` is free up to 25,000
   requests/month (2,500 sessions) and needs a token. Viable opt-in fallback, NOT built
   without approval (Law 4). **Owner decision:** approve or stay on Overpass.
4. **Server cache table / migration** — NOT needed. `nearest_mosque_cache` already covers
   mosque hits; weather/air/prayer use in-memory TTL + React Query stale-if-error. No new
   table. Stop and ask only if cross-worker persistence becomes necessary.
5. **Hijri date** — no dependency: `Intl.DateTimeFormat("en-MY-u-ca-islamic-umalqura")`.
   Plan: small text inside the strip's Details fold, not the main row.

Sources checked 2026-11-06:
- https://open-meteo.com/en/docs/air-quality-api — `us_aqi` and `european_aqi` both exist;
  US breakpoints 0–50 good / 50–100 moderate / 100–150 USG / 150–200 unhealthy / 200–300
  very unhealthy / 300–500 hazardous.
- Mapbox Search Box pricing — 25,000 free `/category` requests per month.
- Overpass mirror measurement — a sequential list is a latency trap (one mirror took 35.5 s
  to return 500); racing the top two cut cold requests from 33.6 s to 2.2–4.6 s.
