# Spec 033 — Direct new-player join, payment choice and lineup sharing

**Source:** Eight Android screenshots provided 7 Nov 2026; owning source code; user-requested free/paid flow UX references. **State:** local implementation, NOT deployed.

## User stories

- US1: As a new signed-in member arriving via session deep link, I can complete phone and (where the host restricts category) gender/player-category in sheets ON the session page, without navigating the full onboarding wizard. Previously confirmed team/slot stays selected throughout.
- US2: As a free player, after confirming my spot I either receive a real joined/lineup success or a truthful refusal/waitlist; there is no payment chooser and no invented attendance.
- US3: As a paid player, after selecting and confirming position I immediately see a sheet with Pay Now via host DuitNow QR + upload receipt/OCR or Pay at Venue. Payment remains pending until approval; only server approval unlocks QR.
- US4: As any authenticated player with readable lineup, I can share the live lineup beside the pitch to WhatsApp, not just as host. The shared list includes display names and payment tick labels only.
- US5: As an Android user, keyboard never obscures required create-session fields/Next, and Ask ILWIR voices have human-friendly labels.

## Requirements

- FR-033-01 P0: retain selected team and slot through PHONE_REQUIRED and CATEGORY_RESTRICTED, including chaining these requirements. Do not demand gender/category for unrestricted mixed sessions where the server does not require it.
- FR-033-02 P0: no false success on unknown result; free join + claim atomic, paid join/claim safely resumes; SLOT_TAKEN offers a new position, no duplicate payment or double joins.
- FR-033-03 P0: paid method choices modal immediately after confirmed position; maintain existing payment authority, uploaded receipt OCR, pending host approval and venue option. Open for paid join without lineup too.
- FR-033-04 P0: free user sees success and share, not a payment prompt.
- FR-033-05 P1: Share Lineup button beside member pitch for all signed-in players; avoid host-only duplicate; never expose private contact/payment details.
- FR-033-06 P1: keyboard-safe fixed Next and human-readable Ask ILWIR voice choices, deferred if not independently tested.
- FR-033-07 P0: verify with focused source tests, session-core-contract and isolated signed-in E2E including 320/375/424px, first join, double tap, seat conflict, waitlist, payment pending/approved, share; do not mutate real production payments or rosters.

## Journeys

FREE: shared session link → Join → optional dua → pick slot → Confirm → [inline phone/category prompt if needed → save → resume same slot] → joined success → share current lineup → QR during check-in window.

PAID: shared session link → Join → pick slot → Confirm → [inline profile prompt if needed → resume] → joined with payment due → payment chooser overlay → Pay Now via QR/receipt or Pay at Venue → pending until host decision → approved → QR access during permitted window; WhatsApp sharing available from lineup.

## Constraints

TanStack Start + Supabase RLS and DB status authority are unchanged. No real account edits, charges, receipts, approvals, migrations, production deploys or Lovable agent messages as part of QA. Mockup images are concepts, not deployment proof. The isolated worktree now points .specify/feature.json to Spec 033 for Phase A execution; Specs 030 and 032 remain intact.

## Phase A additional requirements (user browser comments)

FR-033-A01 Map overlays must be readable and not obscure venue or mosque markers. Retain observed-at provenance.
FR-033-A02 Named mosque pins must have verified coordinates; nearest is ranked from session coordinates; cached results labelled with age, provider unavailable truthful; verified pins launch Google Maps.
FR-033-A03 GPS is permission-based; true routed path only with real geometry, otherwise labelled straight-line; no fabricated ETA. Motion respects reduced motion.
FR-033-A04 Venue type governs weather advice. Outdoor needs hourly rain risk, heat, air quality only if real; indoor arrival weather may matter but indoor air quality cannot be inferred.
FR-033-A05 Retry shows meaningful state; no dead controls or duplicated warnings.
FR-033-A06 Visible futsal position labels show ST/LW/RW/DF/GK, full accessible names, backend keys unchanged; visible selected state and clear question.
FR-033-A07 OpenStreetMap credit remains visible, linked, legible on all map providers.
Success is source-tested plus 320/375/493px screen tests; provider uptime and live geolocation require authenticated/consented QA.

## Phase R2 — Ask ILWIR companion annotations (7 Nov 2026)
Source: five user-annotated mobile 493×815 screenshots on /sessions. Keep this independent from the joined-session safety boundary.
- FR-033-R08 [P1]: On 320/375/493px, the Ask sheet must be usable after multiple messages: header, topic chips, history, composer, audio controls and close never overlap or shrink to unreadability. Chat is scrollable, keyboard-safe; prefers-reduced-motion suppresses decorative motion.
- FR-033-R09 [P1]: Verified internal walkthrough deep links in assistant replies must open inside ILWIR and offer a working copy action. URL must be validated against the exact ilwirsports.app HTTPS origin; no unsafe arbitrary hyperlink, nor exposed customer data.
- FR-033-R10 [P1]: Voice output must be honestly browser-based, explicitly opt-in, announce on/off/speaking, provide a small voice-choice surface on demand, stop speech when muted, and never fabricate a neural voice service.
- FR-033-R11 [P2]: Reply chips/topic navigation and feedback should feel focused, bold, sports-oriented and accessible: visible active mode, large touch targets, concise credible contextual suggestions, and no invented live player history. External AI/Lovable gateway integration requires dedicated server authorization, metering, privacy review and separate acceptance; do not route sensitive data to an unreviewed model.
- FR-033-R12 [P0 release]: Publish only after the existing 033 guarded release gates and focused 026/033 tests pass; compare main and Lovable source and validate live user journeys after publish. The user explicitly authorized pushing/publishing this turn but did not authorize spending Lovable agent prompt credits; use git+deploy connector only.
