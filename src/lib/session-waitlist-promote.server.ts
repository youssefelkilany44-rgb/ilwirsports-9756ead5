/**
 * Promote waitlisted players into seats that a capacity increase just opened.
 *
 * promote_next_waitlist_player is service_role only and atomic: it takes the
 * session row lock, checks capacity and returns the promoted user id, or NULL
 * when there is nothing to promote or no free seat. So calling it in a loop
 * until NULL is safe: it can never over-fill, and a lost race returns NULL.
 */
export const MAX_PROMOTIONS_PER_EDIT = 200;

type RpcClient = {
  rpc: (
    fn: string,
    args: Record<string, unknown>,
  ) => PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>;
};

export async function promoteWaitlistAfterCapacityIncrease(
  admin: RpcClient,
  sessionId: string,
  sessionTitle: string | null,
): Promise<string[]> {
  const promoted: string[] = [];
  for (let i = 0; i < MAX_PROMOTIONS_PER_EDIT; i++) {
    const { data, error } = await admin.rpc("promote_next_waitlist_player", {
      p_session_id: sessionId,
    });
    if (error) {
      console.warn("[capacity-promote] promotion failed:", error.message);
      break;
    }
    if (typeof data !== "string" || !data) break;
    promoted.push(data);
  }
  if (promoted.length) {
    try {
      const { enqueueNotification } = await import("@/lib/notify.server");
      for (const userId of promoted) {
        try {
          await enqueueNotification({
            userId,
            category: "session_reminder",
            type: "waitlist_promoted",
            title: "You're in!",
            body: `A spot opened up for ${sessionTitle ?? "the session"}. You've been promoted from the waitlist.`,
            link: `/sessions/${sessionId}`,
            dedupKey: `waitlist-promote:${sessionId}:${userId}`,
            priority: 8,
          });
        } catch {
          /* notification is best-effort */
        }
      }
    } catch {
      /* notify module unavailable: seats are still filled */
    }
  }
  return promoted;
}
