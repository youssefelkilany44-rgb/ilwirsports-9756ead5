/**
 * Season-close readiness — the checklist between "the button exists" and
 * "pressing it is sane".
 *
 * closeLeagueSeason sorts the standings and generates a knockout the instant an
 * authorised actor calls it. It does not ask whether the season is actually
 * over. This module is the ask: the counts that would make a bracket seeded
 * from a wrong table, computed read-only so the organiser can render the
 * checklist above the Close control and decide.
 *
 * STEP 0: league_teams has exactly one SELECT policy — "captain reads own" —
 * so a direct read returns zero rows for everyone else. Unpaid teams are
 * counted through the SECURITY DEFINER RPC list_public_league_teams, which is
 * also where team club identity comes from.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { listPublicLeagueTeams } from "@/lib/public-league-teams";

export type SeasonCloseReadiness = {
  /** Fixtures in the season whose status is not 'played'. */
  unplayedFixtures: number;
  /** Flex matches still proposed or accepted — a flex season has no fixtures. */
  flexUnplayed: number;
  /** Flex results a player has disputed and staff has not resolved. */
  flexDisputed: number;
  /** Fixtures a captain has objected to, with their note. */
  disputedSheets: Array<{ fixture_id: string; round: number | null; note: string | null }>;
  /** Fixtures that were played but never signed off by both captains. */
  playedWithoutConfirmedSheet: number;
  /** Teams still holding at pending_payment. Via RPC — see STEP 0. */
  unpaidTeams: number;
  endsAt: string | null;
  endDatePassed: boolean;
  /**
   * False when the season holds no match of any kind. An empty season has
   * zero of every blocker above, so without this the old formula called it
   * READY and one mis-click froze an empty table.
   */
  hasMatches: boolean;
  isReady: boolean;
};

/**
 * The shared read-only core. A plain function, defined before both server
 * functions that use it, so the audit fn can re-derive the counts at write
 * time without a nested server-function call (which carries no middleware
 * context) and without depending on createServerFn proxy ordering.
 */
export async function computeSeasonCloseReadiness(seasonId: string): Promise<SeasonCloseReadiness> {
  const { supabaseAdmin: sb } = await import("@/integrations/supabase/client.server");

  // The season row: ends_at is what "the season is over" means on the wire.
  const { data: season, error: seasonErr } = await sb
    .from("league_seasons")
    .select("ends_at")
    .eq("id", seasonId)
    .maybeSingle();
  if (seasonErr) throw new Error(seasonErr.message);
  if (!season) throw new Error("season_not_found");

  const now = new Date().toISOString();
  const endsAt = (season as { ends_at: string | null }).ends_at ?? null;
  const endDatePassed = endsAt != null && endsAt <= now;

    // sheet_status / sheet_dispute_note ship in migration 20260831070000 and
    // are not in the generated types until the owner re-generates them — same
    // cast window as the admin hub's league_fixtures reads.
    const { data: fixtures, error: fxErr } = await (sb.from("league_fixtures") as any)
      .select("id, round, status, sheet_status, sheet_dispute_note")
      .eq("season_id", seasonId);
  if (fxErr) throw new Error(fxErr.message);
  const rows = (fixtures ?? []) as Array<{
    id: string;
    round: number | null;
    status: string | null;
    sheet_status: string | null;
    sheet_dispute_note: string | null;
  }>;

  const unplayedFixtures = rows.filter((f) => f.status !== "played").length;

  // A flex season keeps its matches in flex_matches (lifecycle proposed ->
  // accepted -> confirmed; void is terminal) and has no league_fixtures rows
  // at all. Without this read a flex season reported READY with fixture_count
  // 0 — the exact hole the MCP tool was fixed for in e74ec359d, still open on
  // the surface the organiser's console actually renders.
  const { data: flexMatches, error: mErr } = await (sb.from("flex_matches") as any)
    .select("id, status")
    .eq("season_id", seasonId);
  if (mErr) throw new Error(mErr.message);
  const flexRows = (flexMatches ?? []) as Array<{ id: string; status: string | null }>;

  let flexDisputed = 0;
  // W4: a flex match is unplayed unless it is confirmed or void, so 'reported', 'attended' and 'disputed'
  // count too. A match whose result is still pending_confirm counts as well. Matches are counted once
  // (a set), so one match is never double-counted.
  const unfinishedFlexIds = new Set(
    flexRows.filter((m) => m.status !== "confirmed" && m.status !== "void").map((m) => m.id),
  );
  if (flexRows.length > 0) {
    const { data: flexResults, error: rErr } = await (sb.from("flex_match_results") as any)
      .select("match_id, status")
      .in("match_id", flexRows.map((m) => m.id))
      .in("status", ["disputed", "pending_confirm"]);
    if (rErr) throw new Error(rErr.message);
    const results = (flexResults ?? []) as Array<{ match_id: string; status: string }>;
    flexDisputed = results.filter((r) => r.status === "disputed").length;
    for (const r of results) {
      if (r.status === "pending_confirm") unfinishedFlexIds.add(r.match_id);
    }
  }
  const flexUnplayed = unfinishedFlexIds.size;

  // A disputed sheet is a captain's objection — the note is the objection.
  const disputedSheets = rows
    .filter((f) => f.sheet_status === "disputed")
    .map((f) => ({ fixture_id: f.id, round: f.round, note: f.sheet_dispute_note ?? null }));

  const playedWithoutConfirmedSheet = rows.filter(
    (f) => f.status === "played" && f.sheet_status !== "confirmed",
  ).length;

  // STEP 0: never read league_teams directly here. The RPC returns every team
  // in the season regardless of who is asking.
  const teams = await listPublicLeagueTeams(sb, { _season_id: seasonId });
  const unpaidTeams = teams.filter((t) => t.status === "pending_payment").length;

  const hasMatches = rows.length > 0 || flexRows.length > 0;

  // hasMatches first, and for the reason the type comment gives: an empty
  // season has zero of every other blocker, so it used to pass all three.
  const isReady =
    hasMatches &&
    unplayedFixtures === 0 &&
    flexUnplayed === 0 &&
    flexDisputed === 0 &&
    unpaidTeams === 0 &&
    endDatePassed;

  return {
    unplayedFixtures,
    flexUnplayed,
    flexDisputed,
    disputedSheets,
    playedWithoutConfirmedSheet,
    unpaidTeams,
    endsAt,
    endDatePassed,
    hasMatches,
    isReady,
  };
}

export const getSeasonCloseReadiness = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({ season_id: z.string().uuid() })
      .parse(d),
  )
  .handler(async ({ data }): Promise<SeasonCloseReadiness> => {
    return computeSeasonCloseReadiness(data.season_id);
  });

/**
 * Audit an override close. The actor comes from middleware; the outstanding
 * counts are re-derived server-side at the moment of the write, so the audit
 * row names what was actually outstanding rather than what the client remembered.
 * Read-only over the season itself; the only write is the audit row, which is
 * best-effort and never blocks the close it logs.
 */
export const recordSeasonCloseOverride = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        season_id: z.string().uuid(),
        override_reason: z.string().min(1).max(200),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { userId } = context as { userId: string };
    const readiness = await computeSeasonCloseReadiness(data.season_id);
    try {
      const { supabaseAdmin: sb } = await import("@/integrations/supabase/client.server");
      const { error } = await sb.from("admin_audit_log").insert({
        actor_id: userId,
        action: "season_close_override",
        resource_type: "league_season",
        resource_id: data.season_id,
        metadata: {
          override_reason: data.override_reason,
          unplayedFixtures: readiness.unplayedFixtures,
          flexUnplayed: readiness.flexUnplayed,
          flexDisputed: readiness.flexDisputed,
          hasMatches: readiness.hasMatches,
          disputedSheets: readiness.disputedSheets.length,
          playedWithoutConfirmedSheet: readiness.playedWithoutConfirmedSheet,
          unpaidTeams: readiness.unpaidTeams,
          endDatePassed: readiness.endDatePassed,
          at: new Date().toISOString(),
        },
      } as never);
      if (error) throw new Error(error.message);
    } catch (e) {
      // Audit must never block the close it is logging.
      console.warn("[season-close] override audit failed", e);
    }
    return { ok: true };
  });

/**
 * Shared readiness-gated execution action used by both the admin league surface
 * and organizer console. Handles prompt validation and override audit tracking.
 */
export async function executeSeasonCloseWithReadiness(args: {
  seasonId: string;
  seasonName: string;
  readiness: SeasonCloseReadiness | null | undefined;
  closeFn: (vars: { data: { season_id: string; top_n?: number } }) => Promise<any>;
  auditOverrideFn?: (vars: { data: { season_id: string; override_reason: string } }) => Promise<any>;
  topN?: number;
  promptOverrideReason?: () => string;
  /** Confirmation for the ready path. Defaults to `window.confirm`. */
  confirmClose?: (message: string) => boolean;
}): Promise<{ ok: boolean; overridden: boolean; result?: any }> {
  const { seasonId, seasonName, readiness, closeFn, auditOverrideFn, topN = 8, promptOverrideReason, confirmClose } = args;
  if (readiness && !readiness.isReady) {
    let typed: string;
    if (promptOverrideReason) {
      typed = promptOverrideReason();
    } else {
      const promptFn = typeof window !== "undefined" ? window.prompt : null;
      const reason = (promptFn ?? (() => null))(
        `This season is not finished. Type the season name to confirm the override.\n` +
          `Outstanding: ${readiness.unplayedFixtures} unplayed fixture(s), ` +
          `${readiness.disputedSheets.length} disputed sheet(s), ` +
          `${readiness.playedWithoutConfirmedSheet} played without sign-off, ` +
          `${readiness.unpaidTeams} unpaid team(s)` +
          (readiness.endDatePassed ? "" : ", end date not passed"),
      );
      if (reason == null) throw new Error("Close cancelled");
      typed = reason.trim();
      if (typed !== seasonName) throw new Error("The typed name did not match.");
    }
    const result = await closeFn({ data: { season_id: seasonId, top_n: topN } });
    if (auditOverrideFn) {
      await auditOverrideFn({
        data: { season_id: seasonId, override_reason: typed },
      });
    }
    return { ok: true, overridden: true, result };
  }
  // Ready (or readiness unknown) still closes the season irreversibly and seeds
  // the playoff — never do that on a single unguarded tap.
  const confirmFn =
    confirmClose ?? (typeof window !== "undefined" && window.confirm
      ? (m: string) => window.confirm(m)
      : null);
  if (confirmFn) {
    const ok = confirmFn(
      `Close "${seasonName}" and seed the top ${topN} teams into the playoff? This cannot be undone.`,
    );
    if (!ok) throw new Error("Close cancelled");
  }
  const result = await closeFn({ data: { season_id: seasonId, top_n: topN } });
  return { ok: true, overridden: false, result };
}
