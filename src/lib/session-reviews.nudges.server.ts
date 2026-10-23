type HostNudgeInput = {
  sessionId: string;
  userId: string;
  supabase: any;
};

const REVIEW_WINDOW_MS = 14 * 24 * 60 * 60 * 1000;

/**
 * Ask QR-attended players for an honest review. Each attendee can receive at
 * most two nudge events; notifyUsers' per-user dedupe key makes retries safe.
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
  const nudgeKeys = [1, 2].map((attempt) => `session_review_nudge:${session.id}:${attempt}`);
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
      .in("dedupe_key", nudgeKeys),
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

  const attemptsByPlayer = new Map<string, Set<string>>();
  for (const row of (historyResult.data ?? []) as Array<{ user_id: string; dedupe_key: string | null }>) {
    if (!row.user_id || !row.dedupe_key) continue;
    const attempts = attemptsByPlayer.get(row.user_id) ?? new Set<string>();
    attempts.add(row.dedupe_key);
    attemptsByPlayer.set(row.user_id, attempts);
  }

  const recipientsByAttempt = new Map<number, string[]>([[1, []], [2, []]]);
  for (const playerId of eligible) {
    const sentKeys = attemptsByPlayer.get(playerId) ?? new Set<string>();
    const nextAttempt = nudgeKeys.findIndex((key) => !sentKeys.has(key));
    if (nextAttempt >= 0) recipientsByAttempt.get(nextAttempt + 1)!.push(playerId);
  }

  const { notifyUsers } = await import("@/lib/notify.server");
  const notificationResults = await Promise.all(
    Array.from(recipientsByAttempt, ([attempt, userIds]) => ({ attempt, userIds }))
      .filter(({ userIds }) => userIds.length > 0)
      .map(({ attempt, userIds }) => notifyUsers({
        userIds,
        category: "sessions",
        title: "How was your session?",
        body: `Share honest feedback about ${session.title || "your session"}. Any rating is welcome.`,
        url: `/sessions/${session.id}`,
        dedupeKey: nudgeKeys[attempt - 1],
        source: "requestSessionReviewNudges",
      })),
  );
  const notified = notificationResults.reduce((count, result) => count + (result.history ?? 0), 0);
  const capReached = eligible.length > 0 && notificationResults.length === 0;
  const ok = notificationResults.every((result) => result.ok);

  return { ok, notified, capReached };
}
