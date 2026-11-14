# Spec036 R96 — 10 annotated owner fixes (15 Nov 2026 MYT)

## Baseline
- R95 GitHub main merge 1751b389b1d57bef701a158c2546722b62cb2485, Lovable successfully imported same SHA, deployed id b035b68c-b43f-4f7d-be66-f5fe0ef28f1a verified live both `/sessions` and the annotated session.
- User 10 new browser annotations on `/sessions/246080c3-be24-47e6-81e2-5f83a8ca6875`, home `/`, and `/sessions/map`. Screenshot of live pay-modal still shows pending "SUBMITTED" and no new choice after leave/rejoin. Images 1–10 are UI evidence, not code-trace evidence.
- Follow the installed WorkBuddy senior developer, webapp QA, and Impeccable craft floor + adaptive/distill references. Preserve existing product truth, session money ledger, GPS consent and correct region source. Mobile target 320/375/506/535, tablet 768, desktop.
- UX research: NN/g mobile search/filter patterns; W3C WCAG 2.2 target size ≥24x24 or sufficient spacing, improve actual hit targets toward ≥44x44 and use strong text/control contrast.

## Owner annotations A147–A156
1. **A147 payment rejoin**: R95 only cleared React Query. DB `participant_payments` persists across leave/rejoin by design. Stage originally renders choice only when no payment status: old pending row hid selection. R96 modal allows re-choice of pending/rejected/reupload_requested, explains prior request and double-payment safety; approved/refunded/refund requested cannot become new payments. Inline stage always offers "Change payment method" while unsettled. Server payer RPC remains authoritative, and new `payer_method_changed` verification event logs method switches without deleting financial rows. Prior receipt storage and audit events retained according to existing backend policy; same payment row can update method. No production payment writes during development. **Real authorized leave/rejoin with venue → upload and upload → venue and host console status must be tested**.
2. **A148 confirmed tick**: remove emerald circular background/ring, show standalone legible green check; pending still amber icon with motion-reduction support.
3. **A149 QR legibility**: host QR displayed up to 390px wide / 440px tall / 50dvh; keep original host `src={url}`. Add icon-only save button (blob download with image type validation) and open-in-browser fallback; no replacement QR upload.
4. **A150 text**: short uppercase `1H · MYR 12.00 · PAY EXACT AMOUNT`. Preserve critical double-payment warning in re-choice UI, without giant second QR caption.
5. **A151 homepage region card**: strip parallax giant PLAY/LIVE/ACTIVE words, floating particles, glow rings and nested decorative borders; keep actual nearby/tonight/week numbers and source-accurate GPS/selected-region explanation; higher-contrast typography, restrained animation and "View on map" CTA.
6. **A152 homepage secondary CTA**: "Discover ILWIR" remains real `/discover` route as quieter text link, not competing promotional pill.
7. **A153 homepage primary map CTA**: map link is a distinct restrained emerald action, no duplicate radar icon, no giant motion shadow.
8. **A154 homepage CTAs group**: one primary map + one quiet secondary discover, separate actual journeys; preserve accessible names and min 44px hit targets.
9. **A155 discovery map**: search and Discover/Hosting stay available, time/radius/sport filters in accessible expanded "Filters" panel, selected-origin GPS vs city pick explicit (manual city not stored as device GPS); high-contrast map overlay and bottom sheet, larger controls. Location denied no longer automatically displays giant blocking manual-search panel; optional "Choose city" does.
10. **A156 WhatsApp**: end with `Play with purpose. Lead with Iman, Workrate, Ikhlas and Respect.`, without word "brotherhood". Off-mode remains byte-identical and existing list contains pillars.

## Test evidence
- R96 new 8 assertions plus 55 existing focused tests: 9 suites, **63/63 passed**, including R95/Pay as You Play, map chips and discovery source.
- TypeScript 8GB tsc --noEmit exited 0 in R96 worktree (started before final test-only changes). Normal pre-push guard should perform fresh full tsc + guard tests.
- `git diff --check` and review-diff initially no findings. Need final guard after complete commit.

## Release/acceptance
- [ ] GitHub protected PR merge with exact head SHA, verify Lovable imported exact *merge* SHA, call deployment once; stable `x-deployment-id` must equal deployment request, HTTP 200.
- [ ] Live guest Playwright / desktop Chrome multiple widths & locales, ensure no horizontal overflow and no uncaught hydration exceptions; real map requires auth.
- [ ] Authenticated non-host paid join/leave/rejoin, receipt uploads and host moderation not proven without approved QA credentials; NEVER mark live financial journey complete without actual role-separated test.
- [ ] QR save CORS (fallback open link), map filtered controls, city fallback, real GPS not fabricated. No guarantee browser geolocation/permission is available.
