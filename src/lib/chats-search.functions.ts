/**
 * Phase 4 — Intelligent chats-tab universal search.
 *
 * Single server fn that searches across players, clubs, and sessions in
 * one round-trip and returns lightweight result rows with mutual context
 * (shared clubs / sessions together) for player matches so the chats tab
 * can render rich, community-aware results.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const Input = z.object({
  q: z.string().trim().min(1).max(80),
});

export type ChatSearchPlayer = {
  kind: "player";
  id: string;
  display_name: string | null;
  username: string | null;
  avatar_url: string | null;
  display_tier: string | null;
  is_friend: boolean;
  mutual_sessions: number;
  shared_clubs: number;
};

export type ChatSearchClub = {
  kind: "club";
  id: string;
  name: string;
  slug: string;
  logo_url: string | null;
  member_count: number;
  is_member: boolean;
};

export type ChatSearchSession = {
  kind: "session";
  id: string;
  title: string;
  venue_name: string | null;
  start_at: string;
  is_participant: boolean;
};

export type ChatSearchResults = {
  players: ChatSearchPlayer[];
  clubs: ChatSearchClub[];
  sessions: ChatSearchSession[];
};

const PLAYER_LIMIT = 8;
const CLUB_LIMIT = 6;
const SESSION_LIMIT = 6;

export const searchChatsUniverse = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: z.infer<typeof Input>) => Input.parse(d))
  .handler(async ({ data, context }): Promise<ChatSearchResults> => {
    const { supabase, userId } = context as any;
    const raw = data.q.trim();
    if (!raw) return { players: [], clubs: [], sessions: [] };
    const like = `%${raw.replace(/[%_]/g, (m) => `\\${m}`)}%`;
    const handle = raw.replace(/^@/, "");
    const handleLike = `%${handle.replace(/[%_]/g, (m) => `\\${m}`)}%`;

    const [playersRes, clubsRes, sessionsRes, myClubsRes, myFriendsRes] =
      await Promise.all([
        supabase
          .from("profiles")
          .select("id, display_name, username, avatar_url, display_tier")
          .or(`display_name.ilike.${like},username.ilike.${handleLike}`)
          .neq("id", userId)
          .limit(PLAYER_LIMIT),
        supabase
          .from("clubs")
          .select("id, name, slug, logo_url, member_count")
          .ilike("name", like)
          .limit(CLUB_LIMIT),
        supabase
          .from("sessions")
          .select("id, title, venue_name, start_at, status, visibility")
          .ilike("title", like)
          .eq("visibility", "public")
          .neq("status", "cancelled")
          .order("start_at", { ascending: false })
          .limit(SESSION_LIMIT),
        supabase.from("club_members").select("club_id").eq("user_id", userId),
        supabase
          .from("friendships")
          .select("requester_id, addressee_id, status")
          .or(`requester_id.eq.${userId},addressee_id.eq.${userId}`)
          .eq("status", "accepted"),
      ]);

    const myClubIds = new Set<string>(
      (myClubsRes.data ?? []).map((r: any) => r.club_id),
    );
    const friendIds = new Set<string>(
      (myFriendsRes.data ?? []).map((f: any) =>
        f.requester_id === userId ? f.addressee_id : f.requester_id,
      ),
    );

    const playerIds = (playersRes.data ?? []).map((p: any) => p.id);
    const sessionIds = (sessionsRes.data ?? []).map((s: any) => s.id);

    // Mutual context for player rows: shared clubs + sessions together
    const [mutualClubsRes, mySessionsRes, theirSessionsRes, myParticipantRes] =
      playerIds.length
        ? await Promise.all([
            supabase
              .from("club_members")
              .select("user_id, club_id")
              .in("user_id", playerIds)
              .in(
                "club_id",
                myClubIds.size ? Array.from(myClubIds) : ["00000000-0000-0000-0000-000000000000"],
              ),
            supabase
              .from("session_participants")
              .select("session_id")
              .eq("user_id", userId)
              .in("status", ["joined", "attended"]),
            supabase
              .from("session_participants")
              .select("user_id, session_id")
              .in("user_id", playerIds)
              .in("status", ["joined", "attended"]),
            sessionIds.length
              ? supabase
                  .from("session_participants")
                  .select("session_id")
                  .eq("user_id", userId)
                  .in("session_id", sessionIds)
              : Promise.resolve({ data: [] }),
          ])
        : [
            { data: [] },
            { data: [] },
            { data: [] },
            sessionIds.length
              ? await supabase
                  .from("session_participants")
                  .select("session_id")
                  .eq("user_id", userId)
                  .in("session_id", sessionIds)
              : { data: [] },
          ];

    const mySessionSet = new Set<string>(
      (mySessionsRes.data ?? []).map((r: any) => r.session_id),
    );
    const sharedClubsByUser = new Map<string, number>();
    for (const r of mutualClubsRes.data ?? []) {
      sharedClubsByUser.set(r.user_id, (sharedClubsByUser.get(r.user_id) ?? 0) + 1);
    }
    const mutualSessionsByUser = new Map<string, number>();
    for (const r of theirSessionsRes.data ?? []) {
      if (mySessionSet.has(r.session_id)) {
        mutualSessionsByUser.set(
          r.user_id,
          (mutualSessionsByUser.get(r.user_id) ?? 0) + 1,
        );
      }
    }
    const myParticipantSet = new Set<string>(
      (myParticipantRes.data ?? []).map((r: any) => r.session_id),
    );

    const players: ChatSearchPlayer[] = (playersRes.data ?? []).map((p: any) => ({
      kind: "player",
      id: p.id,
      display_name: p.display_name,
      username: p.username,
      avatar_url: p.avatar_url,
      display_tier: p.display_tier ?? null,
      is_friend: friendIds.has(p.id),
      mutual_sessions: mutualSessionsByUser.get(p.id) ?? 0,
      shared_clubs: sharedClubsByUser.get(p.id) ?? 0,
    }));

    // Rank: friends first, then mutual context strength, then name
    players.sort((a, b) => {
      if (a.is_friend !== b.is_friend) return a.is_friend ? -1 : 1;
      const sa = a.mutual_sessions * 2 + a.shared_clubs;
      const sb = b.mutual_sessions * 2 + b.shared_clubs;
      if (sa !== sb) return sb - sa;
      return (a.display_name ?? "").localeCompare(b.display_name ?? "");
    });

    const clubs: ChatSearchClub[] = (clubsRes.data ?? []).map((c: any) => ({
      kind: "club",
      id: c.id,
      name: c.name,
      slug: c.slug,
      logo_url: c.logo_url,
      member_count: c.member_count ?? 0,
      is_member: myClubIds.has(c.id),
    }));

    const sessions: ChatSearchSession[] = (sessionsRes.data ?? []).map((s: any) => ({
      kind: "session",
      id: s.id,
      title: s.title,
      venue_name: s.venue_name,
      start_at: s.start_at,
      is_participant: myParticipantSet.has(s.id),
    }));

    return { players, clubs, sessions };
  });
