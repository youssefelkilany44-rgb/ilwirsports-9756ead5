/**
 * Quick player identity — lightweight server fn returning the data
 * needed by the PlayerQuickSheet (avatar, name, sport badges, mutual
 * context). Cached 5min on the client.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const Input = z.object({ userId: z.string().uuid() });

export type PlayerQuickProfile = {
  id: string;
  display_name: string | null;
  username: string | null;
  avatar_url: string | null;
  display_tier: string | null;
  bio: string | null;
  member_since: string;
  city: string | null;
  is_verified: boolean;
  can_organize: boolean;
  sports: Array<{ id: string; name: string; skill_level: string; positions: string[] | null }>;
  clubs: Array<{ id: string; name: string; avatar_url: string | null }>;
  /**
   * Active Flex seasons and who the player carries into each. `club: null`
   * means Independent, which is a real answer and the common one.
   */
  competing: Array<{
    seasonId: string;
    leagueId: string | null;
    leagueName: string | null;
    sport: string | null;
    club: { id: string; name: string } | null;
  }>;
  mutual: {
    sessions_together: number;
    shared_clubs: Array<{ id: string; name: string }>;
    mutual_friends: number;
    is_self: boolean;
  };
  stats: {
    sessions_joined: number;
    sessions_hosted: number;
  };
  /**
   * Public-safe identity snapshot — sourced from `leaderboard_entries`
   * (RLS-readable to all authenticated users). Powers IdentityStatsStrip
   * on PlayerQuickSheet + the full /u/$handle hero. Read-only.
   */
  identity: {
    total_xp: number;
    level: number;
    tier_name: string; // Rookie / Rising / Vanguard / Champion / Legend
    best_rank: number | null; // min rank across all-time boards
  };
  edge: {
    friend_status: "pending" | "accepted" | "blocked" | null;
    friend_direction: "out" | "in" | null;
    is_following: boolean;
    followed_by: boolean;
    last_seen_at: string | null;
  };
};

function tierNameFromLevel(level: number): string {
  if (level >= 20) return "Legend";
  if (level >= 12) return "Champion";
  if (level >= 6) return "Vanguard";
  if (level >= 3) return "Rising";
  return "Rookie";
}

function levelFromTotalXp(xp: number): number {
  // Mirror of `src/lib/xp-utils.ts` levelFromXp — kept inline here to avoid
  // pulling client utils into the server-fn module graph. Single source of
  // truth still lives in xp-utils.ts; if the curve changes, update both.
  const safe = Math.max(0, xp | 0);
  let level = 1,
    acc = 0;
  const costForLevel = (l: number): number => {
    if (l < 10) {
      let n = 200;
      for (let i = 1; i < l; i++) n = Math.round(n * 1.25);
      return n;
    }
    if (l < 20) return 1400;
    return 2200;
  };
  let need = costForLevel(1);
  while (acc + need <= safe) {
    acc += need;
    level++;
    need = costForLevel(level);
  }
  return level;
}

export const getPlayerQuickProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: z.infer<typeof Input>) => Input.parse(d))
  .handler(async ({ data, context }): Promise<PlayerQuickProfile> => {
    const { supabase, userId: viewerId } = context as any;
    const targetId = data.userId;
    const isSelf = targetId === viewerId;

    const [
      profileRes,
      privateRes,
      sportsRes,
      clubsRes,
      joinedRes,
      hostedRes,
      friendshipRes,
      followingRes,
      followedByRes,
      presenceRes,
      lbRes,
      flexRes,
    ] = await Promise.all([
      supabase
        .from("profiles")
        .select(
          "id, display_name, username, avatar_url, bio, created_at, display_tier, is_verified, can_organize",
        )
        .eq("id", targetId)
        .maybeSingle(),
      // profiles_private might be RLS-blocked for other users — silently skip
      supabase
        .from("profiles_private")
        .select("preferred_city, location")
        .eq("id", targetId)
        .maybeSingle(),
      supabase
        .from("user_sports")
        .select("sport_id, skill_level, positions, sports(id, name)")
        .eq("user_id", targetId),
      supabase
        .from("club_members")
        .select("club_id, clubs(id, name, avatar_url:logo_url)")
        .eq("user_id", targetId)
        .limit(8),
      supabase
        .from("session_participants")
        .select("session_id", { count: "exact", head: true })
        .eq("user_id", targetId)
        .in("status", ["joined", "attended"]),
      supabase
        .from("sessions")
        .select("id", { count: "exact", head: true })
        .eq("host_id", targetId),
      isSelf
        ? Promise.resolve({ data: null })
        : supabase
            .from("friendships")
            .select("status, requester_id, addressee_id")
            .or(
              `and(requester_id.eq.${viewerId},addressee_id.eq.${targetId}),and(requester_id.eq.${targetId},addressee_id.eq.${viewerId})`,
            )
            .maybeSingle(),
      isSelf
        ? Promise.resolve({ count: 0 })
        : supabase
            .from("follows")
            .select("follower_id", { head: true, count: "exact" })
            .eq("follower_id", viewerId)
            .eq("followee_id", targetId),
      isSelf
        ? Promise.resolve({ count: 0 })
        : supabase
            .from("follows")
            .select("follower_id", { head: true, count: "exact" })
            .eq("follower_id", targetId)
            .eq("followee_id", viewerId),
      supabase.from("user_presence").select("last_seen_at").eq("user_id", targetId).maybeSingle(),
      // Public-safe identity signals (leaderboard_entries RLS = read-all).
      supabase
        .from("leaderboard_entries")
        .select("board_type, period, scope_type, scope_value, score, rank")
        .eq("user_id", targetId)
        .limit(64),
      // Who this player represents in each active Flex season. Distinct from
      // `clubs` above: membership is who you belong to, affiliation is whose
      // name is on your results. Someone can be in three clubs and represent
      // one — or belong to three and enter as Independent.
      supabase
        .from("flex_players")
        .select(
          "season_id, status, clubs:clubs(id, name), league_seasons:league_seasons(name, leagues:leagues(id, name, sport))",
        )
        .eq("user_id", targetId)
        .eq("status", "active")
        .limit(8),
    ]);

    if (!profileRes.data) {
      throw new Error("Profile not found");
    }
    const profile = profileRes.data as any;
    const priv = (privateRes.data ?? null) as any;

    // Mutual sessions: count sessions the viewer also participates in
    let sessionsTogether = 0;
    let sharedClubs: Array<{ id: string; name: string }> = [];
    if (!isSelf) {
      const { data: targetSessions } = await supabase
        .from("session_participants")
        .select("session_id")
        .eq("user_id", targetId)
        .in("status", ["joined", "attended"])
        .limit(500);
      const targetSessionIds = (targetSessions ?? []).map((r: any) => r.session_id);
      if (targetSessionIds.length) {
        const { count } = await supabase
          .from("session_participants")
          .select("session_id", { count: "exact", head: true })
          .eq("user_id", viewerId)
          .in("session_id", targetSessionIds)
          .in("status", ["joined", "attended"]);
        sessionsTogether = count ?? 0;
      }

      const targetClubIds = (clubsRes.data ?? []).map((r: any) => r.club_id);
      if (targetClubIds.length) {
        const { data: viewerInClubs } = await supabase
          .from("club_members")
          .select("club_id, clubs(id, name)")
          .eq("user_id", viewerId)
          .in("club_id", targetClubIds);
        sharedClubs = (viewerInClubs ?? [])
          .map((r: any) => r.clubs)
          .filter(Boolean)
          .map((c: any) => ({ id: c.id, name: c.name }));
      }
    }

    // Mutual friends: intersect viewer's accepted friends with target's
    // accepted friends. Cheap, no schema change. Self-view skipped.
    let mutualFriends = 0;
    if (!isSelf) {
      const accepted = async (uid: string) => {
        const { data } = await supabase
          .from("friendships")
          .select("requester_id, addressee_id, status")
          .or(`requester_id.eq.${uid},addressee_id.eq.${uid}`)
          .eq("status", "accepted");
        return new Set<string>(
          (data ?? []).map((r: any) => (r.requester_id === uid ? r.addressee_id : r.requester_id)),
        );
      };
      const [a, b] = await Promise.all([accepted(viewerId), accepted(targetId)]);
      a.delete(targetId);
      b.delete(viewerId);
      let n = 0;
      for (const id of a) if (b.has(id)) n++;
      mutualFriends = n;
    }

    const sports = (sportsRes.data ?? [])
      .map((r: any) => ({
        id: r.sports?.id ?? r.sport_id,
        name: r.sports?.name ?? "Sport",
        skill_level: r.skill_level ?? "beginner",
        positions: r.positions ?? null,
      }))
      .filter((s: any) => !!s.id);

    const clubs = (clubsRes.data ?? [])
      .map((r: any) => r.clubs)
      .filter(Boolean)
      .map((c: any) => ({ id: c.id, name: c.name, avatar_url: c.avatar_url ?? null }));

    // Identity snapshot from leaderboard_entries (public-readable).
    // Use the all-time global XP board as the canonical "total XP" — falls
    // back to 0 if the target has no entries yet. Best rank scans all-time
    // boards for the lowest (best) rank achieved.
    const lbRows: any[] = (lbRes as any)?.data ?? [];
    const xpRow = lbRows.find(
      (r) =>
        r.board_type === "xp" &&
        r.period === "all_time" &&
        r.scope_type === "global" &&
        r.scope_value === "all",
    );
    const totalXp = Number(xpRow?.score ?? 0) | 0;
    const level = levelFromTotalXp(totalXp);
    const allTimeRanks = lbRows
      .filter((r) => r.period === "all_time" && typeof r.rank === "number" && r.rank > 0)
      .map((r) => r.rank as number);
    const bestRank = allTimeRanks.length ? Math.min(...allTimeRanks) : null;

    return {
      id: profile.id,
      display_name: profile.display_name,
      username: profile.username,
      avatar_url: profile.avatar_url,
      display_tier: profile.display_tier ?? null,
      bio: profile.bio,
      member_since: profile.created_at,
      city: priv?.preferred_city ?? priv?.location ?? null,
      is_verified: !!profile.is_verified,
      can_organize: !!profile.can_organize,
      sports,
      clubs,
      competing: ((flexRes.data ?? []) as any[]).map((r) => ({
        seasonId: r.season_id as string,
        leagueId: (r.league_seasons?.leagues?.id ?? null) as string | null,
        leagueName: (r.league_seasons?.leagues?.name ?? null) as string | null,
        sport: (r.league_seasons?.leagues?.sport ?? null) as string | null,
        club: r.clubs ? { id: r.clubs.id as string, name: (r.clubs.name ?? "Club") as string } : null,
      })),
      mutual: {
        sessions_together: sessionsTogether,
        shared_clubs: sharedClubs,
        mutual_friends: mutualFriends,
        is_self: isSelf,
      },
      stats: {
        sessions_joined: joinedRes.count ?? 0,
        sessions_hosted: hostedRes.count ?? 0,
      },
      identity: {
        total_xp: totalXp,
        level,
        tier_name: tierNameFromLevel(level),
        best_rank: bestRank,
      },
      edge: {
        friend_status: (friendshipRes as any)?.data?.status ?? null,
        friend_direction: (friendshipRes as any)?.data
          ? (friendshipRes as any).data.requester_id === viewerId
            ? "out"
            : "in"
          : null,
        is_following: ((followingRes as any)?.count ?? 0) > 0,
        followed_by: ((followedByRes as any)?.count ?? 0) > 0,
        last_seen_at: (presenceRes as any)?.data?.last_seen_at ?? null,
      },
    };
  });
