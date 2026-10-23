type HostNudgeInput = {
  sessionId: string;
  userId: string;
  supabase: any;
};

// Keep aligned with T140's submit_session_review 14-day eligibility window.
const REVIEW_WINDOW_MS = 14 * 24 * 60 * 60 * 1000;

/**
 * Ask QR-attended players for an honest review. Each attendee receives at most
 * one push; legacy attempt keys remain recognized so upgrades preserve the cap.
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
      .select("user_id,status,attended_at")
      .eq("session_id", session.id),
    reviewDb
      .from("session_reviews")
      .select("reviewer_id")
      .eq("session_id", session.id),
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
  const eligible = Array.from(new Set<string>(
    (participantsResult.data ?? [])
      .filter((row: { user_id: string; status: unknown; attended_at: string | null }) =>
        row.user_id && row.user_id !== session.host_id && row.status === "attended" && !!row.attended_at,
      )
      .map((row: { user_id: string }) => row.user_id),
  )).filter((playerId) => !reviewed.has(playerId));

  const alreadyNudged = new Set<string>();
  for (const row of (historyResult.data ?? []) as Array<{ user_id: string; dedupe_key: string | null }>) {
    if (row.user_id) alreadyNudged.add(row.user_id);
  }

  const recipients = eligible.filter((playerId) => !alreadyNudged.has(playerId));

  const { notifyUsers } = await import("@/lib/notify.server");
  const notificationResult = recipients.length > 0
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
