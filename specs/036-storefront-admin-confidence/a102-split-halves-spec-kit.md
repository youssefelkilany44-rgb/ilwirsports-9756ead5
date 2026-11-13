# Spec 036 A102 — Split-Halves / Pay as You Play (Football & Futsal)

Status: **SOURCE FOUNDATION — RELEASE BLOCKED**, 13 Nov 2026 MYT.
Branch: `feat/spec036-split-halves-new-only-20261113`.
This document preserves the owner's previously supplied five browser annotations and later payment-chip annotation. Earlier chats/support annotations remain independently tracked, not silently marked complete.

## Specify (owner's exact invariants)

1. New-session-only optional feature, toggle OFF by default; available exclusively when the selected authoritative sport is Football or Futsal. No change to existing/live/upcoming/ended session rows, bookings, pricing or historical recurring occurrences. Old "Use again" and Edit Session flow must not opt in automatically.
2. Host controls 2–4 segments, can increase/decrease before publishing, may enter informational segment minutes (e.g. 25 min). This note NEVER changes start_at, end_at, venue, weather/prayer or 90-minute scheduled time.
3. Host sets which packages to offer, including mandatory full match, and exact MYR price: e.g. 3 × 25 min note; 1H RM7, 2H RM13, full 3H RM18. Store integer sen and snapshots; do not infer an unspecified fee.
4. Preserve **Dua → Pick Your Spot → DuitNow QR / receipt (existing flow) → WhatsApp sharing**. Selection of halves is inside Pick Your Spot, not a new preceding modal. Existing free/paid/QR/receipt moderation/XP/attendance/onboarding remains unchanged when OFF.
5. ON-mode only: lineup chips 1H/2H/FULL, full-match priority *indication* without automatically moving or kicking players, matching host payment console expected amount and OCR, small session-card price tiers. Preserve host bench controls.
6. Optional weekly recurrence: future occurrences inherit explicit new-session config only, not old series or existing occurrences. Editing new mode must be restricted when player selections/payments would change.
7. Guided MCP tool parity, same server validation and one-time confirmation fingerprint; no auto-selecting unknown host answers.

## Implementation plan and release gates

- [x] **Phase A — Source audit**: canonical `create_session_with_host_participant` and `join_session` are SECURITY DEFINER server-authoritative RPCs; free lineup join uses `join_and_claim_lineup_spot`; receipt OCR currently compares single session fee. These contracts must not be weakened.
- [x] **Phase B1 — Safe model**: pure sport restriction, 2/3/4 selector model, dynamic host tier prices (integer cents), full-match requirement, optional minutes note; documented source-only UI; OFF remains default, feature explicitly hidden by flag. Seven focused tests verify.
- [x] **Phase B2 — Fail-closed create guard**: new `split_halves` input cannot accidentally create a legacy flat-fee session; server refuses opt-in before any write until fully supported.
- [ ] **Phase B3 — Atomic persistence**: additive schema and dedicated creation/participant join contract, authoritative option and amount snapshot; no retroactive backfill; weekly series inherits only explicitly new config.
- [ ] **Phase B4 — Join and receipt**: embed package choice in Pick Your Spot after Dua; serialize selection into atomic join/claim, snapshot price; expose exact amount next to EXISTING static DuitNow QR; OCR verifies selected amount; host payment moderation displays package. If same QR cannot encode amount, do not claim it does.
- [ ] **Phase B5 — Presentation**: lineup + bench badges and host console; on-mode session card price chips; authorized edit and MCP parity; old session behavior unchanged.
- [ ] **Phase C — Verification**: more unit/PGlite tests for concurrency and malicious clients; free/paid/manual QR/receipt/weekly/edit, OFF parity, phone/gender onboarding, 320/375/536/768/1280px and 90-minute duration invariance. No real-money tests.
- [ ] **Phase D — Release**: all tests + 8GB typecheck + code review/prepush; forward migration; protected GitHub push; Lovable exact-commit deployment; live guest/host/member smoke, payment provider acceptance. Remain unreleased until ALL are verified.

## Why gated
The existing receipt checker uses `sessions.fee_cents`, and both `join_session(uuid)` and free `join_and_claim_lineup_spot` have immutable one-parameter DB signatures and current occupancy checks. A visual tier picker without server-side per-player payment snapshot would display misleading payable amounts. A102 is intentionally hidden by `SPLIT_HALVES_RELEASE_ENABLED=false` until these backend gates are complete.

## Owner crosswalk
- Annotation 1 — Personal/session/club chats, weekly chat lifecycle and mobile keyboard: **existing separate task**; no change in A102.
- Annotation 2 — ILWIR Support versus admin Support Inbox and staff email: **existing separate task**; no change in A102.
- Annotation 3 — Football/futsal Format toggle, count, teams/lineup/bench: **model/UI source ready, production blocked**.
- Annotation 4 — Community pricing, DuitNow QR and receipt: **pending atomic backend integration**.
- Annotation 5 — Wizard and weekly recurrence: **old flow protected; new-series inheritance pending**.
- Additional annotation — Tiered prices on new-session card only: **pending**, never modify existing cards by default.
