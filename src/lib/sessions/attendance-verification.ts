/**
 * CANONICAL attendance provenance — verified (QR-backed) vs host-attested.
 *
 * Project law (AGENTS.md): "Attendance and session validation use real
 * QR-backed records; a host alone never validates a session."
 *
 * The canonical attendance write (per src/lib/admin-operations-registry.ts
 * entry "session_participants.status/attended_at (canonical attendance)") is
 * `status = 'attended'` **together with** an `attended_at` stamp. Only two
 * paths produce that pair, and both are QR-backed:
 *
 *   - host camera scan        → attendance.functions.ts runScan()
 *   - self check-in via token → checkin_with_qr_self() (source='self_qr')
 *
 * The emergency host paths deliberately do NOT stamp `attended_at`:
 *
 *   - markParticipantAttended (host-ops.functions.ts, source='host_override')
 *   - reconcileAttendance      (host-ops.functions.ts, source='host_reconcile')
 *
 * so an `attended` row with a NULL `attended_at` is host-attested, never
 * QR-verified. This module is the single reader-side predicate for that
 * distinction; do not re-derive it inline. The finer-grained record of WHICH
 * host path fired lives in `attendance_audit_log.source`.
 */

export type AttendanceProvenance = "verified" | "host_attested" | "not_attended";

export interface AttendanceRow {
  status?: string | null;
  attended_at?: string | null;
}

/**
 * True only for QR-backed attendance: the status flip AND the canonical
 * `attended_at` evidence. A host override alone is never verified.
 */
export function isVerifiedAttendance(row: AttendanceRow | null | undefined): boolean {
  return row?.status === "attended" && !!row?.attended_at;
}

/**
 * Classifies a participant row for display/reward surfaces.
 *  - "verified"       → QR-backed attendance (scan or self check-in)
 *  - "host_attested"  → status 'attended' without the canonical stamp
 *                       (emergency host override / host reconcile)
 *  - "not_attended"   → every other status
 */
export function attendanceProvenance(
  row: AttendanceRow | null | undefined,
): AttendanceProvenance {
  if (row?.status !== "attended") return "not_attended";
  return row.attended_at ? "verified" : "host_attested";
}
