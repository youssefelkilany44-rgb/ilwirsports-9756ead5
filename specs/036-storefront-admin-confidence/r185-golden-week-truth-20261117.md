# Spec036 R185 — A191–A195 Golden Week truth and metallic treatment (17 Nov 2026 MYT)

## Owner screenshots and database truth
- **A191:** `/sessions` Golden Week said "NONE LIVE" while nearby **RSX 9pm to 11pm** for 18 Nov 2026 was marked GOLDEN. Read-only production `sessions.id=abb1befa-56cc-45e1-8393-2f95e527784f` confirmed `is_golden=true`, `golden_source='auto'`, start `2026-11-18 13:00 UTC`, scheduled and public. Root cause: `listNearbySessions` explicit public projection omitted both `is_golden` and `golden_source`; the teaser filtered only `s.is_golden === true`, so all nearby rows looked non-Golden despite correct detail and DB.
- **A192:** Genuine Golden discovery card needs premium distinct but restrained treatment. Add amber-metal border, a one-shot sheen and existing GoldenBadge based **only on real `is_golden`**, not artificial `featured/ai_pick`. No perpetual shimmer.
- **A193:** Golden detail should celebrate real selection, explain XP: service-only award hook `GOLDEN_XP=60`; `golden_session_eligible_attendees` verifies non-host player via QR attendance or eligible joined player review after session ends; one idempotent ledger award per session/player. Plus/Pro/Elite can get an additional +30 tier XP (base × 50%), only when eligible. No XP is granted just for viewing the page, joining, or guest/host RSVP. Both service functions verified present in production; zero Golden awards exist yet at audit snapshot.
- **A194:** Golden hero becomes warm engraved dark metal gold, legible copy and verified-source label "Automatic weekly selection by verified region." It is not a blanket one-per-city rule because legacy GPS-cell fallback exists.
- **A195:** Header GoldenBadge gets polished border, nuanced multi-stop metallic fill, correct +60 eligible nonhost attendance accessible label and tooltip; one-shot motion only when OS/app motion allows.

## Source changes
- Append actual `is_golden,golden_source` fields to only the `listNearbySessions` safe column projection. No private QR secrets or service-role exposure, schema mutation, or picker rule changes.
- GoldenWeekTeaser retains SSR hydration guard and zero-invented-pick contract. English wording changed to `picked`/`No picks shown` rather than "live": auto picks are **upcoming**, and "live" previously sounded like kickoff was in progress. Empty text acknowledges the currently filtered/paged sessions only; does not claim global zero.
- PremiumSessionCard and detail visuals use existing brand palettes, no new dependencies, no confusing full-screen confetti or haptics triggered repeatedly. Respect `prefers-reduced-motion` / app motion flag.
- Existing award worker, tier bonus SQL and golden picker untouched; no XP writes or production session state changes.

## QA and outstanding
- [x] New golden projection and design-focused tests: 15/15 across 3 suites PASS; golden global SQL eligibility PGlite and membership multiplier tests included. Diff review 0 issues.
- [ ] Full protected 8GB `tsc --noEmit`, main guard, tests, reviewed PR, exact Lovable source/deployment header, authenticated 320/375/490/desktop card and detail visual QA.
- [ ] Other untouched older suites `015-session-ux.test.tsx` and `contrast-wcag-aa.test.ts` had **existing unrelated stale source assertions/contrast failures** in unrelated locations on the initial broad run; their failures are not fixed by Golden patch and should be tracked separately rather than claimed as a new Golden regression.
- [ ] Verify actual scheduled Golden cron award after session ends Nov 18, no double-pay on retries; do not claim successful future XP delivery today.
- [ ] Full seven new owner annotations A191–A197: payment A196–A197 implemented/merged R184; R185 handles Golden A191–A195. Prior A001–A190 and G1–G8 remain in their truthful tracker states.

PC expert inputs (verified): `C:\Users\joo\.claude\skills\design-taste-frontend\SKILL.md`, `review-animations\SKILL.md`, `frontend-a11y`; React/Tailwind project conventions take precedence over any community skill's generic library choices. Public docs: https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/%40media/prefers-reduced-motion and https://supabase.com/docs/guides/realtime/postgres-changes. Reviews should assess contrast, 1.2s one-shot animation and no layout movement.
