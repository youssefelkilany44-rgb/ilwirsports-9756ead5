/**
 * C3-E slice 1 (2026-10-25) — the one write path for a season's playoff size, for a person.
 *
 * Who may change it: the organizer of the season's league, or competition staff. The guard runs
 * before any write, and it fails closed: a role check that errors refuses, never grants.
 * What it writes: the season's qualifier_rules row (the rule every close engine reads), then one
 * audit row (season_playoff_size.set, with from, to and the reason). An audit failure after the
 * save is reported as audit_failed with a trace id, never hidden (the C2-06 audit policy).
 *
 * The staff MCP tool (staff_set_season_playoff_size) and the organizer console both save through
 * saveSeasonPlayoffSize, so the upsert and the audit row exist in exactly one place.
 */
import { randomUUID } from "node:crypto";
import { hasCompetitionRole } from "@/lib/competition-roles";
import { logAdminMutation } from "@/lib/mcp/tools/_admin-audit";
import { readSeasonPlayoffTopN, type SetSeasonPlayoffSizeInput } from "@/lib/leagues/playoff-size";

export type PlayoffSizeFailureCode =
  | "not_found"
  | "forbidden"
  | "role_check_failed"
  | "season_closed"
  | "query_failed"
  | "unavailable"
  | "write_failed";

export type PlayoffSizeFailure = { ok: false; code: PlayoffSizeFailureCode; message: string };

export type PlayoffSizeSaved = {
  ok: true;
  seasonId: string;
  fromTopN: number;
  topN: number;
  traceId: string;
  auditFailed: boolean;
};

export type PlayoffSizeOutcome = PlayoffSizeSaved | PlayoffSizeFailure;

const fail = (code: PlayoffSizeFailureCode, message: string): PlayoffSizeFailure => ({ ok: false, code, message });

/**
 * The organizer or competition staff may act. Organizer ownership is read from the league row;
 * staff is checked through has_role for each competition role.
 */
async function canManageLeagueSeason(
  sb: any,
  actorId: string,
  leagueId: string,
): Promise<{ ok: true } | PlayoffSizeFailure> {
  const { data: league, error } = await sb
    .from("leagues")
    .select("id, organizer_id, organizer_user_id")
    .eq("id", leagueId)
    .maybeSingle();
  if (error) return fail("query_failed", "Could not read the league for this season.");
  if (!league) return fail("not_found", "The league for this season does not exist.");
  // Both columns, because they are both real. League creation writes
  // organizer_user_id (leagues.functions.ts), while older rows carry
  // organizer_id — and leagues.functions.ts:186 treats either as ownership. A
  // guard that reads only organizer_id would refuse the organizer of every
  // league created since the newer column landed.
  const row = league as { organizer_id?: string | null; organizer_user_id?: string | null };
  if (row.organizer_id === actorId || row.organizer_user_id === actorId) return { ok: true };
  try {
    const isStaff = await hasCompetitionRole((role) =>
      sb.rpc("has_role", { _user_id: actorId, _role: role }),
    );
    if (isStaff) return { ok: true };
  } catch {
    return fail("role_check_failed", "Could not verify your access to this league. Nothing changed.");
  }
  return fail("forbidden", "Only the league organizer or competition staff can change this playoff size.");
}

/**
 * Save the size and audit the change. The caller has already authorised the actor and read the
 * season. A failed write changes nothing and returns write_failed; a failed audit after the save is
 * reported through auditFailed so the caller can show it.
 */
export async function saveSeasonPlayoffSize(
  sb: any,
  args: {
    actorId: string;
    seasonId: string;
    fromTopN: number;
    topN: number;
    reason: string;
    tool: string;
  },
): Promise<PlayoffSizeSaved | PlayoffSizeFailure> {
  const { error: wErr } = await sb.from("qualifier_rules").upsert(
    {
      season_id: args.seasonId,
      top_n: args.topN,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "season_id" },
  );
  if (wErr) return fail("write_failed", "Could not save the playoff size. Nothing changed.");

  const traceId = randomUUID();
  let auditFailed = false;
  try {
    await logAdminMutation(sb, args.actorId, "season_playoff_size.set", {
      tool: args.tool,
      traceId,
      table: "qualifier_rules",
      rowCount: 1,
      extra: {
        season_id: args.seasonId,
        from_top_n: args.fromTopN,
        to_top_n: args.topN,
        reason: args.reason,
      },
    });
  } catch {
    auditFailed = true;
  }
  return {
    ok: true,
    seasonId: args.seasonId,
    fromTopN: args.fromTopN,
    topN: args.topN,
    traceId,
    auditFailed,
  };
}

/**
 * The organizer-or-staff path: guard, then the closed-season refusal, then the shared save.
 * Order matters: a missing season is not_found, a caller who may not act is forbidden before the
 * season's state is disclosed, and a closed season is refused only to callers who may act.
 */
export async function setSeasonPlayoffSizeForActor(
  sb: any,
  input: Pick<SetSeasonPlayoffSizeInput, "topN" | "reason"> & { actorId: string; seasonId: string },
): Promise<PlayoffSizeOutcome> {
  const { data: season, error: sErr } = await sb
    .from("league_seasons")
    .select("id, status, league_id")
    .eq("id", input.seasonId)
    .maybeSingle();
  if (sErr) return fail("query_failed", "Could not read the season.");
  if (!season) return fail("not_found", "This season does not exist.");

  const access = await canManageLeagueSeason(sb, input.actorId, (season as { league_id: string }).league_id);
  if (!access.ok) return access;

  if ((season as { status?: string }).status === "completed") {
    return fail(
      "season_closed",
      "This season is closed. Its playoff already exists, so the playoff size cannot change.",
    );
  }

  let fromTopN: number;
  try {
    fromTopN = await readSeasonPlayoffTopN(sb, input.seasonId);
  } catch {
    return fail("unavailable", "Could not read the season's playoff size. Nothing changed.");
  }

  return saveSeasonPlayoffSize(sb, {
    actorId: input.actorId,
    seasonId: input.seasonId,
    fromTopN,
    topN: input.topN,
    reason: input.reason,
    tool: "league_console_set_playoff_size",
  });
}
