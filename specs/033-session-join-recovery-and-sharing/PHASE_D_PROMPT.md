# Spec 033 — Phase D live acceptance prompt and stop/go

PHASE D v2 on https://ilwirsports.app — ILWIR SPORTS, 7 Nov 2026.
This uses docs/agentic/PROMPT_TEMPLATE.md §8 and PROMPT_TEMPLATE_PHASE_ABCD_SPECKIT_1.1.md Prompt D.
The current release gate is BLOCKED-ON-PUBLISH until exact live SHA proof exists: /version.json was `build: unknown`, Lovable project source was f34bad61b6e67e83fbc4e4acd29f7b13e8f718e5.
Never assume GitHub push, Lovable ready status, or HTTP 200 proves a live deployed SHA.

## Role / constraints
Use the locally installed Spec-Kit implement/converge and senior engineering/webapp-testing skill guides. Inspect AGENTS.md, HANDOFF.md, constitution, spec.md, plan.md, tasks.md, annotations.md and QA.md. Four QA lanes maximum concurrently. No Lovable agent prompts or edit credits. Do not force-push or skip pre-push guard, fabricate venue/faith/weather facts or treat model forecasts as observed readings. Do not run local production builds except with explicit separate owner authorization.

Use authorized isolated QA identities/staging fixtures for all state-changing tests. Existing QA browser storage states live outside the repo under D:/qa-auth. Never paste credentials or tokens into chat, git, logs or test artifacts. Do not mutate genuine customers' sessions, real payment state, real QR pass, refunds or host approvals. Sandbox only for payment scenarios. If fixture/session cannot be isolated, mark BLOCKED and gather read-only UI/source evidence.

## Step 0 — Mandatory deployment gate
Check `origin/main` full SHA, Lovable `latest_commit_sha`, deployment_id/status, `https://ilwirsports.app/version.json` with cache busting, and served bundle fingerprint. Exact live SHA must match pushed SHA. If version remains unknown, output BLOCKED-ON-PUBLISH and keep release-dependent scenarios unverified, not failed. Check workflow job steps, migration diff and rollback commit. Distinguish source/readiness/live publication.

## Lane AUTH + DEEP LINK (P0)
In a clean browser on mobile 375px, open an actual WhatsApp-shared session URL while signed out. Test email signup, Google signup where authorized, email verification when applicable, sign-in, session-return redirect, expired links, slow data, refresh/back/forward. Must return to the same session, not require general onboarding. Test a truly fresh permitted QA identity missing phone/category and a known existing QA player. Check privacy/RLS and errors; do not claim joined based on client state alone.

## Lane SESSIONS + PAY (P0)
For isolated FREE fixture: select exact available team/slot, confirm, get PHONE_REQUIRED / CATEGORY_RESTRICTED sheet in the page when relevant, supply authorized QA data, resume that same slot once, and confirm joined or waitlist from server. Verify double-tap, offline/timeout, slot contention, repeated action, guest gating, leave/rejoin, host/nonhost roles and copy. For isolated PAID fixture: choose a slot, confirm recorded booking, see QR+receipt OCR/upload or Pay at Venue dialog, check pending/host-approved/rejected, prohibit client-only payment confirmation and locked rotating check-in QR until server-authorized. No live charges. Check lineup CTA next to pitch for signed-in ordinary players and share-to-WhatsApp contains actual lineup/URL and no sensitive data.

## Lane VENUE/DEEN/WEATHER (P0/P1)
For the annotated session /sessions/747f586b-e6bd-4e3c-bf1d-14faf562b640 and separately for indoor/outdoor QA sessions: verify real OSM tiles + linked attribution, actual venue marker, verified named mosque markers from provider and nearest-by-session-coordinate rank, native Google Maps directions to the chosen real coordinates. On 429/timeout/empty dataset show dated last-good verified cache or explicitly labelled Google search; do not fabricate a nearest mosque. Test on 320, 375, 493px and desktop; GPS granted/denied/unavailable, straight-line vs actual route labels, reduce motion. Indoor: travel rain forecast near kickoff, not measured indoor AQI; Outdoor: forecast for session window, rain probability, wind, heat/comfort and preparation advice. Show provider timestamp/source, unavailable/retry states, and legible sunset chip over light map tiles. No invented prayer times or real-time claims.

## Lane CREATE/MCP/QUALITY (P0/P1)
For isolated QA host, test Basics→Format→Sport→Community→Review; session title, sport, full-width mobile start/end native date-time pickers, end later than start, venue search/compatibility, format/capacity, sport rules, gender/access/visibility, free/paid QR requirement, recurrence, review, cancel/back/draft, one-shot submit, resulting shareable session URL. Check sticky Next with Android virtual keyboard and iOS Safari; no floating gap or hidden inputs; 320/375/493px and desktop. Exercise ILWIR SPORTS MCP connector using read-only find_sessions, session list and host_search_venue; distinguish connector invocation/internal errors from product/server errors, and test permission boundaries. Never bypass authentication or make prod writes via MCP.

## Evidence and signoff
For every scenario capture 375px screenshot plus 320/493/desktop where applicable, URL, timestamp, expected SHA, network status, browser console, relevant redacted DB/API state and before/after error-log counts. Evidence must be from live release, not source tests, mocks or mockups. Record each defect with location, observed/expected, priority P0-P3, source file:line, root cause, bounded fix, and repeatable verification. Run a senior product UX audit incl. 44px targets, focus, keyboard, RTL, i18n, privacy, WCAG, contrast, loading/empty/error states.

GO only if live SHA proven, 100% non-owner checks passed, 0 outstanding P0/P1, 0 new production errors, and UX >=80/100. Otherwise NO-GO; append each confirmed defect as a new Phase R task in tasks.md, reopen only its owning implementation lane, keep unproven boxes unticked, then rerun targeted tests and protected release gates. Return DID / EVIDENCE / FAILED / BLOCKED / NOT DONE / NEXT / SKILLS TABLE / lane scores and GO/NO-GO with rollback plan.
