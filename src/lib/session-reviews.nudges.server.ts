type HostNudgeInput = {
  sessionId: string;
  userId: string;
  supabase: any;
};

/** The roster columns this path reads. `moderation_status` is nullable: missing means active. */
type ParticipantNudgeRow = {
  user_id: string;
  status: string;
  attended_at: string | null;
  moderation_status?: string | null;
};

// Keep aligned with T140's submit_session_review 14-day eligibility window.
const REVIEW_WINDOW_MS = 14 * 24 * 60 * 60 * 1000;

/**
 * Ask players who were actually in the session for an honest review.
 *
 * Who is eligible (owner rule 2026-10-26): a `joined` row, or an `attended` row
 * carrying its check-in stamp. Joined players may leave unverified feedback,
 * but eligible joined non-host reviews may attest community attendance for
 * +40 XP under A89/A95, not QR-verified physical attendance. An `attended` row without `attended_at` lacks QR proof. Rows whose moderation status is
 * anything but `active` (blocked, removed) are skipped, and the host is never
 * asked. Each player receives at most one push; legacy attempt keys remain
 * recognized so upgrades preserve the cap.
 */
export async function requestSessionReviewNudgesForHost({
  sessionId,
  userId,
  supabase,
}: HostNudgeInput) {
  const { data: session, error: sessionError } = await supabase
    .from("sessions")
    .select("id,title,host_id,end_at")
    .eq("id", sessionId)
    .maybeSingle();

  if (sessionError) throw new Error(sessionError.message);
  if (!session || session.host_id !== userId) throw new Error("session_host_required");

  const endedAt = Date.parse(session.end_at ?? "");
  const now = Date.now();
  if (!Number.isFinite(endedAt) || endedAt > now || now - endedAt > REVIEW_WINDOW_MS) {
    throw new Error("review_window_closed");
  }

  // RLS intentionally limits roster/review reads. The host check above is
  // complete before the service client is loaded.
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  // The generated Database type predates the review migration; keep this one
  // new relation isolated behind a typed row projection until types regenerate.
  const reviewDb = supabaseAdmin as any;
  const nudgeKey = `session_review_nudge:${session.id}`;
  const recognizedNudgeKeys = [nudgeKey, `${nudgeKey}:1`, `${nudgeKey}:2`];
  const [participantsResult, reviewsResult, historyResult] = await Promise.all([
    supabaseAdmin
      .from("session_participants")
      .select("user_id,status,attended_at,moderation_status")
      .eq("session_id", session.id),
    reviewDb.from("session_reviews").select("reviewer_id").eq("session_id", session.id),
    supabaseAdmin
      .from("notification_history")
      .select("user_id,dedupe_key")
      .in("dedupe_key", recognizedNudgeKeys),
  ]);

  for (const result of [participantsResult, reviewsResult, historyResult]) {
    if (result.error) throw new Error(result.error.message);
  }

  const reviewRows = (reviewsResult.data ?? []) as Array<{ reviewer_id: string }>;
  const reviewed = new Set(reviewRows.map((row) => row.reviewer_id));
  const eligible = Array.from(
    new Set<string>(
      (participantsResult.data ?? [])
        .filter((row: ParticipantNudgeRow) => {
          if (!row.user_id || row.user_id === session.host_id) return false;
          if ((row.moderation_status ?? "active") !== "active") return false;
          // joined: eligible for feedback, but neither joining nor reviewing verifies attendance.
          // attended: only with the QR check-in stamp, so a stale status cannot invite.
          return row.status === "joined" || (row.status === "attended" && !!row.attended_at);
        })
        .map((row: ParticipantNudgeRow) => row.user_id),
    ),
  ).filter((playerId) => !reviewed.has(playerId));

  const alreadyNudged = new Set<string>();
  for (const row of (historyResult.data ?? []) as Array<{
    user_id: string;
    dedupe_key: string | null;
  }>) {
    if (row.user_id) alreadyNudged.add(row.user_id);
  }

  const recipients = eligible.filter((playerId) => !alreadyNudged.has(playerId));

  const { notifyUsers } = await import("@/lib/notify.server");
  const notificationResult =
    recipients.length > 0
      ? await notifyUsers({
          userIds: recipients,
          category: "sessions",
          title: "How was your session?",
          body: `Share honest feedback about ${session.title || "your session"}. Any rating is welcome.`,
          url: `/sessions/${session.id}`,
          dedupeKey: nudgeKey,
          source: "requestSessionReviewNudges",
        })
      : null;
  const notified = notificationResult?.history ?? 0;
  const capReached = eligible.length > 0 && recipients.length === 0;
  const ok = notificationResult?.ok ?? true;

  return { ok, notified, capReached };
}
