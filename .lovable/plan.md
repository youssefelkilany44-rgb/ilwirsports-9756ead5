# Host Ops & Attendance Intelligence — Build Plan

Focused on **Session detail + QR pass + chat** with a host-operations lens. No global redesign, no Deen/profile/clubs work this loop. Builds on the unified `is_session_unlocked` predicate already shipped.

## Scope

### 1. Host Console (new) — `sessions.$sessionId.tsx` host view
A persistent host-only command panel embedded at the top of the session detail page when `auth.uid() === host_id`:
- Live counters: capacity used, joined / waitlist / attended / no-show, pending payment reviews, pending access requests
- Quick actions: Open Scanner, Review Payments, Approve Access Requests, Broadcast in Chat, Copy Invite Link
- Realtime subscription on `session_participants` + `participant_payments` + `session_access_requests` with a single multiplexed channel (current code subscribes per-section → loops)
- Skeleton + error boundary + offline fallback chip

### 2. Scanner overhaul — `sessions.$sessionId.scan.tsx`
- Cinematic scan stage: emerald viewport ring, gold pulse on success, haptic + sound cue
- Result toast stack with last 5 scans (name, status, time)
- Auto-redo countdown, manual re-arm
- Idempotent display when target already attended (no double-XP banner — matches existing trigger)
- Handle `rate_limited`, `expired`, `already_consumed`, `invalid_nonce` from `verify_qr_scan` with distinct UI states
- Camera permission denied → graceful fallback with manual participant picker

### 3. QR Pass polish + stability — `QrAttendancePass.tsx` / `LuxuryQrPass.tsx`
- Eliminate rerender loop: memoize nonce SWR, use `useRef` for countdown ticker (currently a `setInterval` inside render path)
- Ambient gold particle layer behind QR only when `unlocked && !attended`
- Lock state visuals (waitlisted / awaiting payment / paid&waitlist / attended) all driven by single `unlockState` derived from `is_session_unlocked` RPC + status
- "Attended ✓" terminal state replaces QR (no expired-QR flash)

### 4. Attendance intelligence panel
New `<AttendanceInsights/>` shown to host post-start-time:
- Attendance rate, no-show rate, avg arrival delta vs `start_at` (from `prayed_at`-equivalent on `session_qr_scan_attempts.created_at`)
- Repeat-attendee count (joined > 1 of host's prior sessions)
- Payment funnel: invited → paid → approved → attended

### 5. Stability fixes (targeted, not global)
- Single supabase realtime channel per route, cleaned up in effect return
- Wrap session detail in route-level `errorComponent` + `notFoundComponent`
- Replace 3 ad-hoc loading spinners with `PremiumSessionSkeleton`
- Memoize the heavy participant list (currently re-renders on every realtime tick)
- Debounce QR nonce refresh to once per 25s (server allows 6/min)

## Out of scope (deliberately deferred)
- Deen tab, profile, rewards, clubs, store
- AI companion, XP redesign, onboarding
- New design tokens / theme rework — reuse existing emerald+gold tokens
- Map/discovery surface
- Notifications system

## Technical notes
- No DB migrations needed — `is_session_unlocked`, `verify_qr_scan`, `issue_qr_nonce` already exist
- New file: `src/components/sessions/HostConsole.tsx`
- New file: `src/components/sessions/AttendanceInsights.tsx`
- New file: `src/hooks/use-session-realtime.ts` (multiplexed channel)
- Edit: `src/routes/sessions.$sessionId.tsx`, `sessions.$sessionId.scan.tsx`, `QrAttendancePass.tsx`, `LuxuryQrPass.tsx`
- Add regression test extension to existing `unlock-predicate-e2e.test.ts` for the host-counter queries

## Delivery order
1. `use-session-realtime` hook (unlocks the rest)
2. HostConsole + wire into session detail
3. QR pass stability fixes
4. Scanner overhaul
5. AttendanceInsights
6. Test extension + lint pass

Approve to start at step 1.
