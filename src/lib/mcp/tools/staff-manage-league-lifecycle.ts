import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { COMPETITION_ROLES, guardStaffError, requireStaff } from "./_staff";
import { errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import { fingerprintConfirmState, issueConfirmToken, redeemConfirmTokens } from "./_confirm-token";
import { leagueDeleteDecision, type LeagueDeleteFacts } from "@/lib/leagues/league-delete-guard";
import { readLifecycleSnapshot } from "@/lib/leagues/lifecycle-snapshot";
import { seasonReopenDecision, type SeasonReopenDecision } from "@/lib/leagues/season-reopen-guard";
import {
  assertMayCreateLeague,
  createLeagueWithLifecycleAudit,
  createSeasonWithLifecycleAudit,
  defaultTeamLeaguePlayFormat,
  defaultTeamLeagueSportConfig,
  LifecycleAuditFailure,
} from "@/lib/leagues/lifecycle-create.server";

const TOOL_NAME = "staff_manage_league_lifecycle";
const LEAGUE_ACTIONS = ["league.create", "league.update", "league.hide", "league.show", "league.archive", "league.delete"] as const;
const SEASON_ACTIONS = [
  "season.create",
  "season.update",
  "season.hide",
  "season.show",
  "season.archive",
  "season.registration.open",
  "season.registration.close",
  "season.reopen",
  "season.price.update",
  "season.delete",
] as const;
const ACTIONS = [...LEAGUE_ACTIONS, ...SEASON_ACTIONS] as const;

const patchSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  sport: z.string().trim().min(2).max(40).optional(),
  city: z.string().trim().max(80).nullable().optional(),
  region: z.string().trim().max(80).nullable().optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  logo_url: z.string().url().nullable().optional(),
  starts_at: z.string().datetime().nullable().optional(),
  ends_at: z.string().datetime().nullable().optional(),
  max_teams: z.number().int().min(2).max(256).optional(),
  code_of_conduct_md: z.string().max(8000).nullable().optional(),
  entry_fee_cents: z.number().int().min(0).optional(),
}).strict();

const leagueCreateSchema = z.object({
  name: z.string().trim().min(2).max(120),
  slug: z.string().trim().min(2).max(80).regex(/^[a-z0-9-]+$/),
  sport: z.string().trim().min(2).max(40),
  format: z.enum(["team", "flex_singles", "flex_doubles"]),
  city: z.string().trim().max(80).nullable().optional(),
  region: z.string().trim().max(80).nullable().optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  club_id: z.string().uuid().nullable().optional(),
}).strict();

const seasonCreateSchema = z.object({
  league_id: z.string().uuid(),
  name: z.string().trim().min(2).max(120),
  starts_at: z.string().datetime().nullable().optional(),
  ends_at: z.string().datetime().nullable().optional(),
  entry_fee_cents: z.number().int().min(0).default(0),
  currency: z.string().trim().min(3).max(3).default("MYR"),
  max_teams: z.number().int().min(2).max(256).default(32),
  code_of_conduct_md: z.string().max(8000).nullable().optional(),
  status: z.enum(["draft", "open", "active", "completed"]).default("open"),
}).strict();

type Counts = {
  season_count: number;
  paid_entry_count: number;
  pending_entry_count: number;
  active_team_entry_count: number;
  active_flex_entry_count: number;
  played_fixture_count: number;
  scheduled_fixture_count: number;
  played_flex_match_count: number;
  open_flex_match_count: number;
  honour_record_count: number;
  history_record_count: number;
};

function countsFromRpc(data: any): Counts {
  return {
    season_count: Number(data?.season_count ?? 0),
    paid_entry_count: Number(data?.paid_entry_count ?? 0),
    pending_entry_count: Number(data?.pending_entry_count ?? 0),
    active_team_entry_count: Number(data?.active_team_entry_count ?? 0),
    active_flex_entry_count: Number(data?.active_flex_entry_count ?? 0),
    played_fixture_count: Number(data?.played_fixture_count ?? 0),
    scheduled_fixture_count: Number(data?.scheduled_fixture_count ?? 0),
    played_flex_match_count: Number(data?.played_flex_match_count ?? 0),
    open_flex_match_count: Number(data?.open_flex_match_count ?? 0),
    honour_record_count: Number(data?.honour_record_count ?? 0),
    history_record_count: Number(data?.history_record_count ?? 0),
  };
}

async function readCreateParent(sb: any, leagueId: string) {
  const { data, error } = await sb.from("leagues")
    .select("id,status,is_hidden,review_status,slug,format")
    .eq("id", leagueId).maybeSingle();
  if (error) throw new Error("Could not check the league for this season.");
  if (!data) throw new Error("The league for this season was not found.");
  if (data.status === "archived") throw new Error("A season cannot be created under an archived league.");
  return data;
}

async function readDeleteCounts(sb: any, leagueId: string): Promise<Counts> {
  const { data, error } = await sb.rpc("league_delete_counts", { p_league_id: leagueId });
  if (error) throw new Error("Could not check whether this league can be deleted. Try again.");
  return countsFromRpc(data);
}

async function readSeasonDeleteCounts(sb: any, seasonId: string): Promise<Counts> {
  const { data, error } = await sb.rpc("season_delete_counts", { p_season_id: seasonId });
  if (error) throw new Error("Could not check whether this season can be deleted. Try again.");
  return countsFromRpc(data);
}

function deleteFacts(counts: Counts, seasonCount: number): LeagueDeleteFacts {
  return {
    seasonCount,
    paidEntryCount: counts.paid_entry_count,
    pendingEntryCount: counts.pending_entry_count,
    activeTeamEntryCount: counts.active_team_entry_count,
    activeFlexEntryCount: counts.active_flex_entry_count,
    playedFixtureCount: counts.played_fixture_count,
    scheduledFixtureCount: counts.scheduled_fixture_count,
    playedFlexMatchCount: counts.played_flex_match_count,
    openFlexMatchCount: counts.open_flex_match_count,
    honourRecordCount: counts.honour_record_count,
    historyRecordCount: counts.history_record_count,
  };
}

function deleteDecision(counts: Counts) {
  return leagueDeleteDecision(deleteFacts(counts, counts.season_count));
}

function seasonDeleteDecision(counts: Counts) {
  return leagueDeleteDecision(deleteFacts(counts, 0));
}

export default defineTool({
  name: TOOL_NAME,
  title: "Competition Staff: Manage League Lifecycle (preview & confirm)",
  description:
    "Competition staff can preview and confirm league/season creation, field edits, registration open/close, reasoned season reopen, hide, archive, and guarded league or season deletion, and season entry price changes that apply to future payments only. Every mutation uses a single-use token bound to the exact action and current editable record. Reopen needs a reason of at least 8 characters. Delete is refused if payment, pending checkout, entrants, fixtures, or matches would be stranded; the response explains the blocker and offers Archive.",
  annotations: { destructiveHint: true },
  inputSchema: {
    action: z.enum(ACTIONS).describe("Lifecycle action to preview, then confirm"),
    target_id: z.string().uuid().optional().describe("League UUID for league actions; season UUID for season actions"),
    confirm: z.boolean().describe("Set true for both the preview and confirmation call"),
    patch: patchSchema.optional().describe("Allowed field edits for league.update or season.update"),
    create: z.union([leagueCreateSchema, seasonCreateSchema]).optional().describe("Complete league or season fields for league.create / season.create"),
    reason: z.string().trim().max(500).optional().describe("Required for season.reopen (8-500 characters)"),
    confirm_token: z.string().max(512).optional().describe("Single-use token from a preview of the same action and state"),
  },
  handler: async (input: any, ctx) => {
    const guard = await requireStaff(ctx, COMPETITION_ROLES);
    if (!guard.ok) return guardStaffError(guard);
    if (!input?.confirm) return errorResult("Set confirm: true to request a preview.", "confirmation_required");
    if (input.action === "season.reopen" && String(input.reason ?? "").trim().length < 8) {
      return errorResult("Reopening a season needs a reason of at least 8 characters.", "invalid_input");
    }
    const action = input.action as (typeof ACTIONS)[number];
    const isCreate = action === "league.create" || action === "season.create";
    let createData: Record<string, any> | null = null;
    let targetId = String(input.target_id ?? "");
    if (action === "league.create") {
      const parsed = leagueCreateSchema.safeParse(input.create);
      if (!parsed.success || input.target_id) return errorResult("Provide valid league fields and omit target_id for league.create.", "invalid_input");
      createData = parsed.data;
      targetId = `league-create:${parsed.data.slug}`;
    } else if (action === "season.create") {
      const parsed = seasonCreateSchema.safeParse(input.create);
      if (!parsed.success || input.target_id) return errorResult("Provide valid season fields and omit target_id for season.create.", "invalid_input");
      createData = parsed.data;
      targetId = `season-create:${parsed.data.league_id}:${parsed.data.name}`;
    } else if (!z.string().uuid().safeParse(input.target_id).success || input.create) {
      return errorResult("Provide a target_id for this lifecycle action and omit create.", "invalid_input");
    }
    const isLeague = action.startsWith("league.");
    const targetType = isLeague ? "league" : "season";
    const sb = supabaseServiceRole();
    let snapshot: { targetType: string; row: Record<string, unknown>; parent: Record<string, unknown> | null };
    let counts: Counts | null = null;
    let decision: ReturnType<typeof leagueDeleteDecision> | null = null;
    let reopenDecision: SeasonReopenDecision | null = null;
    try {
      if (action === "league.create") {
        snapshot = { targetType: "league", row: createData!, parent: null };
      } else if (action === "season.create") {
        const parent = await readCreateParent(sb, createData!.league_id);
        snapshot = { targetType: "season", row: createData!, parent };
      } else {
        snapshot = await readLifecycleSnapshot(sb, action.startsWith("league.") ? "league" : "season", targetId);
      }
      if (action === "league.delete" || action === "season.delete") {
        counts = action === "league.delete"
          ? await readDeleteCounts(sb, targetId)
          : await readSeasonDeleteCounts(sb, targetId);
        decision = action === "league.delete" ? deleteDecision(counts) : seasonDeleteDecision(counts);
      }
      if (action === "season.reopen") {
        reopenDecision = seasonReopenDecision({
          seasonStatus: String(snapshot.row.status ?? ""),
          seasonHidden: snapshot.row.is_hidden === true,
          leagueStatus: String(snapshot.parent?.status ?? ""),
          leagueHidden: snapshot.parent?.is_hidden === true,
          reason: input.reason,
        });
      }
    } catch (err: any) {
      return errorResult("Could not preview this lifecycle action. Try again.", "unavailable");
    }

    const state = {
      action,
      target_type: targetType,
      target_id: targetId,
      patch: input.patch ?? {},
      reason: input.reason ?? null,
      create: createData,
      record: snapshot.row,
      parent: snapshot.parent,
      counts,
    };
    const fingerprint = fingerprintConfirmState(state);

    if (!input.confirm_token) {
      if (reopenDecision && !reopenDecision.allowed) {
        return jsonResult({
          mode: "preview",
          action,
          target_id: targetId,
          target_type: targetType,
          would_reopen: false,
          reason: reopenDecision.reason,
          next_action: "Reopening is blocked for this season. Resolve the reason above, then preview again.",
        });
      }
      if (decision && !decision.deletable) {
        return jsonResult({
          mode: "preview",
          action,
          target_id: targetId,
          counts,
          would_delete: false,
          reason: decision.reason,
          next_action: action === "league.delete"
            ? "Deletion is blocked. Archive this league to keep its history and remove it from listings."
            : "Deletion is blocked. Archive this season to keep its history and remove it from listings.",
        });
      }
      const confirm_token = issueConfirmToken({
        actorId: guard.userId,
        tool: TOOL_NAME,
        target: targetId,
        fingerprint,
      });
      return jsonResult({
        mode: "preview",
        action,
        target_id: targetId,
        target_type: targetType,
        record: snapshot.row,
        proposed: isCreate ? createData : undefined,
        counts,
        would_delete: action === "league.delete" || action === "season.delete" ? true : undefined,
        price_note: action === "season.price.update"
          ? "Only new entries use the new price. Paid and pending entries keep the price they were given."
          : undefined,
        confirm_token,
        next_action: "Re-call this tool with the same action, target_id or create fields, patch and reason, plus this confirm_token.",
      });
    }

    if (reopenDecision && !reopenDecision.allowed) {
      return errorResult(reopenDecision.reason, "reopen_blocked");
    }
    const redeemed = await redeemConfirmTokens(sb, {
      actorId: guard.userId,
      tool: TOOL_NAME,
      entries: [{ token: input.confirm_token, target: targetId, fingerprint }],
    });
    if (!redeemed.ok) {
      return errorResult(`Lifecycle action refused (${redeemed.code}). Request a fresh preview.`, redeemed.code);
    }

    try {
      if (action === "league.create") {
        // The same gate every other create path uses. requireStaff already refused a non-staff caller; this
        // keeps the engine's grant contract honest for this door too, so the check cannot be dropped here alone.
        const grant = await assertMayCreateLeague(sb, guard.userId);
        const league = await createLeagueWithLifecycleAudit({
          name: createData!.name,
          slug: createData!.slug,
          sport: createData!.sport,
          format: createData!.format,
          city: createData!.city,
          region: createData!.region,
          description: createData!.description,
          clubId: createData!.club_id,
          actorId: guard.userId,
          sportConfig: createData!.format === "team" ? defaultTeamLeagueSportConfig(createData!.sport) : null,
          playFormat: createData!.format === "team" ? defaultTeamLeaguePlayFormat(createData!.sport) : null,
          grant,
        });
        return jsonResult({ ok: true, mode: "confirmed", action, target_id: league.id, result: league, audit: "written in the same database transaction as the create" });
      }
      if (action === "season.create") {
        const parentNow = await readCreateParent(sb, createData!.league_id);
        if (fingerprintConfirmState({ ...state, parent: parentNow }) !== fingerprint) {
          return errorResult("The league changed after preview. Request a fresh preview.", "confirm_token_stale");
        }
        const season = await createSeasonWithLifecycleAudit({
          leagueId: createData!.league_id,
          name: createData!.name,
          startsAt: createData!.starts_at,
          endsAt: createData!.ends_at,
          entryFeeCents: createData!.entry_fee_cents,
          currency: createData!.currency,
          maxTeams: createData!.max_teams,
          codeOfConductMd: createData!.code_of_conduct_md,
          status: createData!.status,
          actorId: guard.userId,
        });
        return jsonResult({ ok: true, mode: "confirmed", action, target_id: season.id, result: season, audit: "written in the same database transaction as the create" });
      }
      const expectedState = { row: snapshot.row, parent: snapshot.parent };
      const { data: result, error } = action === "league.delete"
        ? await sb.rpc("delete_league_if_unused", { p_league_id: targetId, p_actor_id: guard.userId })
        : action === "season.delete"
          ? await sb.rpc("delete_season_if_unused", { p_season_id: targetId, p_actor_id: guard.userId, p_expected_state: expectedState })
          : await sb.rpc("manage_league_lifecycle", {
            p_action: action,
            p_target_type: targetType,
            p_target_id: targetId,
            p_actor_id: guard.userId,
            p_patch: input.patch ?? {},
            p_reason: input.reason ?? null,
            p_expected_state: expectedState,
          });
      if (error) return errorResult("Lifecycle action could not be completed. Nothing changed.", "mutation_failed");
      if ((result as any)?.audit_failed) {
        return jsonResult({ ok: false, audit_failed: true, trace_id: (result as any).trace_id, message: "Could not record the audit. Nothing changed." });
      }
      if (!(result as any)?.ok) {
        return errorResult((result as any)?.reason ?? "Lifecycle action was refused.", action === "league.delete" || action === "season.delete" ? "delete_blocked" : "mutation_refused");
      }
      return jsonResult({
        ok: true,
        mode: "confirmed",
        action,
        target_id: targetId,
        result,
        audit: "written in the same database transaction as the lifecycle change",
      });
    } catch (err: any) {
      if (err instanceof LifecycleAuditFailure) {
        return jsonResult({ ok: false, audit_failed: true, trace_id: err.trace_id, message: err.message });
      }
      return errorResult("Lifecycle action failed. Nothing changed.", "mutation_failed");
    }
  },
});
