/**
 * Phase 5 — Mutual context everywhere.
 *
 * Batch server fn returning, for a list of target userIds, the viewer's
 * mutual context with each: sessions played together + shared clubs +
 * friendship status. Used inline by session participant rows, chat
 * headers, and search rows so every player surface feels community-aware.
 *
 * Designed for small N (≤30 ids per call). Cached client-side for 5 min.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const Input = z.object({
  userIds: z.array(z.string().uuid()).min(1).max(60),
});

export type MutualContext = {
  sessions_together: number;
  shared_clubs: number;
  is_friend: boolean;
};

export type MutualContextMap = Record<string, MutualContext>;

export const getMutualContextBatch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: z.infer<typeof Input>) => Input.parse(d))
  .handler(async ({ data, context }): Promise<MutualContextMap> => {
    const { supabase, userId } = context as any;
    const targets = Array.from(new Set(data.userIds)).filter((id) => id !== userId);
    const result: MutualContextMap = {};
    if (!targets.length) return result;

    const [myClubsRes, mySessionsRes, friendsRes] = await Promise.all([
      supabase.from("club_members").select("club_id").eq("user_id", userId),
      supabase
        .from("session_participants")
        .select("session_id")
        .eq("user_id", userId)
        .in("status", ["joined", "attended"]),
      supabase
        .from("friendships")
        .select("requester_id, addressee_id, status")
        .or(`requester_id.eq.${userId},addressee_id.eq.${userId}`)
        .eq("status", "accepted"),
    ]);

    const myClubIds = (myClubsRes.data ?? []).map((r: any) => r.club_id);
    const mySessionIds = (mySessionsRes.data ?? []).map((r: any) => r.session_id);
    const friendSet = new Set<string>(
      (friendsRes.data ?? []).map((f: any) =>
        f.requester_id === userId ? f.addressee_id : f.requester_id,
      ),
    );

    const [sharedClubsRes, sharedSessionsRes] = await Promise.all([
      myClubIds.length
        ? supabase
            .from("club_members")
            .select("user_id, club_id")
            .in("user_id", targets)
            .in("club_id", myClubIds)
        : Promise.resolve({ data: [] }),
      mySessionIds.length
        ? supabase
            .from("session_participants")
            .select("user_id, session_id")
            .in("user_id", targets)
            .in("session_id", mySessionIds)
            .in("status", ["joined", "attended"])
        : Promise.resolve({ data: [] }),
    ]);

    for (const id of targets) {
      result[id] = { sessions_together: 0, shared_clubs: 0, is_friend: friendSet.has(id) };
    }
    for (const r of (sharedClubsRes as any).data ?? []) {
      const e = result[r.user_id];
      if (e) e.shared_clubs += 1;
    }
    for (const r of (sharedSessionsRes as any).data ?? []) {
      const e = result[r.user_id];
      if (e) e.sessions_together += 1;
    }
    return result;
  });
