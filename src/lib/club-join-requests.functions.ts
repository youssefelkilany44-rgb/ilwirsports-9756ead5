/**
 * Asking to join a club, and the queue that answers.
 *
 * `joinClub` inserted a member row on tap, unconditionally, until
 * `clubs.is_recruiting` was given teeth. That made a club shuttable, but shut
 * and open were still the only two states. `clubs.join_policy`
 * (20260831090000) adds the middle one: a request the owner or a club admin
 * approves or declines.
 *
 * The rules are in the database — a trigger decides who may withdraw and who
 * may settle, and approving is one transaction so a request can never be
 * marked approved with no membership behind it. These functions are the door
 * and the notifications.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { CLUB_NOT_RECRUITING_MESSAGE } from "@/lib/clubs.functions";

export const JOIN_POLICIES = ["open", "request", "closed"] as const;
export type ClubJoinPolicy = (typeof JOIN_POLICIES)[number];

export const CLUB_STAFF_ONLY_MESSAGE =
  "Only the club owner or an admin can decide a join request.";

async function loadClub(supabase: any, clubId: string) {
  const { data } = await (supabase as any)
    .from("clubs")
    .select("id, name, owner_id, join_policy, is_recruiting")
    .eq("id", clubId)
    .maybeSingle();
  if (!data) throw new Error("Club not found");
  return data as {
    id: string;
    name: string;
    owner_id: string;
    join_policy: ClubJoinPolicy | null;
    is_recruiting: boolean | null;
  };
}

async function clubStaffIds(supabaseAdmin: any, clubId: string, ownerId: string | null) {
  const { data: admins } = await supabaseAdmin
    .from("club_members")
    .select("user_id, role")
    .eq("club_id", clubId)
    .in("role", ["admin", "owner"]);
  const ids = new Set<string>();
  if (ownerId) ids.add(ownerId);
  for (const a of admins ?? []) if (a.user_id) ids.add(a.user_id as string);
  return Array.from(ids);
}

async function notifySafe(args: {
  userIds: string[];
  title: string;
  body: string;
  url: string;
  event: string;
  dedupeKey: string;
}) {
  try {
    const ids = Array.from(new Set(args.userIds.filter(Boolean)));
    if (ids.length === 0) return;
    const { notifyUsers } = await import("@/lib/notify.server");
    await notifyUsers({
      userIds: ids,
      category: "clubs",
      title: args.title,
      body: args.body,
      url: args.url,
      source: "club-join-requests",
      event: args.event,
      dedupeKey: args.dedupeKey,
    });
  } catch (e) {
    console.warn("[club-join-requests] notify failed", (e as Error).message);
  }
}

/** Owner / club admin only. Switches the club between the three doors. */
export const setClubJoinPolicy = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ clubId: z.string().uuid(), policy: z.enum(JOIN_POLICIES) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    // RLS ("clubs update owner/admin") is the boundary; the exact count is what
    // makes a denied update fail rather than report a fabricated success.
    const { error, count } = await (supabase as any)
      .from("clubs")
      .update({ join_policy: data.policy }, { count: "exact" })
      .eq("id", data.clubId);
    if (error) throw new Error(error.message);
    if (count !== 1) {
      throw new Error("You can only change the join policy for clubs you administer.");
    }
    return { ok: true, policy: data.policy };
  });

export const requestToJoinClub = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({ clubId: z.string().uuid(), message: z.string().trim().max(500).optional() })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const club = await loadClub(supabase, data.clubId);

    if ((club.join_policy ?? "open") === "closed" || club.is_recruiting === false) {
      throw new Error(CLUB_NOT_RECRUITING_MESSAGE);
    }
    if ((club.join_policy ?? "open") === "open") {
      throw new Error("This club is open — you can join it directly.");
    }

    const { error } = await (supabase as any).from("club_join_requests").insert({
      club_id: data.clubId,
      user_id: userId,
      message: data.message?.trim() || null,
    });
    if (error) {
      if (/club_join_requests_one_open/.test(error.message)) {
        throw new Error("You already have a request waiting with this club.");
      }
      if (/already a member/i.test(error.message)) {
        throw new Error("You are already a member of this club.");
      }
      throw new Error(error.message);
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [staff, { data: me }] = await Promise.all([
      clubStaffIds(supabaseAdmin, data.clubId, club.owner_id),
      supabaseAdmin.from("profiles").select("display_name").eq("id", userId).maybeSingle(),
    ]);
    await notifySafe({
      userIds: staff.filter((id) => id !== userId),
      title: `${(me as any)?.display_name ?? "Someone"} asked to join ${club.name}`,
      body: data.message?.trim() || "Tap to approve or decline.",
      url: `/clubs/${data.clubId}/manage`,
      event: "club_join_requested",
      dedupeKey: `club_join_requested:${data.clubId}:${userId}`,
    });
    return { ok: true };
  });

export const withdrawJoinRequest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ requestId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { error, count } = await (supabase as any)
      .from("club_join_requests")
      .update({ status: "withdrawn" }, { count: "exact" })
      .eq("id", data.requestId)
      .eq("user_id", userId);
    if (error) throw new Error(error.message);
    if (count !== 1) throw new Error("That request is no longer open.");
    return { ok: true };
  });

export const listClubJoinRequests = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        clubId: z.string().uuid(),
        status: z.enum(["pending", "approved", "declined", "withdrawn"]).default("pending"),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    // The read policy already scopes this to the requester and the club's
    // staff, so a non-staff caller simply sees nothing rather than an error.
    const { data: rows, error } = await (supabase as any)
      .from("club_join_requests")
      .select(
        "id, user_id, message, status, created_at, decline_reason, profiles:profiles(display_name, avatar_url)",
      )
      .eq("club_id", data.clubId)
      .eq("status", data.status)
      .order("created_at", { ascending: true });
    if (error) throw new Error(error.message);
    return { requests: rows ?? [] };
  });

export const decideJoinRequest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        requestId: z.string().uuid(),
        approve: z.boolean(),
        reason: z.string().trim().max(500).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: req } = await (supabase as any)
      .from("club_join_requests")
      .select("id, club_id, user_id, status")
      .eq("id", data.requestId)
      .maybeSingle();
    if (!req) throw new Error("Request not found");
    if ((req as any).status !== "pending") throw new Error("That request has already been settled.");

    if (data.approve) {
      // One transaction: the membership and the settled request, or neither.
      const { error } = await supabase.rpc("approve_club_join_request" as never, {
        _request_id: data.requestId,
      } as never);
      if (error) throw new Error(error.message);
    } else {
      const { error, count } = await (supabase as any)
        .from("club_join_requests")
        .update(
          { status: "declined", decline_reason: data.reason?.trim() || null },
          { count: "exact" },
        )
        .eq("id", data.requestId);
      if (error) throw new Error(error.message);
      if (count !== 1) throw new Error(CLUB_STAFF_ONLY_MESSAGE);
    }

    const club = await loadClub(supabase, (req as any).club_id);
    await notifySafe({
      userIds: [(req as any).user_id],
      title: data.approve ? `You're in — ${club.name}` : `${club.name} declined your request`,
      body: data.approve
        ? "Tap to open the club."
        : data.reason?.trim() || "You can ask again later.",
      url: `/clubs/${(req as any).club_id}`,
      event: data.approve ? "club_join_approved" : "club_join_declined",
      dedupeKey: `club_join_decided:${data.requestId}`,
    });
    return { ok: true, approved: data.approve };
  });

/** The viewer's own open request for one club, so the button can say so. */
export const getMyJoinRequest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ clubId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: row } = await (supabase as any)
      .from("club_join_requests")
      .select("id, status, created_at, decline_reason")
      .eq("club_id", data.clubId)
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    return {
      request: (row ?? null) as {
        id: string;
        status: string;
        created_at: string;
        decline_reason: string | null;
      } | null,
    };
  });
