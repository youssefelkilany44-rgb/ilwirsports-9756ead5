# PIP 12 — Deen
Pairs with prds-v2/12-deen.md · Version 2.0 · 2026-10-17
Plan only; no application/privacy repair, migration, provider fetch, worship record mutation or publication performed.
Root: D:/app/ilwirsports2/_codex_work/phase-c-0929/.

## 0. Summary (phases at a glance table: phase | goal | FRs | release | exit criteria | owner gate)
| Phase | Goal | FRs | Release | Exit criteria | Owner gate |
|---|---|---|---|---|---|
| P0 | Pin privacy contradictions and release boundary | DEEN-FR-01..14 | 021 planning | Current event/pixel/aggregate paths documented | Privacy cutover scope |
| P1 | Enforce zero tracking/ads across root and embedded context | DEEN-FR-02/03/11/13 | 021 regression; full fix next 026 unless approved | No emission at any instrumentation layer | Scope + owner Publish |
| P2 | Honest location and five-time source/date parity | DEEN-FR-04..08 | next 026 | Denied path honest, exact source parity or clear estimate | Authority/zone policy |
| P3 | Free private tools and accessible library/reminders | DEEN-FR-01/09/10/12/14 | next 026 | Local/free usable, opt-in self-only sync, honest reminders | Storage transition |
| P4 | Independent privacy/browser/parity acceptance | DEEN-FR-01..14 | 021 regression; next full closure | Synthetic network/state/AA and authority artifacts | Publish + device/QA |
- Current “zero analytics” claim cannot be certified while source emits prayer-location events, root PageView or cross-user worship aggregate.
- No automatic expansion of 021: request scope approval for contained safety changes or carry explicit blocker into next 026-deen-privacy-parity.

## 1. Preconditions & assumptions (what must already be true; probes to confirm each)
- Read PRD 12 sections 10/12/18; “never tracked” includes generic global page/perf/pixel/companion events, not just named worship events.
- Pin HEAD and dirty baseline; do not change src, migrations or git state during document authoring.
- Reopen _tabs.deen.tsx location event calls and mount auto-request; brief/ledger no-tracking claim is insufficient.
- Inspect root MetaPixelLoader, AdSenseLoader and generic analytics pipeline before choosing a shared privacy seam.
- Search both page_view/pageview and route_view/PageView plus direct analytics_events writes; generic event names bypass prayer-name-only guards.
- Inspect embedded prayer-context instrumentation and async timers after SPA navigation; route pathname alone is not origin-context proof.
- Confirm current server-mediated coordinate path and city calculated-mode labels; never advertise current code as on-device-only.
- Verify optional private tables/RLS and public content allowlists; generated types alone cannot prove target catalog access.
- Owner chooses source/zone/ihtiyati policy for parity; no arbitrary one-minute offset is preapproved.
- QA accounts: QA_ADMIN, QA_ADMIN2, QA_PLUS, QA_FREE, QA_FREE2, QA_FREE3; Pro BLOCKED. Synthetic guest tests do not need credentials.
- Do not access real worship history for analytics or performance baselines; use synthetic local fixtures and minimal authorized self-only checks.
- No maps/mosque finder/new location service is introduced; manual choice consumes an approved existing zone/city source only after verification.

## 2. Phases (ordered; each phase)
### Phase P0 — Baseline and safety ruling
- Goal: record actual contradictions and source limits; FRs DEEN-FR-01..14; Release 021 planning.
| # | Work item | Files (exact paths) | Change shape (1–3 lines) | Test (new file name + command) | Skill / expert / plugin |
|---|---|---|---|---|---|
| 0.1 | Trace worship-origin event paths | src/routes/_tabs.deen.tsx; src/routes/settings.barakah.tsx; src/lib/analytics.ts; src/routes/__root.tsx | Inventory event→buffer→CustomEvent/log/persist and root pixel paths | Proposed src/test/026-deen-privacy-baseline.test.ts; npx vitest run src/test/026-deen-privacy-baseline.test.ts | search-first; security-review |
| 0.2 | Trace timetable/storage/aggregate authority | src/lib/prayer-canonical.ts; src/lib/prayer-times.functions.ts; src/lib/deen.functions.ts; src/lib/leaderboards.functions.ts | Record coordinate transit, own-state writes and cross-user aggregate; separate from proposed behavior | Proposed src/test/026-deen-data-boundary.test.ts; npx vitest run src/test/026-deen-data-boundary.test.ts | api-design; testing-reality-checker |
- Data/migration: none; no production private record query or deletion needed to establish code paths.
- Exit: contradictions linked to REQ-DEN-01 and C11; release admission decision named, privacy PASS withheld honestly.
- Rollback: no operational changes; preserve findings and no-tracking target.
- Risk: “anonymous aggregate” or ads consent is mistakenly treated as an exemption; both remain prohibited.
### Phase P1 — Zero instrumentation and advertisement boundary
- Goal: prevent all worship observation, including global events; FRs DEEN-FR-02/03/11/13; Release scoped 021 regression, full next 026 unless explicitly approved.
| # | Work item | Files (exact paths) | Change shape (1–3 lines) | Test (new file name + command) | Skill / expert / plugin |
|---|---|---|---|---|---|
| 1.1 | Add shared worship context policy | Proposed src/lib/worship-privacy.ts; src/lib/analytics.ts | Normalize supported locale routes + explicit embedded context; block before trackOnce storage/buffer/dispatch/log/persist | Proposed src/test/026-worship-instrumentation.test.ts; npx vitest run src/test/026-worship-instrumentation.test.ts | security-appsec-engineer; react-testing |
| 1.2 | Gate global page/pixel/ad loaders | src/routes/__root.tsx; src/components/ads/AdSenseLoader.tsx; src/components/ads/AdSlot.tsx | No PageView, ad SDK or consent prompt in worship context; handle direct/SPA entry and late callbacks | Proposed src/test/026-worship-root-loaders.test.tsx; npx vitest run src/test/026-worship-root-loaders.test.tsx | frontend-patterns; security-review |
| 1.3 | Remove worship route/prompt event calls | src/routes/_tabs.deen.tsx; src/routes/settings.barakah.tsx; src/components/ask-ilwir/FloatingAskPill.tsx; src/lib/analytics-registry.ts | Remove prayer saved/cleared/toggle events and block companion telemetry; embedded prayer events get same exclusion | Proposed src/test/026-worship-origin-events.test.tsx; npx vitest run src/test/026-worship-origin-events.test.tsx | react-testing; testing-reality-checker |
| 1.4 | Remove aggregate/enrichment paths | src/components/deen/CommunityPrayerCounter.tsx; src/lib/leaderboards.functions.ts; src/routes/_tabs.deen.tsx | Remove cross-user prayer counter call/mount; exclude worship from admin/AI consumers after source inventory | Proposed src/test/026-worship-enrichment.test.ts; npx vitest run src/test/026-worship-enrichment.test.ts | security-review; postgres-patterns |
| 1.5 | Defend direct server write paths | src/lib/analytics.ts; src/lib/analytics-registry.ts; existing analytics_events write boundary identified in P0 | Reject/drop worship-origin payloads independent of UI; retain context through async work and filter queued prohibited rows | Proposed src/test/026-worship-write-boundary.test.ts; npx vitest run src/test/026-worship-write-boundary.test.ts | engineering-backend-architect; security-review |
- Full exact inventory from P0 is required for direct writes, perf hooks, error capture/referrer and embedded prayer surfaces; named files are entry seams, not a false exhaustive list.
- No new broad deny policy may block functional self-only prayer/bookmark saving; analytics observation and user-requested data functions are separate.
- Do not send “privacy guard blocked worship event” telemetry: that itself is prohibited observation.
- Data/migration: only if server/RLS protection requires it; forward-only/idempotent, lock_timeout≤8s, owner applies after grant review; no history deletion.
- Exit: zero buffer/CustomEvent/console/DB/pixel/ad emissions on direct/SPA/localized/embedded/late-callback scenarios, regardless of ads consent.
- Negative control: remove generic PageView exclusion while named prayer events remain removed; root privacy test must fail, then restore intended source.
- Rollback: disable instrumentation/ads globally at the affected entry rather than re-enable tracking on Deen; never roll back to misleading privacy claims.
- Risk: already-loaded third-party SDK can observe SPA navigation independently; stop/unload/deny context safely or isolate worship from that runtime, and prove network behavior.
### Phase P2 — Location honesty and authoritative date/zone parity
- Goal: no silent default city and no false official time; FRs DEEN-FR-04..08; Release next 026.
| # | Work item | Files (exact paths) | Change shape (1–3 lines) | Test (new file name + command) | Skill / expert / plugin |
|---|---|---|---|---|---|
| 2.1 | Replace mount prompt with explicit location state | src/routes/_tabs.deen.tsx; proposed src/components/deen/DeenLocationChoice.tsx | none/device/manual-zone/manual-city; denial/no API/timeout honest, saved location labeled not current | Proposed src/test/026-deen-location-denied.test.tsx; npx vitest run src/test/026-deen-location-denied.test.tsx | design-ux-architect; accessibility |
| 2.2 | Implement approved manual input seam | src/lib/prayer-times.functions.ts; src/lib/prayer-reference.ts; proposed src/components/deen/DeenLocationChoice.tsx | Use verified zone/city source; calculated city mode stays labeled; no invented endpoint or official geocoding | Proposed src/test/026-deen-manual-location.test.ts; npx vitest run src/test/026-deen-manual-location.test.ts | api-design; testing-api-tester |
| 2.3 | Prove exact five-time parity/cache key | src/lib/prayer-canonical.ts; src/lib/prayer-canonical.server.ts; src/lib/time-zone.ts | Selected location/timezone/date/method version cache; no arbitrary minute patch; estimated fallback explicit | Proposed src/test/026-prayer-authority-parity.test.ts; npx vitest run src/test/026-prayer-authority-parity.test.ts | react-testing; engineering-backend-architect |
| 2.4 | Preserve honest Qibla modes | src/components/deen/QiblaCompass.tsx; src/lib/qibla.ts | Static bearing on denied sensor, no bearing without known location, whole-degree display | Proposed src/test/026-qibla-honest-modes.test.tsx; npx vitest run src/test/026-qibla-honest-modes.test.tsx | accessibility; react-testing |
- Existing coordinate service is disclosed as remote; local-only calculation/coordinate minimization is a separate approved design, not a copy change.
- Data/migration: no precise location persisted to shared user tables/cache/analytics; any functional local saved location is explicit and clearable.
- Exit: denied/no-selection yields no times, manual city calculated label honest, exact-date authority fixture all five match or gate remains failed.
- Negative control: shift only Asr/Maghrib by one minute or freeze previous date; parity/date tests must fail.
- Rollback: show unavailable/source-safe cached data rather than reinstate default KL or wrong-zone confidence.
- Risk: browser UTC date differs from selected-location local day; test midnight/travel explicitly with frozen clock.
### Phase P3 — Free private tools, reading and honest reminders
- Goal: usable free core with explicit functional persistence; FRs DEEN-FR-01/09/10/12/14; Release next 026.
| # | Work item | Files (exact paths) | Change shape (1–3 lines) | Test (new file name + command) | Skill / expert / plugin |
|---|---|---|---|---|---|
| 3.1 | Make core tools guest/local-first | src/components/deen/PublicDeenView.tsx; src/routes/_tabs.deen.tsx; src/lib/deen.functions.ts | Public library plus local core tools; auth gates only optional cloud sync, no auto settings insert on read | Proposed src/test/026-deen-guest-free.test.tsx; npx vitest run src/test/026-deen-guest-free.test.tsx | frontend-patterns; security-review |
| 3.2 | Add explicit self-only persistence choice | src/lib/deen.functions.ts; src/routes/_tabs.deen.tsx; existing RLS migration boundary inspected at execution | Local default, opted-in self sync, intended-state idempotency and conflict/reset policy; no unrequested legacy purge | Proposed src/test/026-deen-private-sync.test.ts; npx vitest run src/test/026-deen-private-sync.test.ts | postgres-patterns; database-migrations |
| 3.3 | Preserve accessible sacred reading/tools | src/components/deen/DuaSheet.tsx; src/routes/_tabs.deen.tsx; src/routes/settings.barakah.tsx | Verbatim Arabic/reference, ≥44px arrows/reset/targets, no tracking, respectful neutral copy | Proposed src/test/026-deen-reading-a11y.test.tsx; npx vitest run src/test/026-deen-reading-a11y.test.tsx | engineering-i18n-engineer; testing-accessibility-auditor |
| 3.4 | Label reminder/local test capability | src/routes/_tabs.deen.tsx; src/routes/settings.barakah.tsx | Local notification test wording, actual permission state and no background delivery promise; no passive timezone write | Proposed src/test/026-deen-reminder-truth.test.tsx; npx vitest run src/test/026-deen-reminder-truth.test.tsx | better-writing; react-testing |
- Data/migration: any RLS/opt-in schema is proposed next work, forward-only/idempotent and lock_timeout≤8s; owner applies after self/nonself/anon probes.
- Do not store worship events for funnels, public totals, XP, AI generation or paid perk inference; private user saving is not permission for reuse.
- Exit: guest core reachable free, optional sync purpose visible, nonself data unavailable, local offline controls useful and no false saved/delivered state.
- Rollback: retain private data and disable newly introduced sync path; no destructive rollback/mass delete.
- Risk: turning off cloud sync must not silently erase user-requested history or leak another account's local cache on shared devices.
### Phase P4 — Independent acceptance lane
- Goal: prove privacy, parity and real screens; FRs DEEN-FR-01..14; Release 021 regression/next full closure.
| # | Work item | Files (exact paths) | Change shape (1–3 lines) | Test (new file name + command) | Skill / expert / plugin |
|---|---|---|---|---|---|
| 4.1 | Capture synthetic privacy/parity matrix | Proposed e2e/026-deen-privacy-parity.spec.ts; proposed specs/021-trust-admin-mcp-closure/evidence/deen-privacy-parity.md | D01–D13 six states, exact source/date and zero-network/event assertions with sensitive values redacted | Proposed src/test/026-deen-evidence-manifest.test.ts; npx vitest run src/test/026-deen-evidence-manifest.test.ts | e2e-testing; browser-qa; testing-evidence-collector |
- Exit: direct /deen and sports→Deen→sports SPA under consent granted/denied produce zero worship tracking/ads and valid free/denied-location behavior.
- Device compass/reminder behavior and authoritative external comparison are separate gates; unavailable device/authority does not become local-test PASS.
- Rollback: owner Publish only, block incorrect privacy/accuracy claim and keep public library readable.
- Risk: screenshot alone cannot prove no tracking; inspect all event sinks/network plus server boundary evidence.

## 3. Dependency graph (which phases/areas block which; mermaid allowed)
- P0 → P1 safety boundary; P0 owner authority ruling → P2; P1/P2 → P3 complete trust contract → P4.
- PIP 01 per-request locale provider → all translated Deen acceptance; no singleton compatibility fallback.
- PRD 02 ad-loader/route boundary and PRD 11 companion/notification boundary → zero-tracking contract; no area may emit generic events on Deen.
- Admin merged journey/AI snapshots must explicitly exclude worship before integration; no “analytics page event” exception.
- Owner Publish/migration/device/authority approval → corresponding runtime proof, not source status.

## 4. Verification plan (unit → contract → live Phase D lane; which QA account: QA_ADMIN/QA_ADMIN2/QA_PLUS/QA_FREE/QA_FREE2/QA_FREE3; Pro = BLOCKED)
- Unit: worship route/context normalization, generic PageView rejection, no side effect before guard, date/zone cache key and exact timing values.
- Contract: real root/analytics buffer/CustomEvent/direct insert/pixel/companion/perf sinks with denied and granted ad consent; inspect late async callback origins.
- DB: approved synthetic self-only writes and nonself/anon rejection; no live worship history extracted for product metrics.
- Browser guest: D01–D13 availability, denied location, unsupported compass, calculated/estimated labels and no paid CTA/ad frame.
- Browser identities: QA_FREE local/cloud choice, QA_FREE2/QA_FREE3 isolation, QA_PLUS no paid worship advantage; QA_ADMIN/QA_ADMIN2 forbidden general-admin worship access.
- Pro remains BLOCKED; guest/Free parity cannot stand in for Pro evidence if a separately requested Pro scenario exists.
- Viewports: 375x812 and ≥1024px, ar/ur plus seven-locale strings, light/dark, 200% zoom and keyboard/focus; Arabic verbatim/reference checks.
- Parity: synthetic zone/date fixtures, all five exact values, cold cache and local midnight/travel; capture discrepancy as failed instead of “close enough”.
- Network: no pixels/ads/analytics request on cold load/SPA/embedded context; no path/referrer/coords/prayer fields in any permitted later event.
- Performance: synthetic isolated QA only, never production Deen analytics to measure a p75 target.
- Run serially one Vitest file per command, then node_modules/.bin/tsc --noEmit; never npm run typecheck/build or vite build locally.
- Stage explicit authorized paths only; never src/routeTree.gen.ts or public/version.json; no staging or production test mutation in this authoring task.

## 5. Owner gates & decisions needed before each phase
- P0: decide safety repair admission into 021 versus next 026; current privacy claims remain unverified/contradicted, not silently accepted.
- P1: approve any required server/RLS migration application; no consent decision can permit Deen tracking or ads under this requirement.
- P2: authority/zone/ihtiyati policy and real manual input source; no invented provider integration or arbitrary minute adjustment.
- P3: legacy private history retention, explicit opt-in sync transition and exact reminder scope; no unrequested data deletion.
- P4: owner Publish/deployed identity, approved QA sessions and device checks; no real worship recording required for measurement.
- Migrations forward-only/idempotent, lock_timeout≤8s; owner applies. Publish/provider changes and Lovable messaging remain owner-only.

## 6. Effort & sequencing (S/M/L per work item; RICE for v2 items)
- 0.1 M, 0.2 M; 1.1 L, 1.2 L, 1.3 M, 1.4 M, 1.5 L; 2.1 M, 2.2 L, 2.3 L, 2.4 M; 3.1 L, 3.2 L, 3.3 M, 3.4 M; 4.1 L.
- Sequence privacy containment before enrichment removal, authority parity before new convenience and free local access before optional cloud polish.
- RICE next manual-zone/local-first work: Reach deliberately not measured in worship context, Impact high trust, Confidence explicit owner/privacy requirement, Effort L; no invented numerical score.
- RICE next reminder expansion: Reach not tracked, Impact hypothesis, Confidence requires device/product decision, Effort L; not a paid Deen feature.
- Planned skill references are recommendations only; no invocation or production acceptance is implied by their names.
- Final status separates DID/EVIDENCE/NOT DONE/NEXT across source, deployed browser, RLS, authority comparison, sensors and actual notifications.
