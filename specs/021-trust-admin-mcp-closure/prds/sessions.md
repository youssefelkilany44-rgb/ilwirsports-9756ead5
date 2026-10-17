# PRD — Sessions (pick-up games)

**Owning specs**: 001, 004, 017, 020, 021 (counters/empty state) | **Status**: shipped
**Code anchors**: `src/routes/_tabs.sessions.tsx`, `src/lib/home.functions.ts`, `src/lib/play-page.functions.ts`, MCP `host_*` tools

## 1. Goal

Get a player into a real game near them tonight, and give hosts a zero-friction way to fill, check in and get paid.

## 2. Users

Player (find/join/check-in/pay), Host (create/manage roster/payment QR/check-in code/message players), Admin (moderate).

## 3. Journeys

- Player: Home/`/play` → `/sessions` (radius filter) → session page → join (consent gate) → pay host (QR / sandbox) → QR check-in → results/XP.
- Host: create (guided `host_create_session` seats host) → share link → approve payments → check-in code → refunds → close.
- Empty radius: show "N sessions beyond X km" + Widen radius + Show all (021 FR-008).

## 4. Requirements

- SE-1 "Open sessions" = not cancelled, not completed, start ≥ now, public. One shared definition for Home and `/play` (021 FR-003).
- SE-2 Renames retain slug aliases (old links keep working).
- SE-3 Join lock, capacity and waitlist enforced server-side.
- SE-4 Host payment decisions and refunds audited.
- SE-5 No hardcoded city names (021 FR-005).
- SE-6 Legal consent before first join (D-055 verify, 021 FR-009).

## 5. Metrics

| Metric | Target |
|---|---|
| Home vs `/play` counter mismatch | 0 |
| Sessions page zero-result bounce | −30% after FR-008 |
| Join → check-in rate | ≥ 70% |

## 6. Open items

- Recurring sessions templates (future).
- Waitlist auto-promotion notification copy.
