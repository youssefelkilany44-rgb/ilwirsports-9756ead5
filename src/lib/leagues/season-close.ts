/**
 * Season close: the organizer's season-closed notification contract.
 *
 * The close engines live in one place each: `runLeagueSeasonClose`
 * (leagues.functions.ts, team leagues) and `runFlexSeasonClose`
 * (flex-leagues.functions.ts, flex leagues). The scheduled auto-close
 * (leagues/season-auto-close.server.ts) runs those engines; this module only
 * tells the organizer that the season closed.
 *
 * Contract C4 (004-ilwir-experience-expansion) & FR-080/081/082/E20.
 */

export type SeasonCloseNotificationStatus =
  | { status: "sent"; notificationId: string }
  | { status: "skipped"; reason: "no_organizer" | "no_league" }
  | { status: "failed"; error: string };

/**
 * T003-031 / FR-003-031: organizer season-closed notification.
 *
 * Enqueues one `season_closed` notification to the league organizer with a
 * per-season dedupe key, so a retried close can never double-notify. Returns
 * an observable status — failures carry the error message, never throw into
 * the close path.
 */
export async function enqueueSeasonCloseNotification(
  sb: any,
  input: { seasonId: string; leagueId: string | null; seasonName: string | null },
): Promise<SeasonCloseNotificationStatus> {
  const { seasonId, leagueId, seasonName } = input;
  try {
    if (!leagueId) return { status: "skipped", reason: "no_league" };
    const { data: league } = await sb
      .from("leagues")
      .select("organizer_user_id, organizer_id, name")
      .eq("id", leagueId)
      .maybeSingle();
    // organizer_id is the column the close guards check, so it is the fallback when the
    // newer organizer_user_id is empty.
    const leagueRow = league as {
      organizer_user_id?: string | null;
      organizer_id?: string | null;
      name?: string | null;
    } | null;
    const organizerUserId = leagueRow?.organizer_user_id ?? leagueRow?.organizer_id ?? null;
    if (!organizerUserId) return { status: "skipped", reason: "no_organizer" };
    const { enqueueNotification } = await import("@/lib/notify.server");
    const res = await enqueueNotification({
      userId: organizerUserId,
      category: "tournament",
      type: "season_closed",
      title: "Season closed",
      body: `${(league as { name?: string | null } | null)?.name ?? "Your league"} — ${seasonName ?? seasonId} is now closed. Final standings and playoff brackets are ready.`,
      link: "/leagues",
      dedupKey: `season.close.notif:${seasonId}`,
    });
    if (res.sent) return { status: "sent", notificationId: res.notificationId };
    return { status: "failed", error: res.reason };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    return { status: "failed", error: message };
  }
}
