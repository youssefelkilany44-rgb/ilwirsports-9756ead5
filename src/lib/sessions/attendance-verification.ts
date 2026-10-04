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

/* -------------------------------------------------------------------------- *
 * Proof-of-presence provenance (spec 015 FR-G03, T054).
 *
 * The P0 attendance model makes `attendance_proofs.decision` the single
 * reward-bearing truth: ONLY `decision = 'accept'` earns XP / counts as
 * attended. `review` and `reject` never do — and neither does a proof the
 * anomaly sweep (T053) downgraded from `accept` to `review`. Consumers must
 * derive attendance credit from these helpers, never from the legacy
 * `session_participants.status` flag (a host override or an unreviewed proof
 * can leave that flag set).
 * -------------------------------------------------------------------------- */

export type ProofDecision = "accept" | "review" | "reject";

export interface AttendanceProofRow {
  user_id?: string | null;
  decision?: string | null;
  created_at?: string | null;
}

/** True only for an ACCEPT proof. `review`/`reject` are never reward-bearing. */
export function isAcceptedProof(row: AttendanceProofRow | null | undefined): boolean {
  return row?.decision === "accept";
}

/**
 * The latest proof per user (by created_at; ties keep the later input row).
 * A proof downgraded in place carries its new `review` decision, so the latest
 * decision is always the effective one.
 */
export function latestProofByUser(
  proofs: readonly AttendanceProofRow[] | null | undefined,
): Map<string, AttendanceProofRow> {
  const latest = new Map<string, AttendanceProofRow>();
  for (const p of proofs ?? []) {
    if (!p?.user_id) continue;
    const prev = latest.get(p.user_id);
    if (!prev) {
      latest.set(p.user_id, p);
      continue;
    }
    const prevT = prev.created_at ? Date.parse(prev.created_at) : NaN;
    const nextT = p.created_at ? Date.parse(p.created_at) : NaN;
    if (Number.isNaN(prevT) || (!Number.isNaN(nextT) && nextT >= prevT)) {
      latest.set(p.user_id, p);
    }
  }
  return latest;
}

/** The effective decision for a user, or null when they have no proof. */
export function effectiveAttendanceDecision(
  proofs: readonly AttendanceProofRow[] | null | undefined,
  userId: string | null | undefined,
): ProofDecision | null {
  if (!userId) return null;
  const decision = latestProofByUser(proofs).get(userId)?.decision;
  return decision === "accept" || decision === "review" || decision === "reject"
    ? decision
    : null;
}

/** Attendance credit: true only when the user's effective decision is accept. */
export function earnsAttendanceCredit(
  proofs: readonly AttendanceProofRow[] | null | undefined,
  userId: string | null | undefined,
): boolean {
  return effectiveAttendanceDecision(proofs, userId) === "accept";
}

/**
 * The MVP vote roll (who may vote / be voted for after a session).
 *
 * A player is on the roll when EITHER
 *  - their effective proof decision is `accept`, OR
 *  - their participant row is `attended` AND they have NO proof that says
 *    otherwise: this covers players the host marked present by hand and
 *    everyone who checked in before proof-of-presence existed (no proof row).
 * A player whose latest proof is `review` / `reject` is never on the roll.
 *
 * Voting is a social surface, not a reward: XP stays on
 * `acceptedAttendanceUserIds` / `earnsAttendanceCredit`.
 */
export function mvpVoteRoll(
  proofs: readonly AttendanceProofRow[] | null | undefined,
  participants: readonly { user_id?: string | null; status?: string | null }[] | null | undefined,
): Set<string> {
  const latest = latestProofByUser(proofs);
  const out = new Set<string>();
  for (const [userId, proof] of latest) {
    if (proof.decision === "accept") out.add(userId);
  }
  for (const p of participants ?? []) {
    if (!p?.user_id || p.status !== "attended") continue;
    const proof = latest.get(p.user_id);
    if (!proof || proof.decision === "accept") out.add(p.user_id);
  }
  return out;
}

/** User ids whose effective proof decision is accept (the attendance roll). */
export function acceptedAttendanceUserIds(
  proofs: readonly AttendanceProofRow[] | null | undefined,
): Set<string> {
  const out = new Set<string>();
  for (const [userId, proof] of latestProofByUser(proofs)) {
    if (proof.decision === "accept") out.add(userId);
  }
  return out;
}
