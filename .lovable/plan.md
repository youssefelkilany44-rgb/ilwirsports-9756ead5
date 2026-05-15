## Scope

Nine related improvements to attendance scanning, split into backend (audit log, realtime, CSV, bulk), scanner UX, and host UI on the session detail page.

## 1. Scan audit log (admin-visible)

- New table `public.scan_audit_log`:
  - `id`, `created_at`
  - `session_id` (fk sessions)
  - `scanner_id` (uuid — host who scanned, nullable for client-side reasons)
  - `participant_id` (nullable)
  - `reason` text — one of: `ok`, `already`, `invalid_qr`, `wrong_session`, `not_host`, `not_found`, `not_unlocked`, `session_cancelled`, `session_ended`, `permission_denied`, `camera_unavailable`, `decode_timeout`, `bulk_ok`, `bulk_failed`
  - `source` text — `camera`, `manual`, `bulk`
  - `payload_excerpt` text (first 80 chars only, never full sensitive token)
  - `message` text
- RLS: insert allowed to authenticated users for sessions they host OR via SECURITY DEFINER server fn (we'll use the server fn route). Select restricted to session host and staff (`is_staff`).
- New server fn `logScanAttempt` (in `attendance.functions.ts`) — used by client-side classified failures (permission_denied, camera_unavailable, decode_timeout) and bulk operations.
- `scanAttendance` and `lookupParticipantForScan` already on the server: extend them to insert audit rows on every code path (success, already, all failure reasons).

## 2. Realtime: scanner auto-closes on cancel/complete

- Enable realtime for `sessions` table (publication `supabase_realtime`).
- In `sessions_.$sessionId.scan.tsx`:
  - Subscribe to `postgres_changes` on `sessions` filtered by `id=eq.{sessionId}`.
  - On `status=cancelled` or `status=completed`, set `sessionState` to locked, call `stop()`, push history entry, toast.
- Also poll `end_at` via a 60s ticker so end-of-window also closes the scanner client-side.

## 3. Realtime: live check-in count on scan page

- Subscribe to `session_participants` filtered by `session_id=eq.{sessionId}`.
- Maintain `checkedInCount` and `rosterCount` derived from initial fetch + delta events.
- Render a sticky counter chip in the scanner header (e.g. `12 / 24 checked in`).

## 4. Manual entry UI: lifecycle + permission states

- In the manual entry form (already in scan page), disable the input + submit when:
  - `scanLocked` (cancelled/ended), OR
  - `error.reason === "permission_denied"` AND the user has not started typing yet (still allow manual fallback — actually keep manual ENABLED on permission denied; that's the whole point). Final rule:
    - Disable manual on `scanLocked` only.
    - Show explicit banner inside the form for `permission_denied` explaining manual entry is the fallback.
- Add inline "Session cancelled" / "Session ended" banner above the manual form when `scanLocked`.

## 5. "Already checked in" UI differentiation

- History entries already use `reason="already"` with gold styling. Strengthen it:
  - Distinct chip label `RE-SCAN` vs `NEW CHECK-IN`.
  - Different toast variant (info vs success).
  - Add a small badge in `XpCelebration` skipped path (already skipped — keep).
  - In the attendance panel on the detail page (below), show "first scanned at" timestamp from `session_participants.attended_at` (we'll add this column).

## 6. Attendance history panel on session detail

- Add column `session_participants.attended_at timestamptz` (set when status transitions to attended in `scanAttendance`).
- New server fn `listAttendance(session_id)` returning rows of `{ participant_id, user_id, display_name, username, avatar_url, attended_at, reference_id }` ordered by `attended_at desc`. Host-only.
- New component `<AttendancePanel />` on `src/routes/sessions.$sessionId.tsx` (host-only block) showing count, list with avatar + name + time + ref, refresh button. Realtime-subscribed.

## 7. CSV export

- Server fn `exportAttendanceCsv(session_id)` returns `{ filename, csv }` for host only.
- CSV columns: `reference_id,display_name,username,user_id,attended_at_iso,status`.
- Client triggers a Blob download.
- "Export CSV" button in the AttendancePanel.

## 8. Bulk check-in

- New section in the scan page below manual entry: "Bulk paste" textarea.
- Accept newline/comma/semicolon-separated payloads (URLs or UUIDs).
- New server fn `scanAttendanceBulk(session_id, payloads[])` — array max 200, dedupes, calls same internal logic per item, returns array of `{payload, reason, name?}`.
- UI shows progress, summary chips (ok / already / failed counts), per-row results, and pushes each into history.

## 9. Improved error / permission UX & decode timeout

- Already classified `permission_denied` / `camera_unavailable`. Add:
  - `decode_timeout` reason: if no successful decode within 20s of `start()` and at least one frame seen, show a banner "Having trouble reading the code — try moving closer or use manual entry". Reset timer on every decode.
  - Replace `e?.message` raw fallback with friendly copy.
  - Add a "How to enable camera" expandable hint inside the permission_denied banner (Chrome/Safari/Firefox quick steps).
  - Log `permission_denied`, `camera_unavailable`, `decode_timeout` to scan_audit_log via `logScanAttempt`.

## Technical notes

- All new server fns use `requireSupabaseAuth` and host-ownership check.
- Realtime: add tables to `supabase_realtime` publication: `sessions`, `session_participants`.
- Migrations:
  1. `create table public.scan_audit_log` with RLS + indexes on `(session_id, created_at desc)`.
  2. `alter table public.session_participants add column attended_at timestamptz;` + backfill where `status='attended'` to `updated_at`.
  3. `alter publication supabase_realtime add table public.sessions, public.session_participants;` (idempotent — wrap in DO block to ignore "already member").
- `scanAttendance` sets `attended_at = now()` when transitioning.
- CSV escaping: wrap fields with `"` and double internal `"`.
- Bulk endpoint enforces per-item validation reusing `scanAttendance` internals (extract into private helper to avoid double-logging audit rows for ok cases).
- Files touched:
  - `src/lib/attendance.functions.ts` (extend + new fns)
  - `src/routes/sessions_.$sessionId.scan.tsx` (realtime, bulk, decode timeout, hints)
  - `src/routes/sessions.$sessionId.tsx` (mount AttendancePanel for host)
  - `src/components/sessions/AttendancePanel.tsx` (new)
  - `src/components/sessions/ScanAuditPanel.tsx` (new — admin/host view; mounted below AttendancePanel for host)
  - Migration file under `supabase/migrations/`.

## Out of scope

- Sending notifications to checked-in users (already happens elsewhere).
- Offline-queue support for the scanner.
- Multi-host moderator support (still single host).

Reply "go" to proceed, or call out which sections to drop/reorder.
