/** Shared create engine for the four league/season entry points and staff MCP. */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { hasCompetitionRole } from "@/lib/competition-roles";
import { assertCanOrganize } from "@/lib/organizer-capability";
import { sanitizeLeaguePlayFormat } from "@/lib/play-format";
import {
  CLUB_CREATE_REFUSED_MESSAGE,
  decideClubLeagueCreate,
  isLeagueCreateGrant,
  LeagueCreateGateMissingError,
  readClubCreateFlag,
  type FlagReadClient,
  type LeagueCreateGrant,
} from "@/lib/leagues/club-league-create";

export type LifecycleLeagueCreate = {
  name: string;
  slug: string;
  sport: string;
  format: "team" | "flex_singles" | "flex_doubles";
  city?: string | null;
  region?: string | null;
  description?: string | null;
  clubId?: string | null;
  actorId: string;
  sportConfig?: Record<string, unknown> | null;
  playFormat?: string | null;
};

/** A league create must carry the grant the gate issued for this exact actor. */
export type GatedLifecycleLeagueCreate = LifecycleLeagueCreate & { grant: LeagueCreateGrant };

export type LifecycleSeasonCreate = {
  leagueId: string;
  name: string;
  startsAt?: string | null;
  endsAt?: string | null;
  entryFeeCents: number;
  currency?: string;
  maxTeams: number;
  codeOfConductMd?: string | null;
  status: "draft" | "open" | "active" | "completed";
  actorId: string;
};

export function defaultTeamLeagueSportConfig(sport: string) {
  if (sport === "basketball") return { scoring: "points", win_pts: 2, draw_pts: 1, loss_pts: 0 };
  if (sport === "volleyball") return { scoring: "sets", win_pts: 3, draw_pts: 1, loss_pts: 0 };
  return { scoring: "goals", win_pts: 3, draw_pts: 1, loss_pts: 0 };
}

export function defaultTeamLeaguePlayFormat(sport: string) {
  return sanitizeLeaguePlayFormat(sport);
}

async function rpcCreate(name: string, args: Record<string, unknown>, resultKey: "league" | "season"): Promise<Record<string, any> & { id: string }> {
  const { data, error } = await (supabaseAdmin as any).rpc(name, args);
  if (error) throw new Error("Could not create the competition. Check the fields and try again.");
  if ((data as any)?.audit_failed) {
    throw new LifecycleAuditFailure(String((data as any)?.trace_id ?? ""));
  }
  if (!(data as any)?.ok || !(data as any)?.[resultKey]?.id) {
    throw new Error("Could not create the competition. Check the fields and try again.");
  }
  return (data as any)[resultKey] as Record<string, any> & { id: string };
}

export class LifecycleAuditFailure extends Error {
  readonly audit_failed = true;
  readonly trace_id: string;
  constructor(traceId: string) {
    super("Could not record the audit. Nothing changed.");
    this.name = "LifecycleAuditFailure";
    this.trace_id = traceId;
  }
}

/**
 * All league variants insert, seed flex divisions, and audit through one SQL transaction.
 *
 * The grant is not a formality: `leagues.review_status` defaults to 'approved', so a club create that skipped
 * the pending step would be public the moment it existed. A caller that reaches here without a grant is a
 * bypass, and it fails loudly rather than writing an approved league.
 */
export async function createLeagueWithLifecycleAudit(input: GatedLifecycleLeagueCreate) {
  if (!isLeagueCreateGrant(input.grant) || input.grant.actorId !== input.actorId) {
    throw new LeagueCreateGateMissingError();
  }
  const row = await rpcCreate(
    "create_league_with_lifecycle_audit",
    {
      p_name: input.name,
      p_slug: input.slug,
      p_sport: input.sport,
      p_format: input.format,
      p_city: input.city ?? null,
      p_region: input.region ?? null,
      p_description: input.description ?? null,
      p_club_id: input.clubId ?? null,
      p_actor_id: input.actorId,
      p_sport_config: input.sportConfig ?? null,
      p_play_format: input.playFormat ?? null,
    },
    "league",
  );
  if (input.grant.reviewStatus === "pending_review") await markPendingReview(row.id);
  return row;
}

/**
 * FR-030: a club-created league is saved pending_review, not approved.
 *
 * Draft-only on purpose: this can never publish, re-approve or touch a league the caller did not just create.
 * If it does not apply, the draft is removed so the caller is never told a league was saved when it was not.
 * The residual window (create, then this update) is two statements, not one transaction; see the lane report.
 */
async function markPendingReview(leagueId: string) {
  const { data, error } = await supabaseAdmin
    .from("leagues")
    .update({ review_status: "pending_review" })
    .eq("id", leagueId)
    .eq("status", "draft")
    .select("id");
  if (error || !Array.isArray(data) || data.length === 0) {
    await supabaseAdmin.from("leagues").delete().eq("id", leagueId).eq("status", "draft");
    throw new Error("Could not send the league for review. Nothing was saved.");
  }
}

/** All season variants insert registration state and audit through one SQL transaction. */
export function createSeasonWithLifecycleAudit(input: LifecycleSeasonCreate) {
  return rpcCreate("create_season_with_lifecycle_audit", {
    p_league_id: input.leagueId,
    p_name: input.name,
    p_starts_at: input.startsAt ?? null,
    p_ends_at: input.endsAt ?? null,
    p_entry_fee_cents: input.entryFeeCents,
    p_currency: input.currency ?? "MYR",
    p_max_teams: input.maxTeams,
    p_code_of_conduct_md: input.codeOfConductMd ?? null,
    p_status: input.status,
    p_actor_id: input.actorId,
  }, "season");
}

/**
 * The one gate every league create path must pass (FR-029, FR-030).
 *
 * Competition staff create approved leagues. Everyone else creates only while `clubs_may_create_leagues` is ON,
 * and what they create is pending_review. The flag read fails closed: a missing row, a read error or a thrown
 * read all mean OFF, so an outage refuses rather than silently approving club leagues.
 *
 * The returned grant is the only thing the create engine accepts, so a path that forgets this call fails loudly.
 */
export async function assertMayCreateLeagueWith(
  supabase: any,
  adminClient: any,
  userId: string,
): Promise<LeagueCreateGrant> {
  let staff: boolean;
  try {
    staff = await hasCompetitionRole((role) =>
      supabase.rpc("has_role", { _user_id: userId, _role: role }),
    );
  } catch {
    throw new Error("Could not verify your competition access. Nothing changed.");
  }
  const flagOn = staff ? false : await readClubCreateFlag(adminClient as FlagReadClient);
  const decision = decideClubLeagueCreate({ isStaff: staff, flagOn });
  if (!decision.allowed) throw new Error(CLUB_CREATE_REFUSED_MESSAGE);
  if (!staff) await assertCanOrganize(supabase, adminClient, userId);
  return {
    kind: "league-create-grant",
    actorId: userId,
    isStaff: staff,
    reviewStatus: decision.reviewStatus,
  };
}

export function assertMayCreateLeague(supabase: any, userId: string) {
  return assertMayCreateLeagueWith(supabase, supabaseAdmin, userId);
}

/** League owner or competition staff may create a season under that league. */
export async function assertMayCreateSeasonWith(
  supabase: any,
  adminClient: any,
  userId: string,
  leagueId: string,
) {
  const { data: league, error } = await adminClient
    .from("leagues")
    .select("id,organizer_id,organizer_user_id")
    .eq("id", leagueId)
    .maybeSingle();
  if (error) throw new Error("Could not verify the league for this season.");
  if (!league) throw new Error("League not found");
  if (league.organizer_id === userId || league.organizer_user_id === userId) return;
  let staff: boolean;
  try {
    staff = await hasCompetitionRole((role) =>
      supabase.rpc("has_role", { _user_id: userId, _role: role }),
    );
  } catch {
    throw new Error("Could not verify your competition access. Nothing changed.");
  }
  if (!staff) throw new Error("Forbidden: league organizer or competition staff required.");
}

export function assertMayCreateSeason(supabase: any, userId: string, leagueId: string) {
  return assertMayCreateSeasonWith(supabase, supabaseAdmin, userId, leagueId);
}
