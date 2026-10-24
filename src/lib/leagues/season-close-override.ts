import { hasCompetitionRole } from "@/lib/competition-roles";
import type { SeasonCloseReadiness } from "@/lib/season-close-readiness.functions";

/**
 * Server half of the C3-E season-close override. Both close engines call these, so
 * the staff check and the audit row cannot be skipped by a new caller.
 */

/** Only ILWIR competition staff may close over a disputed result. The organizer alone may not. */
export async function assertSeasonCloseOverrideStaff(userId: string): Promise<void> {
  const { supabaseAdmin: sb } = await import("@/integrations/supabase/client.server");
  const allowed = await hasCompetitionRole(async (role) => {
    const res = await sb.rpc("has_role" as never, { _user_id: userId, _role: role } as never);
    return { data: res.data as unknown, error: res.error as { message: string } | null };
  });
  if (!allowed) throw new Error("Only ILWIR staff can close a season over a disputed result.");
}

/**
 * Write the override audit row BEFORE the close runs. A failed write throws, so the
 * close never runs unaudited. (The old client-side write was best-effort and could fail silently.)
 */
export async function writeSeasonCloseOverrideAudit(args: {
  seasonId: string;
  actorId: string;
  engine: "team" | "flex";
  reason: string;
  readiness: SeasonCloseReadiness;
  overriddenDisputes: number;
}): Promise<void> {
  const { supabaseAdmin: sb } = await import("@/integrations/supabase/client.server");
  const { error } = await sb.from("admin_audit_log").insert({
    actor_id: args.actorId,
    action: "season_close_override",
    resource_type: "league_season",
    resource_id: args.seasonId,
    metadata: {
      engine: args.engine,
      override_reason: args.reason,
      overridden_disputes: args.overriddenDisputes,
      disputed_sheets: args.readiness.disputedSheets.length,
      flex_disputed: args.readiness.flexDisputed,
      unplayed_fixtures: args.readiness.unplayedFixtures,
      flex_unplayed: args.readiness.flexUnplayed,
      played_without_confirmed_sheet: args.readiness.playedWithoutConfirmedSheet,
      unpaid_teams: args.readiness.unpaidTeams,
      at: new Date().toISOString(),
    },
  } as never);
  if (error) throw new Error("The season close was not run because its audit record could not be saved. Try again.");
}
