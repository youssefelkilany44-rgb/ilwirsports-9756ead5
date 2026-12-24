/**
 * Derived RSVP trail entries for participants who joined or left without a
 * matching `session_change_log` row (24 Dec 2026 E2E finding).
 *
 * The RSVP audit trail reads `session_change_log` rows where field = 'rsvp'.
 * Only the RSVP check-in path (rsvp.functions.ts: setRsvp / setEnRoute) ever
 * wrote those; `joinSession` and `leaveSession` never did. So a session where
 * someone joined, took a position and left showed "No RSVP activity yet."
 *
 * `session_participants` always holds the row (status + joined_at), so the
 * trail derives one entry per participation from it, for any participant
 * whose rsvp events are not already in the change log. A real logged event
 * wins: a participant with change-log rsvp rows gets no derived entry.
 *
 * Timestamp: `joined_at` is exact for the join. The table keeps no leave
 * timestamp (there is no left_at), so a leave is shown at the row's joined_at
 * rather than inventing a time; the summary says what happened.
 *
 * Pure and side-effect-free so it can be unit-tested without a database.
 */

export interface ParticipantTrailRow {
  id: string;
  user_id: string | null;
  status: string | null;
  joined_at: string | null;
}

export interface DerivedRsvpAuditEntry {
  id: string;
  actor_id: string;
  field: "rsvp";
  prev_value: string | null;
  new_value: string | null;
  summary: string;
  created_at: string;
}

/**
 * Build trail entries for participants with no logged rsvp event.
 * `loggedRsvpActorIds` are the actor_ids that already have a field='rsvp'
 * change-log row for this session.
 */
export function deriveParticipantAuditEntries(
  participants: ParticipantTrailRow[],
  loggedRsvpActorIds: Iterable<string>,
): DerivedRsvpAuditEntry[] {
  const logged = new Set(loggedRsvpActorIds);
  const out: DerivedRsvpAuditEntry[] = [];
  for (const p of participants) {
    if (!p || !p.id || !p.user_id || !p.joined_at) continue;
    if (logged.has(p.user_id)) continue;
    const base = {
      actor_id: p.user_id,
      field: "rsvp" as const,
      created_at: p.joined_at,
    };
    const status = String(p.status ?? "");
    if (status === "left" || status === "kicked") {
      out.push({
        ...base,
        id: `participant-join:${p.id}`,
        prev_value: null,
        new_value: "in",
        summary: "Joined the session",
      });
      out.push({
        ...base,
        id: `participant-out:${p.id}`,
        prev_value: "in",
        new_value: "out",
        summary: status === "kicked" ? "Removed from the session by the host" : "Left the session",
      });
    } else if (status === "waitlist") {
      out.push({
        ...base,
        id: `participant-join:${p.id}`,
        prev_value: null,
        new_value: "pending",
        summary: "Joined the waitlist",
      });
    } else if (status === "joined" || status === "attended") {
      out.push({
        ...base,
        id: `participant-join:${p.id}`,
        prev_value: null,
        new_value: "in",
        summary: "Joined the session",
      });
    }
    // Any other status (no_show, removed, ...) is left out rather than guessed.
  }
  return out;
}
