# Spec 033 — Implementation plan

1. Read AGENTS/HANDOFF, existing 023/029/030/032 specs and full Spec-Kit skills; locate route and RPC authority.
2. Replace boolean paid-picker refusal with explicit profile-required status, close picker before opening profile sheet, retain last confirmed team/slot.
3. On phone/category save, resume original join intent; for free use atomic join-and-claim; for paid use join then claim; recover taken slot or unknown status without false success.
4. Reuse existing CinematicPaymentStage inside one accessible mobile payment-choice Dialog after confirmed paid position; keep standard below-page selector as fallback when dialog closed. No duplicate open payment engines.
5. Put Share Lineup WhatsApp beside member pitch for all signed-in users; remove host-only duplicate. Keep private sanitized text.
6. Record separate P1 tasks for create-session Next keyboard overlap and Ask ILWIR voice locale-code list.
7. Run 023 join/WhatsApp, manual-pay, QR and session-core-contract tests; inspect at 320/375/424px with authenticated QA if available; no local production build.

**Risks:** stacked mobile drawers, side effects on resumed join, lost spot, payment pending mistaken for paid, real WhatsApp launch restrictions, stale Query cache. Strictly retain existing database and RLS authority.

## Phase A implementation plan

1. Inspect map weather and mosque components, data sources, Qibla GPS and route effect, venue weather, lineup pitch and selector.
2. Implement display-only abbreviations/selection feedback first with negative-control tests.
3. Relocate weather chips, harden contrast, preserve attribution.
4. Verify mosque provider, verified cache and accurate Google Maps directions; no fabricated pins.
5. Distinguish indoor/outdoor weather with forecast rain probability and air quality only if available; surface useful conditions without duplicating unavailable banners.
6. Add useful refresh states and route feedback; preserve permissions and source-of-truth.
7. Run targeted regression + contract, review diff and mobile screenshots; do not run a local production build or push main.

## Phase R2 implementation plan — Ask ILWIR (2026-11-07)
1. Baseline Chrome QA on /sessions?chat=open at 320/375/493/desktop: measure sheet/interior bounding boxes after multiple messages, mode labels, keyboard and voice button; preserve screenshots and runtime logs.
2. Add red tests: trusted ILWIR deep links open/copy safely, reject lookalike hosts; topic chip layout and voice disclosure requirements. Inspect AskMessageList, FloatingAskPill, AskVoicePicker and existing 026 contracts.
3. Implement small mobile-first layout change only inside Ask UI: reserve unshrinkable header/menus/composer, larger responsive viewport sheet, content scroll, active mode/voice feedback, dark premium contrast, reduced-motion and focus semantics. Avoid chat/thread rewrites, no invented data.
4. Re-run focused 026/033 suites, TypeScript, security/review diff, disposable session-core contract (shared release gate), Chrome source/live comparison; do not run local production build per AGENTS.md.
5. Update QA/tasks with evidence, commit scoped changes on existing Phase R branch, pre-push guard before main. Merge FF preserving bot commits, verify Lovable SHA, call deploy_project only when release gates are satisfied; check custom domain and rollback if verified broken.
