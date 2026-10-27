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
import { evaluateSeasonCloseGate, SEASON_CLOSE_OVERRIDE_MIN_REASON } from "@/lib/leagues/season-close-gate";
import { COMPETITION_ROLES } from "@/lib/competition-roles";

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

  // A disputed sheet is counted once, as an (overridable) dispute, never also as unplayed.
  const unplayedFixtures = rows.filter((f) => f.status !== "played" && f.sheet_status !== "disputed").length;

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

  // W4: a flex match is unplayed unless it is confirmed or void, so 'reported' and 'attended' count too,
  // and a match whose result is still pending_confirm counts as well. C3-E: a match in dispute (match
  // status 'disputed' or a disputed result) is counted ONCE, as a dispute — the one blocker staff may
  // override with a reason — never also as unplayed, or the override could never apply. Sets keep every
  // match counted once.
  const disputedFlexIds = new Set(flexRows.filter((m) => m.status === "disputed").map((m) => m.id));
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
    for (const r of results) {
      if (r.status === "disputed") disputedFlexIds.add(r.match_id);
      if (r.status === "pending_confirm") unfinishedFlexIds.add(r.match_id);
    }
  }
  for (const id of disputedFlexIds) unfinishedFlexIds.delete(id);
  const flexDisputed = disputedFlexIds.size;
  const flexUnplayed = unfinishedFlexIds.size;

  // A disputed sheet is a captain's objection — the note is the objection.
  const disputedSheets = rows
    .filter((f) => f.sheet_status === "disputed")
    .map((f) => ({ fixture_id: f.id, round: f.round, note: f.sheet_dispute_note ?? null }));

  // A disputed sheet is already counted above as a dispute (overridable), so it is not also unsigned.
  const playedWithoutConfirmedSheet = rows.filter(
    (f) => f.status === "played" && f.sheet_status !== "confirmed" && f.sheet_status !== "disputed",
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
    // Same blockers as evaluateSeasonCloseGate, so a "ready" season never fails at the server.
    disputedSheets.length === 0 &&
    playedWithoutConfirmedSheet === 0 &&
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

const READINESS_REFUSAL = "Forbidden";
const READINESS_UNVERIFIED = "Could not verify access to the season checklist. Nothing was read.";

/**
 * 024-E · who may read the close checklist. The counts are computed with the service client and the
 * checklist names captains' dispute notes, so it is not a public read. Allowed: the league's organizer
 * (organizer_id or organizer_user_id), ILWIR competition staff (COMPETITION_ROLES, through has_role on the
 * caller's client), or league staff holding the close or disputes stage for THIS league (is_league_staff).
 * Everyone else is refused before any season data is read. The only reads here are the season's league id
 * and that league's organizer; nothing from league_teams. An error while checking fails closed.
 */
async function assertCanReadSeasonCloseReadiness(
  supabase: any,
  userId: string,
  seasonId: string,
  assertStaffRole: (supabase: any, userId: string, roles: readonly any[]) => Promise<unknown>,
): Promise<void> {
  const { data: season } = await supabase
    .from("league_seasons")
    .select("league_id")
    .eq("id", seasonId)
    .maybeSingle();
  const leagueId = (season as { league_id?: string } | null)?.league_id;
  if (!leagueId) throw new Error(READINESS_REFUSAL);

  const { data: league } = await supabase
    .from("leagues")
    .select("organizer_id, organizer_user_id")
    .eq("id", leagueId)
    .maybeSingle();
  const owner = league as {
    organizer_id?: string | null;
    organizer_user_id?: string | null;
  } | null;
  if (owner && (owner.organizer_id === userId || owner.organizer_user_id === userId)) return;

  // League staff first, so a passing grant never depends on the role lookup. An error is remembered and
  // the check carries on, so the answer is still closed: it can only become "unverified", never "allowed".
  let unverified = false;
  for (const stage of ["close", "disputes"] as const) {
    const { data, error } = await (supabase as any).rpc("is_league_staff", {
      p_league_id: leagueId,
      p_stage: stage,
    });
    if (error) {
      unverified = true;
      continue;
    }
    if (data === true) return;
  }

  try {
    await assertStaffRole(supabase, userId, COMPETITION_ROLES);
    return;
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "";
    if (message !== READINESS_REFUSAL) unverified = true;
  }
  throw new Error(unverified ? READINESS_UNVERIFIED : READINESS_REFUSAL);
}

export const getSeasonCloseReadiness = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({ season_id: z.string().uuid() })
      .parse(d),
  )
  .handler(async ({ data, context }): Promise<SeasonCloseReadiness> => {
    // The .server module is loaded inside the handler so it can never reach the browser bundle.
    const { assertStaffRole } = await import("@/lib/staff-guard.server");
    await assertCanReadSeasonCloseReadiness(
      context.supabase,
      context.userId as string,
      data.season_id,
      assertStaffRole,
    );
    return computeSeasonCloseReadiness(data.season_id);
  });

/** Asks for the override reason. The server re-checks length, role and blockers, so this prompt is a convenience only. */
function promptForOverrideReason(disputes: number): string {
  const promptFn = typeof window !== "undefined" ? window.prompt : null;
  const answer = (promptFn ?? (() => null))(
    `Close this season over ${disputes} disputed result(s)? Type why (at least ${SEASON_CLOSE_OVERRIDE_MIN_REASON} characters). The reason is kept in the audit log.`,
  );
  if (answer == null) throw new Error("Close cancelled");
  return answer;
}

/**
 * Shared readiness-gated execution action used by both the admin league surface
 * and organizer console. The server is the only authority: this helper asks for a
 * reason when disputes are the sole blocker, sends it WITH the close, and lets the
 * engine refuse or audit it. There is no separate client-side audit write any more.
 */
export async function executeSeasonCloseWithReadiness(args: {
  seasonId: string;
  seasonName: string;
  readiness: SeasonCloseReadiness | null | undefined;
  /** The playoff size is not sent: the engine reads the season's qualifier rule itself. */
  closeFn: (vars: {
    data: { season_id: string; override?: { reason: string } };
  }) => Promise<any>;
  promptOverrideReason?: () => string;
  /** Confirmation for the ready path. Defaults to `window.confirm`. */
  confirmClose?: (message: string) => boolean;
}): Promise<{ ok: boolean; overridden: boolean; result?: any }> {
  const { seasonId, seasonName, readiness, closeFn, promptOverrideReason, confirmClose } = args;
  if (readiness && !readiness.isReady) {
    // Table-changing blockers are refused before any prompt. The server refuses them too.
    const beyondDisputes = evaluateSeasonCloseGate({ ...readiness, flexDisputed: 0, disputedSheets: [] });
    if (!beyondDisputes.ok) throw new Error(beyondDisputes.message);
    const disputes = readiness.flexDisputed + readiness.disputedSheets.length;
    const reason = (promptOverrideReason ? promptOverrideReason() : promptForOverrideReason(disputes)).trim();
    if (reason.length < SEASON_CLOSE_OVERRIDE_MIN_REASON) {
      throw new Error(`Give a reason of at least ${SEASON_CLOSE_OVERRIDE_MIN_REASON} characters.`);
    }
    const result = await closeFn({ data: { season_id: seasonId, override: { reason } } });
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
      `Close "${seasonName}" and seed its playoff from the standings, using the season's qualifier rule? This cannot be undone.`,
    );
    if (!ok) throw new Error("Close cancelled");
  }
  const result = await closeFn({ data: { season_id: seasonId } });
  return { ok: true, overridden: false, result };
}
