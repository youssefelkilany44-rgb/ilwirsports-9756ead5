/**
 * E2E fixtures — bell-badge Part 4 verification slice.
 *
 * Privileged server functions that exist ONLY to let the Playwright suite
 * reliably create a club → league → tournament and read a user's bell
 * counts. Guarded by:
 *  1. `requireSupabaseAuth` (caller must be signed in).
 *  2. `process.env.E2E_FIXTURES_ENABLED === '1'` (CI-only).
 *  3. Caller must have the 'admin' role.
 *
 * Disable by leaving E2E_FIXTURES_ENABLED unset in production.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

async function assertGate(context: { supabase: any; userId: string }) {
  if (process.env.E2E_FIXTURES_ENABLED !== "1") {
    throw new Response("Disabled", { status: 403 });
  }
  const { data: isAdmin, error } = await context.supabase.rpc("has_role", {
    _user_id: context.userId,
    _role: "admin",
  });
  if (error || !isAdmin) throw new Response("Forbidden", { status: 403 });
}

export const e2eCreateClub = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ name: z.string().min(1) }).parse(d))
  .handler(async ({ data, context }) => {
    await assertGate(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const slug = `e2e-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const { data: club, error } = await supabaseAdmin
      .from("clubs")
      .insert({ name: data.name, slug, owner_id: context.userId, is_public: true })
      .select("id")
      .single();
    if (error) throw new Response(error.message, { status: 500 });
    return { clubId: club.id };
  });

export const e2eAddClubMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ clubId: z.string().uuid(), userId: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertGate(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("club_members")
      .upsert({ club_id: data.clubId, user_id: data.userId, role: "member" });
    if (error) throw new Response(error.message, { status: 500 });
    return { ok: true };
  });

export const e2ePublishLeague = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ clubId: z.string().uuid(), name: z.string().min(1) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertGate(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const slug = `e2e-lg-${Date.now()}`;
    // Insert directly with status=open so the publish trigger fans out
    // notifications to every club_members row.
    const { data: league, error } = await supabaseAdmin
      .from("leagues")
      .insert({
        name: data.name,
        slug,
        sport: "football",
        organizer_id: context.userId,
        organizer_user_id: context.userId,
        club_id: data.clubId,
        status: "open",
        format: "round_robin",
        sport_config: {},
      })
      .select("id")
      .single();
    if (error) throw new Response(error.message, { status: 500 });
    return { leagueId: league.id };
  });

export const e2ePublishTournament = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ clubId: z.string().uuid(), name: z.string().min(1) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertGate(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: t, error } = await supabaseAdmin
      .from("tournaments")
      .insert({
        name: data.name,
        club_id: data.clubId,
        created_by: context.userId,
        status: "open",
        format: "single_elim",
        max_teams: 8,
      })
      .select("id")
      .single();
    if (error) throw new Response(error.message, { status: 500 });
    return { tournamentId: t.id };
  });

export const e2eReadBellCounts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ userId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertGate(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { count, error } = await supabaseAdmin
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", data.userId)
      .eq("type", "club_competition_published")
      .is("read_at", null);
    if (error) throw new Response(error.message, { status: 500 });
    return { club_competition_published: count ?? 0 };
  });

export const e2eReadLatestNotification = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ userId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertGate(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: rows, error } = await supabaseAdmin
      .from("notifications")
      .select("id, type, title, body, link, created_at")
      .eq("user_id", data.userId)
      .order("created_at", { ascending: false })
      .limit(1);
    if (error) throw new Response(error.message, { status: 500 });
    return { row: rows?.[0] ?? null };
  });

/**
 * Pre-test cleanup — wipes ALL `club_competition_published` notifications
 * for the test member and deletes any leftover `e2e-*` clubs the test
 * owner created (cascades members/leagues/tournaments via the same
 * order as `e2eResetClub`). Safe to run before every CI suite to clear
 * state left over from a crashed previous run.
 */
export const e2eGlobalCleanupMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ memberUserId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertGate(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    await supabaseAdmin
      .from("notifications")
      .delete()
      .eq("user_id", data.memberUserId)
      .eq("type", "club_competition_published");

    // Owner = caller. Find leftover e2e-* clubs they own and tear them down.
    const { data: stale } = await supabaseAdmin
      .from("clubs")
      .select("id")
      .eq("owner_id", context.userId)
      .like("slug", "e2e-%");
    const ids = (stale ?? []).map((r) => r.id);
    if (ids.length) {
      await supabaseAdmin.from("tournaments").delete().in("club_id", ids);
      await supabaseAdmin.from("leagues").delete().in("club_id", ids);
      await supabaseAdmin.from("club_members").delete().in("club_id", ids);
      await supabaseAdmin.from("clubs").delete().in("id", ids);
    }
    return { ok: true, clubsDeleted: ids.length };
  });

export const e2eResetClub = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        clubId: z.string().uuid(),
        memberUserId: z.string().uuid().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertGate(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // Order matters — children before parents.
    // Clear any notifications fanned out by the publish triggers for this
    // club before deleting the club itself, so member state is pristine
    // for the next test run regardless of FK cascade behaviour.
    if (data.memberUserId) {
      await supabaseAdmin
        .from("notifications")
        .delete()
        .eq("user_id", data.memberUserId)
        .eq("type", "club_competition_published")
        .contains("data", { club_id: data.clubId });
    } else {
      await supabaseAdmin
        .from("notifications")
        .delete()
        .eq("type", "club_competition_published")
        .contains("data", { club_id: data.clubId });
    }
    await supabaseAdmin.from("tournaments").delete().eq("club_id", data.clubId);
    await supabaseAdmin.from("leagues").delete().eq("club_id", data.clubId);
    await supabaseAdmin.from("club_members").delete().eq("club_id", data.clubId);
    await supabaseAdmin.from("clubs").delete().eq("id", data.clubId);
    return { ok: true };
  });

export const e2eVerifyClubReset = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        clubId: z.string().uuid(),
        memberUserId: z.string().uuid().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertGate(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const head = { count: "exact" as const, head: true };
    const [club, leagues, tournaments, members, notifications] = await Promise.all([
      supabaseAdmin.from("clubs").select("id", head).eq("id", data.clubId),
      supabaseAdmin.from("leagues").select("id", head).eq("club_id", data.clubId),
      supabaseAdmin.from("tournaments").select("id", head).eq("club_id", data.clubId),
      supabaseAdmin.from("club_members").select("club_id", head).eq("club_id", data.clubId),
      data.memberUserId
        ? supabaseAdmin
            .from("notifications")
            .select("id", head)
            .eq("user_id", data.memberUserId)
            .eq("type", "club_competition_published")
            .contains("data", { club_id: data.clubId })
        : supabaseAdmin
            .from("notifications")
            .select("id", head)
            .eq("type", "club_competition_published")
            .contains("data", { club_id: data.clubId }),
    ]);
    return {
      club: club.count ?? 0,
      leagues: leagues.count ?? 0,
      tournaments: tournaments.count ?? 0,
      members: members.count ?? 0,
      notifications: notifications.count ?? 0,
    };
  });

/**
 * Rich failure dump — returns latest notifications for the member plus
 * raw counts/rows for leagues, tournaments, club_members tied to the
 * club. Used by the Playwright teardown when verification fails so the
 * CI log shows exactly what leaked.
 */
export const e2eDebugDumpClub = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        clubId: z.string().uuid(),
        memberUserId: z.string().uuid().optional(),
        limit: z.number().int().min(1).max(50).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertGate(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const limit = data.limit ?? 10;
    const notifications = data.memberUserId
      ? (
          await supabaseAdmin
            .from("notifications")
            .select("id, type, title, body, link, created_at, read_at")
            .eq("user_id", data.memberUserId)
            .order("created_at", { ascending: false })
            .limit(limit)
        ).data ?? []
      : [];
    const [leagues, tournaments, members] = await Promise.all([
      supabaseAdmin
        .from("leagues")
        .select("id, name, status, club_id, created_at")
        .eq("club_id", data.clubId),
      supabaseAdmin
        .from("tournaments")
        .select("id, name, status, club_id, created_at")
        .eq("club_id", data.clubId),
      supabaseAdmin
        .from("club_members")
        .select("club_id, user_id, role")
        .eq("club_id", data.clubId),
    ]);
    return {
      clubId: data.clubId,
      memberUserId: data.memberUserId ?? null,
      notifications,
      leagues: leagues.data ?? [],
      tournaments: tournaments.data ?? [],
      members: members.data ?? [],
    };
  });
