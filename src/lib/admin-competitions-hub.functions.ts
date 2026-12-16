/**
 * Admin competitions hub — the five exception queues in one read.
 *
 * Every number is a live indexed count over real tables (same assert + head
 * count pattern as mission-control telemetry); every list is the shortest
 * actionable one. There is no "failed notifications" source table in the
 * schema, so that queue does not exist here — what IS real and operational
 * is the client-error feed (client_errors), which is what actually pages an
 * operator when a screen breaks.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { hasAdminAuthority } from "@/lib/require-admin.server";

async function assertAdmin(userId: string, surface: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin
    .from("user_roles")
    .select("role")
    .eq("user_id", userId);
  if (error) throw new Error("Role check failed");
  const roles = ((data ?? []) as any[]).map((r) => r.role);
  if (!hasAdminAuthority(roles)) throw new Error("Admin access required");
}

async function count(sb: any, table: string, build: (q: any) => any): Promise<number> {
  const { count: n, error } = await build(
    sb.from(table).select("id", { count: "exact", head: true }),
  );
  // Never put the table name or the raw Postgres message in front of a staff
  // member: the log keeps both, the caller gets a stable code.
  if (error) { console.error("competitions hub count failed", table, error.message); throw new Error("hub_count_failed"); }
  return n ?? 0;
}

export const getMatchExceptionsHub = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { userId } = context as any;
    await assertAdmin(userId, "competitions_hub");
    const { supabaseAdmin: sb } = await import("@/integrations/supabase/client.server");

    const since24h = new Date(Date.now() - 86_400_000).toISOString();

    const [
      approvalsLeagues,
      approvalsTournaments,
      pendingPayments,
      openDisputes,
      activeFlexMatchesCount,
      openSheetDisputes,
      missingLeagueScores,
      missingTournamentScores,
      clientErrors24h,
    ] = await Promise.all([
      count(sb, "leagues", (q) => q.eq("review_status", "pending_review")),
      count(sb, "tournaments", (q) => q.eq("review_status", "pending_review")),
      count(sb, "league_teams", (q) => q.eq("status", "pending_payment")),
      count(sb, "flex_matches", (q) => q.eq("status", "disputed")),
      count(sb, "flex_matches", (q) => q.in("status", ["proposed", "accepted"])),
      // A Team League dispute lives on a different column entirely. A captain
      // objecting to a score sheet sets league_fixtures.sheet_status, and
      // counting only flex_matches meant every one of those was invisible to
      // the operator who is supposed to resolve them.
      count(sb, "league_fixtures", (q) => q.eq("sheet_status", "disputed")),
      count(sb, "league_fixtures", (q) =>
        q.eq("status", "scheduled").lt("scheduled_at", new Date().toISOString()),
      ),
      count(sb, "tournament_matches", (q) =>
        q.lt("scheduled_at", new Date().toISOString()).is("completed_at", null),
      ),
      count(sb, "client_errors", (q) => q.gte("created_at", since24h)),
    ]);

    // The actionable rows behind the counts — capped, newest first. Each
    // dispute carries its reported sets + reporter so the override modal
    // shows the EVIDENCE, not just the quarrel.
    const [disputeRows, sheetDisputeRows, missingRows, draftLeagues, activeFlexMatchRows] = await Promise.all([
      sb
        .from("flex_matches")
        .select(
          // dispute_note lives on flex_match_results, not flex_matches —
          // selecting it from the parent row is a PostgREST 400.
          "id, scheduled_at, " +
            "side_a:flex_players!flex_matches_side_a_player_id_fkey(user_id, profiles(display_name)), " +
            "side_b:flex_players!flex_matches_side_b_player_id_fkey(user_id, profiles(display_name)), " +
            "season:league_seasons(id, name, league:leagues(id, name)), " +
            "result:flex_match_results(dispute_note, sets, reported_at, status)",
        )
        .eq("status", "disputed")
        .order("scheduled_at", { ascending: false, nullsFirst: false })
        .limit(10),
      // sheet_status ships in migration 20260831070000 and is not in the
      // generated types until the owner re-generates them — same cast window
      // as the listing_kind reads in clubs.functions.ts.
      (sb.from("league_fixtures") as any)
        .select(
          "id, round, scheduled_at, sheet_dispute_note, season:league_seasons(id, name, league:leagues(id, name))",
        )
        .eq("sheet_status", "disputed")
        .order("sheet_disputed_at", { ascending: false, nullsFirst: false })
        .limit(10),
      sb
        .from("league_fixtures")
        .select(
          "id, round, scheduled_at, season:league_seasons(id, name, league:leagues(id, name))",
        )
        .eq("status", "scheduled")
        .lt("scheduled_at", new Date().toISOString())
        .order("scheduled_at", { ascending: true })
        .limit(10),
      sb
        .from("leagues")
        .select("id, name, review_status, status")
        .eq("status", "draft")
        .order("created_at", { ascending: false })
        .limit(10),
      sb
        .from("flex_matches")
        .select(
          "id, status, scheduled_at, " +
            "side_a:flex_players!flex_matches_side_a_player_id_fkey(user_id, profiles(display_name)), " +
            "side_b:flex_players!flex_matches_side_b_player_id_fkey(user_id, profiles(display_name)), " +
            "season:league_seasons(id, name, league:leagues(id, name))",
        )
        .in("status", ["proposed", "accepted"])
        .order("scheduled_at", { ascending: true, nullsFirst: false })
        .limit(10),
    ]);

    if (activeFlexMatchRows.error) throw new Error("Active Flex matches could not be loaded.");

    return {
      counts: {
        approvals: (approvalsLeagues ?? 0) + (approvalsTournaments ?? 0),
        pendingPayments: pendingPayments ?? 0,
        openDisputes: (openDisputes ?? 0) + (openSheetDisputes ?? 0),
        activeFlexMatches: activeFlexMatchesCount ?? 0,
        missingScores: (missingLeagueScores ?? 0) + (missingTournamentScores ?? 0),
        clientErrors24h: clientErrors24h ?? 0,
      },
      disputes: ((disputeRows.data ?? []) as any[]).map((d) => ({
        ...d,
        result: toOneDisputeResult(d.result),
      })),
      sheetDisputes: (sheetDisputeRows.data ?? []) as any[],
      missing: (missingRows.data ?? []) as any[],
      draftLeagues: (draftLeagues.data ?? []) as any[],
      activeFlexMatches: (activeFlexMatchRows.data ?? []) as any[],
    };
  });

export type FlexDisputeResult = {
  dispute_note: string | null;
  sets: Array<{ a: number; b: number }> | null;
  reported_at: string | null;
  status: string | null;
} | null;

/**
 * PostgREST embeds a UNIQUE-FK reverse relation as a one-to-one OBJECT
 * (resource_embedding one-to-one), but callers may also hand us a
 * single-element array (older client shapes) or null (no result row yet).
 * Normalize once at this boundary so renderers never index into the wrong
 * shape — `result[0]` on an object silently hides the dispute note.
 */
export function toOneDisputeResult(
  v: FlexDisputeResult | FlexDisputeResult[] | null | undefined,
): FlexDisputeResult {
  if (Array.isArray(v)) return (v[0] ?? null) as FlexDisputeResult;
  return (v ?? null) as FlexDisputeResult;
}

/** Set scoreline for an admin override — same shape the organizer enters. */
const SET_SCORE_SCHEMA = z.object({
  a: z.number().int().min(0),
  b: z.number().int().min(0),
});

/** Admin override on the flexible-ladder dispute chain.
 *
 *  The organizer resolve fn gates on organizer-of-the-league and runs on its
 *  own authed client; an admin override cannot reuse it (a nested server-fn
 *  call carries no middleware context), so this mirrors its write order
 *  exactly — results row first, then the match flag, then the participant
 *  notification — through the service client. Same columns, same dedupe key. */
export const adminResolveFlexDispute = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        match_id: z.string().uuid(),
        winner_side: z.enum(["a", "b"]),
        sets: z.array(SET_SCORE_SCHEMA).min(1).max(7),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { userId } = context as any;
    await assertAdmin(userId, "competitions_hub_resolve");
    const { supabaseAdmin: sb } = await import("@/integrations/supabase/client.server");

    const { data: match, error: mErr } = await sb
      .from("flex_matches")
      .select(
        "id, status, season_id, " +
          "side_a:flex_players!flex_matches_side_a_player_id_fkey(user_id), " +
          "side_b:flex_players!flex_matches_side_b_player_id_fkey(user_id), " +
          "partner_a:flex_players!flex_matches_partner_a_id_fkey(user_id), " +
          "partner_b:flex_players!flex_matches_partner_b_id_fkey(user_id)",
      )
      .eq("id", data.match_id)
      .maybeSingle();
    if (mErr || !match) throw new Error("match_not_found");

    const { data: result } = await sb
      .from("flex_match_results")
      .select("id, status")
      .eq("match_id", data.match_id)
      .maybeSingle();
    if (!result) throw new Error("result_not_found");

    const { error: upErr } = await sb
      .from("flex_match_results")
      .update({
        status: "confirmed",
        winner_side: data.winner_side,
        sets: data.sets,
        confirmed_by: userId,
        confirmed_at: new Date().toISOString(),
        dispute_note: null,
      })
      .eq("id", result.id);
    if (upErr) { console.error("competitions hub confirm failed", upErr.message); throw new Error("hub_confirm_failed"); }
    await sb.from("flex_matches").update({ status: "confirmed" }).eq("id", data.match_id);

    const m: any = match;
    const participants = [
      m.side_a?.user_id,
      m.side_b?.user_id,
      m.partner_a?.user_id,
      m.partner_b?.user_id,
    ].filter(Boolean) as string[];
    try {
      const [{ data: seasonRow }, { flexLeaguePath }, { notifyUsers }] = await Promise.all([
        sb.from("league_seasons").select("league_id").eq("id", m.season_id).maybeSingle(),
        import("@/lib/flex-links"),
        import("@/lib/notify.server"),
      ]);
      const leagueId = (seasonRow as any)?.league_id as string | undefined;
      await notifyUsers({
        userIds: participants,
        category: "sessions",
        title: "Dispute resolved by ILWIR",
        body: "A disputed result was reviewed and finalized.",
        url: flexLeaguePath(leagueId),
        event: "flex_match_confirmed",
        dedupeKey: `flex_dispute_resolved:${data.match_id}`,
      } as any);
    } catch {
      /* notify is best-effort; the resolution itself is committed */
    }

    // Audit trail: an admin override on a disputed result must say who did
    // it, same surface convention as every other admin write.
    try {
      await sb.from("admin_audit_log").insert({
        actor_id: userId,
        action: "flex_dispute_resolved",
        resource_type: "flex_match",
        resource_id: data.match_id,
        metadata: {
          winner_side: data.winner_side,
          sets: data.sets,
          at: new Date().toISOString(),
        },
      } as any);
    } catch {
      /* audit insert must never block the resolution */
    }
    return { ok: true };
  });

