# Spec 033 — Tasks

Only mark a checkbox when named evidence exists.

- [x] T033-01 [P0] [US1] Trace and annotate screenshots, existing state machine, join errors, and active spec pointer. Files: annotations.md, analysis.md.
- [x] T033-02 [P0] [US1] Preserve selected lineup spot while phone and category sheets open, then resume same intent without double join. Files: PickSpotSheet.tsx, sessions.$sessionId.tsx. Test: 023 join-picker + 033 new-player tests.
- [x] T033-03 [P0] [US2/3] Paid join opens QR/receipt OCR versus Pay at Venue sheet after position, free join shows instant truthful success; pending ≠ paid. Test: payment and QR suites, new flow test.
- [x] T033-04 [P1] [US4] Share Lineup CTA beside pitch for any signed-in player; remove host-only duplicate. Files: sessions.$sessionId.tsx, YoureInSheet.tsx. Test: WhatsApp/share placement tests.
- [ ] T033-05 [P1] [US5] Create-session Next keyboard-safe at 320–424px; test real Android keyboard. Files: sessions.new.tsx. Test: mobile E2E.
- [ ] T033-06 [P1] [US5] Ask ILWIR friendly language/voice labels, searchable list, composer not covered. Files: FloatingAskPill.tsx. Test: mobile E2E.
- [x] T033-07 [P0] Focused RED→GREEN tests, 39 contract assertions, lint/type, review diff, log outcomes in QA.md.
- [ ] T033-08 [P0] Browser proof on isolated new account/free+paid fixtures with exact input/seat/receipt/venue/WhatsApp sequence; do not claim validated without it.
- [ ] T033-09 [P0] Spec-Kit convergence, protected PR/main and Lovable release only after CI and owner-directed release gates.

## Phase A — additional browser annotations (7 Nov 2026)

New browser comments 1–15 map to tasks below. None of these tasks authorizes production writes or a main push.

- [ ] T033-A01 [P0] [MAP] Move current weather, feels/humidity and wind pills out of map pin area, dark backgrounds, readable contrast, retain observed-at timestamp and units; comments 1,2,3,11,12. Files PremiumSessionMap.tsx. Test map DOM + mobile screenshot.
- [ ] T033-A02 [P0] [MAP] Venue marker visible immediately after Leaflet initializes; nearby named mosque markers render as soon as verified data available. Graceful provider failure/loading/retry; never fabricate pins; comments 4,15. Files PremiumSessionMap.tsx, nearest-mosque.functions.ts and server. Tests mosque and map.
- [ ] T033-A03 [P1] [NAV] With GPS permission, show You → Venue and live accurate distance, actual route only when provider returns real geometry, reduced-motion-safe animated line, otherwise explicitly labelled straight-line; no invented ETA. Comments 4,15. Files PremiumSessionMap.tsx + tests.
- [ ] T033-A04 [P0] [MOSQUE] Rank nearest verified named mosque using session lat/lng, directions via its GPS in Google Maps; on upstream outage show last verified cached records with age or truthful Search mosques near venue. Never call a search result the nearest. Comments 5,6,15. Tests ranking/fallback.
- [x] T033-A05 [P1] [WEATHER] Indoor: arrival/outdoor travel weather only; outdoor: session-window rain probability, temperature/heat, observed or modelled AQI/PM2.5 only if provider has values, safe/clear gear advice without made-up percentages. Comments 7,8. Files WeatherCompanion.tsx and weather source/tests.
- [ ] T033-A06 [P1] [RETRY] The venue/prayer refresh action must show loading and clear success/failure, not an inert full remount; one contextual Retry on provider problems, no redundant warnings. Comment 9. Files VenuePrayerSurface.tsx and tests.
- [x] T033-A07 [P1] [LINEUP] Futsal pitch visible positions show ST, LW, RW, DF, GK (or GK) rather than Pivot/ALA/Defender. Keep original stable stored keys and fully accessible long names. Comment 10. Files LineupPitch.tsx / formations labels helper. Tests.
- [x] T033-A08 [P1] [LINEUP] Selection turns emerald with check and motion-safe bounce/feedback; same role in bottom Take [role]? question; user can change. Comment 14. Files LineupPitch.tsx, PickSpotSheet.tsx. Tests.
- [ ] T033-A09 [P1] [MAP] Visible, legible, linked OpenStreetMap contributor attribution clear of chips and pins in all provider fallbacks. Never remove it. Comment 13. Files PremiumSessionMap.tsx; screenshot review.
- [ ] T033-A10 [P0] [CONVERGE] Update all annotations and requirements; run map/mosque/weather/lineup focused tests, 39 session-core assertions, mobile 320/375/493px and static checks, record evidence and blocked live QA. No silent task checkbox claims.

Mapping: comments 1–3/11–12=A01; 4/15=A02/A03; 5–6=A04; 7–8=A05; 9=A06; 10=A07; 13=A09; 14=A08.

## Phase R — new live browser annotations 1–6 (7 Nov 2026)

This is the Phase D → B repair backlog. Keep release and real-device evidence distinct. Do not tick any item merely because a component compiles.

- [ ] T033-R01 [P0] [MOSQUE] Live nearest *verified named* mosque with precise OSM-backed map pins, visible on desktop and mobile. Diagnose Overpass 429/timeout from production runtime, inspect cache hits/stale age, implement an approved reliable provider or server-side indexed POI source; never fabricate pins or claim an unverified Google result is nearest. Evidence: source API responses, coordinates, map screenshots at 320/375/493/desktop; Google Maps directions to real selected coordinates. Browser comments 1,3.
- [ ] T033-R02 [P1] [WEATHER] Weather panel must distinguish indoor travel arrival rain from outdoor session-window probability/comfort, show forecast timezone and timestamp, readable unavailable/retry states and no invented indoor AQI. Existing indoor forecast panel was made more prominent locally; browser/provider evidence still needed. Browser comments 2,4.
- [ ] T033-R03 [P1] [CONTRAST] Sunset/countdown pill readable over bright OSM tiles, reduced-motion and 320/375/493px visual screenshots; local dark-pill change requires browser verification. Browser comment 4.
- [ ] T033-R04 [P1] [WIZARD] Premium full-width mobile Start/End date+time pickers; future start and strictly later end; stage preservation, keyboard safe, accessible native calendar. Local validation/helper with 7 unit assertions requires Android Chrome/iOS Safari and 320/375/493px proof. Browser comment 5.
- [ ] T033-R05 [P0] [JOIN E2E] Isolated WhatsApp deep-link → sign up or sign in → same session → phone/category completion → seat selection → free confirmation or paid QR/receipt OCR vs Pay at Venue; waitlist, network retry, WhatsApp share and host approval/QR authorization. Read-only external baseline is not a pass. Browser comment 6 and Spec 033 US1-4.
- [ ] T033-R06 [P1] [CREATE/MCP] All five host creation steps (Basics, Format, Sport, Community, Review), venue selection, mobile sticky action bar and role gates; MCP connector read-only health/permissions/error inspection. Connected ilwir_sports tool currently responds with internal error, so actual MCP health is unresolved. Browser comments 5,6.
- [ ] T033-R07 [P0] [RELEASE] Verify exact live /version.json SHA equals GitHub/Lovable pushed SHA and deployment ID, check CI and rollback path before declaring Phase D GO. Current /version.json returns build unknown: BLOCKED-ON-PUBLISH until independently proven. Do not mark T033-08/T033-09 complete.

## Phase R2 — Ask ILWIR companion screenshot repairs (7 Nov 2026)
- [ ] T033-R08 [P1] Mobile Ask sheet geometry and topic chips after 3+ messages: 320, 375, 493, desktop, keyboard; no overlapping/hidden header, thread, fixed composer or footer; screenshots and measured bounding boxes. Annotation 1/3/5.
- [ ] T033-R09 [P1] Trusted HTTPS ilwirsports.app walkthrough replies get an accessible Open walkthrough link + Copy link action; reject forged external hosts; unit+browser proof. Annotation 2.
- [ ] T033-R10 [P1] Browser voice output on/off toggle, visible state, mute cancels speech, optional voice picker, reduced-motion and recognition-off fallback; browser test. Annotation 4.
- [ ] T033-R11 [P2] Premium energetic UI polish/active topic, contextual grounded chips, accessible 44px targets, live multi-message visual QA without fabricated player facts. Annotation 1/3/5.
- [ ] T033-R12 [P0] Re-run full scoped release gates and guarded fast-forward main, verify exact Lovable commit and publish to custom domain through connector; postpublish version/smoke 10× and safe workflows; leave unchecked on any unverified proof. User requested publish.
