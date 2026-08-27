/**
 * Social graph: friendships + follows + presence.
 *
 * - Friendships are bidirectional with explicit pending/accepted/blocked states.
 * - Follows are one-way and public.
 * - Presence is a soft-online indicator updated via heartbeat.
 */
import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";


const UserIdInput = z.object({ userId: z.string().uuid() });

export type FriendshipStatus = "pending" | "accepted" | "blocked";

export type SocialEdge = {
  friend_status: FriendshipStatus | null;
  /** "out" = viewer requested target; "in" = target requested viewer; null otherwise */
  friend_direction: "out" | "in" | null;
  is_following: boolean;
  followed_by: boolean;
  last_seen_at: string | null;
};

/** Lightweight edge lookup for a single (viewer, target) pair. */
export const getSocialEdge = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: z.infer<typeof UserIdInput>) => UserIdInput.parse(d))
  .handler(async ({ data, context }): Promise<SocialEdge> => {
    const { supabase, userId: viewerId } = context as any;
    const targetId = data.userId;
    if (targetId === viewerId) {
      return {
        friend_status: null,
        friend_direction: null,
        is_following: false,
        followed_by: false,
        last_seen_at: null,
      };
    }

    const [friendshipRes, followingRes, followedByRes, presenceRes] = await Promise.all([
      supabase
        .from("friendships")
        .select("status, requester_id, addressee_id")
        .or(
          `and(requester_id.eq.${viewerId},addressee_id.eq.${targetId}),and(requester_id.eq.${targetId},addressee_id.eq.${viewerId})`,
        )
        .maybeSingle(),
      supabase
        .from("follows")
        .select("follower_id", { head: true, count: "exact" })
        .eq("follower_id", viewerId)
        .eq("followee_id", targetId),
      supabase
        .from("follows")
        .select("follower_id", { head: true, count: "exact" })
        .eq("follower_id", targetId)
        .eq("followee_id", viewerId),
      supabase.from("user_presence").select("last_seen_at").eq("user_id", targetId).maybeSingle(),
    ]);

    let friend_status: FriendshipStatus | null = null;
    let friend_direction: "out" | "in" | null = null;
    if (friendshipRes.data) {
      friend_status = friendshipRes.data.status as FriendshipStatus;
      friend_direction = friendshipRes.data.requester_id === viewerId ? "out" : "in";
    }

    return {
      friend_status,
      friend_direction,
      is_following: (followingRes.count ?? 0) > 0,
      followed_by: (followedByRes.count ?? 0) > 0,
      last_seen_at: presenceRes.data?.last_seen_at ?? null,
    };
  });

export const requestFriend = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: z.infer<typeof UserIdInput>) => UserIdInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId: viewerId } = context as any;
    if (data.userId === viewerId) throw new Error("Cannot friend yourself");

    // If target previously requested viewer, accept it directly.
    const { data: existing } = await supabase
      .from("friendships")
      .select("id, status, requester_id, addressee_id")
      .or(
        `and(requester_id.eq.${viewerId},addressee_id.eq.${data.userId}),and(requester_id.eq.${data.userId},addressee_id.eq.${viewerId})`,
      )
      .maybeSingle();

    if (existing) {
      if (existing.status === "blocked") throw new Error("Cannot send request");
      if (existing.status === "pending" && existing.addressee_id === viewerId) {
        const { error } = await supabase
          .from("friendships")
          .update({ status: "accepted" })
          .eq("id", existing.id);
        if (error) throw new Error(error.message);
        return { status: "accepted" as FriendshipStatus };
      }
      return { status: existing.status as FriendshipStatus };
    }

    const { error } = await supabase.from("friendships").insert({
      requester_id: viewerId,
      addressee_id: data.userId,
      status: "pending",
    });
    if (error) throw new Error(error.message);

    // Mirror decidePayment's notify pattern: in-app row + push.
    try {
      const { data: me } = await supabase
        .from("profiles")
        .select("display_name, username")
        .eq("id", viewerId)
        .maybeSingle();
      const requesterName = (me as any)?.display_name || (me as any)?.username || "Someone";
      const title = "New friend request";
      const body = `${requesterName} wants to connect on ILWIR`;
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      await supabaseAdmin.from("notifications").insert({
        user_id: data.userId,
        type: "friend_request",
        title,
        body,
        link: "/notifications#requests",
      });
      const { notifyUsers } = await import("@/lib/notify.server");
      await notifyUsers({
        userIds: [data.userId],
        category: "general",
        title,
        body,
        url: "/notifications#requests",
        source: "social.requestFriend",
        event: "friend_request",
        dedupeKey: `friend_request:${viewerId}:${data.userId}`,
      });
    } catch (e) {
      console.warn("[requestFriend] notify failed", (e as Error).message);
    }

    return { status: "pending" as FriendshipStatus };
  });

export const respondFriend = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { userId: string; accept: boolean }) =>
    z.object({ userId: z.string().uuid(), accept: z.boolean() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId: viewerId } = context as any;
    const { data: row } = await supabase
      .from("friendships")
      .select("id")
      .eq("requester_id", data.userId)
      .eq("addressee_id", viewerId)
      .eq("status", "pending")
      .maybeSingle();
    if (!row) throw new Error("No pending request");
    if (data.accept) {
      const { error } = await supabase
        .from("friendships")
        .update({ status: "accepted" })
        .eq("id", row.id);
      if (error) throw new Error(error.message);
      return { status: "accepted" as FriendshipStatus };
    }
    const { error } = await supabase.from("friendships").delete().eq("id", row.id);
    if (error) throw new Error(error.message);
    return { status: null };
  });

export const unfriend = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: z.infer<typeof UserIdInput>) => UserIdInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId: viewerId } = context as any;
    const { error } = await supabase
      .from("friendships")
      .delete()
      .or(
        `and(requester_id.eq.${viewerId},addressee_id.eq.${data.userId}),and(requester_id.eq.${data.userId},addressee_id.eq.${viewerId})`,
      );
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const toggleFollow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { userId: string; follow: boolean }) =>
    z.object({ userId: z.string().uuid(), follow: z.boolean() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId: viewerId } = context as any;
    if (data.userId === viewerId) throw new Error("Cannot follow yourself");
    if (data.follow) {
      const { error } = await supabase
        .from("follows")
        .upsert(
          { follower_id: viewerId, followee_id: data.userId },
          { onConflict: "follower_id,followee_id", ignoreDuplicates: true },
        );
      if (error) throw new Error(error.message);
      return { is_following: true };
    }
    const { error } = await supabase
      .from("follows")
      .delete()
      .eq("follower_id", viewerId)
      .eq("followee_id", data.userId);
    if (error) throw new Error(error.message);
    return { is_following: false };
  });

// Presence heartbeat is best-effort telemetry: it must NEVER throw a 401
// Response (that surfaces as "[object Response]" + blank screen when the
// session is stale/expired). So it authenticates itself and fails soft.
export const heartbeatPresence = createServerFn({ method: "POST" }).handler(async () => {
  try {
    const SUPABASE_URL = process.env.SUPABASE_URL;
    const SUPABASE_PUBLISHABLE_KEY = process.env.SUPABASE_PUBLISHABLE_KEY;
    if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) return { ok: false as const, at: null };

    const authHeader = getRequestHeader("authorization");
    const token = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    if (!token) return { ok: false as const, at: null };

    const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
    });
    const { data: claimsData } = await supabase.auth.getClaims(token);
    const viewerId = claimsData?.claims?.sub;
    if (!viewerId) return { ok: false as const, at: null };

    const now = new Date().toISOString();
    // user_presence has own-row INSERT/UPDATE policies scoped to auth.uid(),
    // so the RLS-scoped user client is sufficient (no service role needed).
    const { error } = await supabase
      .from("user_presence")
      .upsert(
        { user_id: viewerId, last_seen_at: now, status: "online", updated_at: now },
        { onConflict: "user_id" },
      );
    if (error) return { ok: false as const, at: null };
    return { ok: true as const, at: now };
  } catch {
    return { ok: false as const, at: null };
  }
});


export type FriendListEntry = {
  id: string;
  display_name: string | null;
  username: string | null;
  avatar_url: string | null;
  is_verified: boolean;
  display_tier: string | null;
  status: FriendshipStatus;
  direction: "out" | "in" | "mutual";
  last_seen_at: string | null;
};

export const listFriends = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { filter?: "accepted" | "pending_in" | "pending_out" } = {}) =>
    z.object({ filter: z.enum(["accepted", "pending_in", "pending_out"]).optional() }).parse(d),
  )
  .handler(async ({ data, context }): Promise<FriendListEntry[]> => {
    const { supabase, userId: viewerId } = context as any;
    const filter = data.filter ?? "accepted";
    let query = supabase
      .from("friendships")
      .select("requester_id, addressee_id, status, created_at");
    if (filter === "accepted") {
      query = query
        .eq("status", "accepted")
        .or(`requester_id.eq.${viewerId},addressee_id.eq.${viewerId}`);
    } else if (filter === "pending_in") {
      query = query.eq("status", "pending").eq("addressee_id", viewerId);
    } else {
      query = query.eq("status", "pending").eq("requester_id", viewerId);
    }
    const { data: rows, error } = await query.limit(200);
    if (error) throw new Error(error.message);

    const otherIds = (rows ?? []).map((r: any) =>
      r.requester_id === viewerId ? r.addressee_id : r.requester_id,
    );
    if (!otherIds.length) return [];

    const [profilesRes, presenceRes] = await Promise.all([
      supabase
        .from("profiles")
        .select("id, display_name, username, avatar_url, is_verified, display_tier")
        .in("id", otherIds),
      supabase.from("user_presence").select("user_id, last_seen_at").in("user_id", otherIds),
    ]);
    const profiles = new Map<string, any>((profilesRes.data ?? []).map((p: any) => [p.id, p]));
    const presence = new Map<string, string>(
      (presenceRes.data ?? []).map((p: any) => [p.user_id, p.last_seen_at]),
    );

    return (rows ?? [])
      .map((r: any): FriendListEntry | null => {
        const otherId = r.requester_id === viewerId ? r.addressee_id : r.requester_id;
        const p = profiles.get(otherId);
        if (!p) return null;
        return {
          id: otherId,
          display_name: p.display_name ?? null,
          username: p.username ?? null,
          avatar_url: p.avatar_url ?? null,
          is_verified: !!p.is_verified,
          display_tier: p.display_tier ?? null,
          status: r.status,
          direction:
            r.status === "accepted" ? "mutual" : r.requester_id === viewerId ? "out" : "in",
          last_seen_at: presence.get(otherId) ?? null,
        };
      })
      .filter(Boolean) as FriendListEntry[];
  });
