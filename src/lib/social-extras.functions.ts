/**
 * Phase 7 — Social extras: pending friend requests, suggestions,
 * activity feed, and presence batch lookup.
 *
 * All functions are viewer-scoped (require auth) and respect RLS via
 * the auth-middleware Supabase client.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type FriendRequestRow = {
  request_id: string;
  user_id: string;
  display_name: string | null;
  username: string | null;
  avatar_url: string | null;
  display_tier: string | null;
  is_verified: boolean;
  created_at: string;
};

export const listIncomingFriendRequests = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<FriendRequestRow[]> => {
    const { supabase, userId } = context as any;
    const { data: rows, error } = await supabase
      .from("friendships")
      .select("id, requester_id, created_at")
      .eq("addressee_id", userId)
      .eq("status", "pending")
      .order("created_at", { ascending: false })
      .limit(30);
    if (error) throw new Error(error.message);
    const ids = (rows ?? []).map((r: any) => r.requester_id);
    if (!ids.length) return [];
    const { data: profiles } = await supabase
      .from("profiles")
      .select("id, display_name, username, avatar_url, display_tier, is_verified")
      .in("id", ids);
    const pmap = new Map<string, any>((profiles ?? []).map((p: any) => [p.id, p]));
    return (rows ?? []).map((r: any) => {
      const p = pmap.get(r.requester_id);
      return {
        request_id: r.id,
        user_id: r.requester_id,
        display_name: p?.display_name ?? null,
        username: p?.username ?? null,
        avatar_url: p?.avatar_url ?? null,
        display_tier: p?.display_tier ?? null,
        is_verified: !!p?.is_verified,
        created_at: r.created_at,
      } satisfies FriendRequestRow;
    });
  });

export type SuggestedPerson = {
  user_id: string;
  display_name: string | null;
  username: string | null;
  avatar_url: string | null;
  display_tier: string | null;
  mutual_friends: number;
  shared_clubs: number;
  sessions_together: number;
  reason: string;
  last_seen_at: string | null;
};

/**
 * R157 — Server-side exclusion of internal QA / E2E / smoke / throwaway accounts
 * from "People you might know". Deliberately preserves real players such as
 * `hamano_mcpe` (never filters `mcp`/`mcpe`/`mcb` handles).
 */
export function isInternalQaProfile(profile: {
  username?: string | null;
  display_name?: string | null;
}): boolean {
  const u = (profile.username ?? "").trim().toLowerCase();
  const d = (profile.display_name ?? "").trim().toLowerCase();
  if (/^(qa[_\-.]|e2e[_\-.]|ilwir_e2e|ilwir_test|throwaway|qa\.release|smoke[_\-.])/.test(u)) {
    return true;
  }
  if (/^(qa\s+(buyer|player|club|admin|host|member|test|release)|e2e\s+|ilwir\s+e2e|throwaway\s+)/.test(d)) {
    return true;
  }
  return false;
}

export const suggestPeopleYouMightKnow = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<SuggestedPerson[]> => {
    const { supabase, userId } = context as any;

    // Existing friendships (any state) to exclude
    const { data: friendships } = await supabase
      .from("friendships")
      .select("requester_id, addressee_id, status")
      .or(`requester_id.eq.${userId},addressee_id.eq.${userId}`);
    const exclude = new Set<string>([userId]);
    const acceptedFriends = new Set<string>();
    for (const f of friendships ?? []) {
      const other = f.requester_id === userId ? f.addressee_id : f.requester_id;
      exclude.add(other);
      if (f.status === "accepted") acceptedFriends.add(other);
    }

    // Friends of friends
    const fofCounts = new Map<string, number>();
    if (acceptedFriends.size > 0) {
      const { data: fof } = await supabase
        .from("friendships")
        .select("requester_id, addressee_id, status")
        .eq("status", "accepted")
        .or(
          `requester_id.in.(${[...acceptedFriends].join(",")}),addressee_id.in.(${[...acceptedFriends].join(",")})`,
        );
      for (const f of fof ?? []) {
        const a = f.requester_id;
        const b = f.addressee_id;
        const candidate = acceptedFriends.has(a) ? b : a;
        if (exclude.has(candidate)) continue;
        fofCounts.set(candidate, (fofCounts.get(candidate) ?? 0) + 1);
      }
    }

    // Shared clubs
    const { data: myClubs } = await supabase
      .from("club_members")
      .select("club_id")
      .eq("user_id", userId);
    const myClubIds = (myClubs ?? []).map((r: any) => r.club_id);
    const sharedClubsCount = new Map<string, number>();
    if (myClubIds.length) {
      const { data: peers } = await supabase
        .from("club_members")
        .select("user_id, club_id")
        .in("club_id", myClubIds);
      for (const m of peers ?? []) {
        if (exclude.has(m.user_id)) continue;
        sharedClubsCount.set(m.user_id, (sharedClubsCount.get(m.user_id) ?? 0) + 1);
      }
    }

    // Sessions together (recent)
    const { data: mySessions } = await supabase
      .from("session_participants")
      .select("session_id")
      .eq("user_id", userId)
      .in("status", ["joined", "attended"])
      .order("joined_at", { ascending: false })
      .limit(50);
    const mySessionIds = (mySessions ?? []).map((r: any) => r.session_id);
    const sessionsTogetherCount = new Map<string, number>();
    if (mySessionIds.length) {
      const { data: co } = await supabase
        .from("session_participants")
        .select("user_id, session_id")
        .in("session_id", mySessionIds)
        .in("status", ["joined", "attended"]);
      for (const m of co ?? []) {
        if (exclude.has(m.user_id)) continue;
        sessionsTogetherCount.set(m.user_id, (sessionsTogetherCount.get(m.user_id) ?? 0) + 1);
      }
    }

    // Merge candidates and score
    const all = new Set<string>([
      ...fofCounts.keys(),
      ...sharedClubsCount.keys(),
      ...sessionsTogetherCount.keys(),
    ]);
    if (!all.size) return [];

    const scored = [...all].map((id) => {
      const mf = fofCounts.get(id) ?? 0;
      const sc = sharedClubsCount.get(id) ?? 0;
      const st = sessionsTogetherCount.get(id) ?? 0;
      const score = mf * 3 + st * 2 + sc;
      return { id, mf, sc, st, score };
    });
    scored.sort((a, b) => b.score - a.score);
    // Fetch a wider candidate window so filtering out internal QA/E2E accounts never starves real suggestions.
    const top = scored.slice(0, 30);
    const ids = top.map((s) => s.id);

    const [profilesRes, presenceRes] = await Promise.all([
      supabase
        .from("profiles")
        .select("id, display_name, username, avatar_url, display_tier")
        .in("id", ids),
      supabase.from("user_presence").select("user_id, last_seen_at").in("user_id", ids),
    ]);
    const pmap = new Map<string, any>((profilesRes.data ?? []).map((p: any) => [p.id, p]));
    const presence = new Map<string, string>(
      (presenceRes.data ?? []).map((p: any) => [p.user_id, p.last_seen_at]),
    );

    return (top
      .map((s): SuggestedPerson | null => {
        const p = pmap.get(s.id);
        if (!p || isInternalQaProfile(p)) return null;
        const reason =
          s.mf > 0
            ? `${s.mf} mutual friend${s.mf === 1 ? "" : "s"}`
            : s.st > 0
              ? `${s.st}× played together`
              : `${s.sc} shared club${s.sc === 1 ? "" : "s"}`;
        return {
          user_id: s.id,
          display_name: p.display_name ?? null,
          username: p.username ?? null,
          avatar_url: p.avatar_url ?? null,
          display_tier: p.display_tier ?? null,
          mutual_friends: s.mf,
          shared_clubs: s.sc,
          sessions_together: s.st,
          reason,
          last_seen_at: presence.get(s.id) ?? null,
        };
      })
      .filter(Boolean) as SuggestedPerson[]).slice(0, 12);
  });

export type ActivityItem = {
  id: string;
  kind: "session_join" | "new_friend";
  at: string;
  actor: {
    user_id: string;
    display_name: string | null;
    username: string | null;
    avatar_url: string | null;
    display_tier: string | null;
    last_seen_at: string | null;
  };
  // For session_join
  session?: {
    id: string;
    title: string;
    start_at: string;
    venue_name: string | null;
  };
  // For new_friend
  other?: {
    user_id: string;
    display_name: string | null;
    avatar_url: string | null;
    display_tier: string | null;
  };
};

export const getFriendActivity = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({ limit: z.number().int().min(1).max(30).optional() })
      .optional()
      .parse(d ?? {}),
  )
  .handler(async ({ data, context }): Promise<ActivityItem[]> => {
    const { supabase, userId } = context as any;
    const limit = data?.limit ?? 12;

    // Find my friends
    const { data: friendships } = await supabase
      .from("friendships")
      .select("requester_id, addressee_id")
      .eq("status", "accepted")
      .or(`requester_id.eq.${userId},addressee_id.eq.${userId}`);
    const friendIds = (friendships ?? []).map((f: any) =>
      f.requester_id === userId ? f.addressee_id : f.requester_id,
    );
    if (!friendIds.length) return [];

    const since = new Date(Date.now() - 7 * 86400_000).toISOString();

    const [joinsRes, newFriendsRes, profilesRes, presenceRes] = await Promise.all([
      supabase
        .from("session_participants")
        .select("id, user_id, session_id, joined_at, status")
        .in("user_id", friendIds)
        .gte("joined_at", since)
        .in("status", ["joined", "attended"])
        .order("joined_at", { ascending: false })
        .limit(limit * 2),
      supabase
        .from("friendships")
        .select("id, requester_id, addressee_id, updated_at")
        .eq("status", "accepted")
        .or(`requester_id.in.(${friendIds.join(",")}),addressee_id.in.(${friendIds.join(",")})`)
        .gte("updated_at", since)
        .order("updated_at", { ascending: false })
        .limit(limit * 2),
      supabase
        .from("profiles")
        .select("id, display_name, username, avatar_url, display_tier")
        .in("id", friendIds),
      supabase.from("user_presence").select("user_id, last_seen_at").in("user_id", friendIds),
    ]);

    const profileMap = new Map<string, any>((profilesRes.data ?? []).map((p: any) => [p.id, p]));
    const presenceMap = new Map<string, string>(
      (presenceRes.data ?? []).map((p: any) => [p.user_id, p.last_seen_at]),
    );

    // Sessions lookup
    const sessionIds = Array.from(new Set((joinsRes.data ?? []).map((r: any) => r.session_id)));
    let sessionMap = new Map<string, any>();
    if (sessionIds.length) {
      const { data: sess } = await supabase
        .from("sessions")
        .select("id, title, start_at, venue_name, visibility")
        .in("id", sessionIds)
        .eq("visibility", "public");
      sessionMap = new Map((sess ?? []).map((s: any) => [s.id, s]));
    }

    // Other-profile lookup for new_friend rows
    const otherIds = new Set<string>();
    for (const f of newFriendsRes.data ?? []) {
      const friendSide = friendIds.includes(f.requester_id) ? f.addressee_id : f.requester_id;
      if (friendSide !== userId) otherIds.add(friendSide);
    }
    let otherProfileMap = new Map<string, any>();
    if (otherIds.size) {
      const { data: others } = await supabase
        .from("profiles")
        .select("id, display_name, avatar_url, display_tier")
        .in("id", [...otherIds]);
      otherProfileMap = new Map((others ?? []).map((p: any) => [p.id, p]));
    }

    const items: ActivityItem[] = [];

    for (const r of joinsRes.data ?? []) {
      const s = sessionMap.get(r.session_id);
      if (!s) continue;
      const actor = profileMap.get(r.user_id);
      if (!actor) continue;
      items.push({
        id: `j-${r.id}`,
        kind: "session_join",
        at: r.joined_at,
        actor: {
          user_id: r.user_id,
          display_name: actor.display_name ?? null,
          username: actor.username ?? null,
          avatar_url: actor.avatar_url ?? null,
          display_tier: actor.display_tier ?? null,
          last_seen_at: presenceMap.get(r.user_id) ?? null,
        },
        session: {
          id: s.id,
          title: s.title,
          start_at: s.start_at,
          venue_name: s.venue_name ?? null,
        },
      });
    }

    for (const f of newFriendsRes.data ?? []) {
      const actorId = friendIds.includes(f.requester_id) ? f.requester_id : f.addressee_id;
      const otherId = actorId === f.requester_id ? f.addressee_id : f.requester_id;
      if (otherId === userId) continue;
      const actor = profileMap.get(actorId);
      if (!actor) continue;
      const other = otherProfileMap.get(otherId);
      items.push({
        id: `f-${f.id}`,
        kind: "new_friend",
        at: f.updated_at,
        actor: {
          user_id: actorId,
          display_name: actor.display_name ?? null,
          username: actor.username ?? null,
          avatar_url: actor.avatar_url ?? null,
          display_tier: actor.display_tier ?? null,
          last_seen_at: presenceMap.get(actorId) ?? null,
        },
        other: other
          ? {
              user_id: otherId,
              display_name: other.display_name ?? null,
              avatar_url: other.avatar_url ?? null,
              display_tier: other.display_tier ?? null,
            }
          : undefined,
      });
    }

    items.sort((a, b) => +new Date(b.at) - +new Date(a.at));
    return items.slice(0, limit);
  });

export const getPresenceBatch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ userIds: z.array(z.string().uuid()).min(1).max(80) }).parse(d))
  .handler(async ({ data, context }): Promise<Record<string, string | null>> => {
    const { supabase } = context as any;
    const { data: rows } = await supabase
      .from("user_presence")
      .select("user_id, last_seen_at")
      .in("user_id", data.userIds);
    const out: Record<string, string | null> = {};
    for (const id of data.userIds) out[id] = null;
    for (const r of rows ?? []) out[r.user_id] = r.last_seen_at;
    return out;
  });
