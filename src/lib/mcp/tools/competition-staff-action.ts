import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireStaff, guardStaffError, COMPETITION_ROLES } from "./_staff";
import { errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import { logAdminMutation } from "./_admin-audit";
import { handleCompetitionPlayerStaffAction, type CompetitionPlayerStaffActionInput } from "@/lib/leagues/competition-player-staff-actions.server";
// Shared two-step token helper: actor- and tool-bound, single-use confirm tokens.
import {
  fingerprintConfirmState,
  issueConfirmToken,
  redeemConfirmTokens,
} from "./_confirm-token";

const TOOL_NAME = "competition_staff_action";

const ACTION = z.enum([
  "void_fixture",
  "auto_confirm_stale_sheets",
  "notify_captains",
  "message_player",
  "message_season",
  "remove_player",
  "remove_team",
  "report_player",
]);

async function notifyCaptains(
  sb: ReturnType<typeof supabaseServiceRole>,
  userIds: (string | null)[],
  title: string,
  body: string,
  url: string,
  event: string,
  dedupeKey: string,
) {
  const ids = Array.from(new Set(userIds.filter(Boolean) as string[]));
  if (!ids.length) return;
  const { notifyUsers } = await import("@/lib/notify.server");
  await notifyUsers({
    userIds: ids,
    category: "sessions",
    title,
    body,
    url,
    event,
    dedupeKey,
    source: "competition-staff-action",
  });
}

export default defineTool({
  name: "competition_staff_action",
  title: "Competition staff action (two-step)",
  description:
    "Staff only (admin/super_admin/tournament_manager). Void a fixture, auto-confirm stale score sheets, notify season captains, message current season players, remove a Flex player or eligible team entry, or report a current player. Player-facing messages include the staff reason. Paid entry removal requires an explicit refund-owed answer; it never moves money. First call returns a preview plus a 15-minute confirm token; the action runs ONLY on a second call echoing that token against unchanged state. Every execution is audited. Never invent scores, teams, or recipients.",
  inputSchema: {
    action: ACTION,
    season_id: z.string().uuid().optional(),
    fixture_id: z.string().uuid().optional(),
    reason: z.string().trim().min(2).max(500).optional(),
    message: z.string().trim().min(2).max(500).optional(),
    target_user_id: z.string().uuid().optional(),
    team_id: z.string().uuid().optional(),
    details: z.string().trim().max(500).optional(),
    refund_owed: z.boolean().optional(),
    older_than_hours: z.number().int().min(1).max(720).default(48),
    confirm_token: z.string().max(512).optional(),
    trace_id: z.string().max(128).optional().nullable(),
  },
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
  handler: async (input, ctx) => {
    const guard = await requireStaff(ctx, [...COMPETITION_ROLES]);
    if (!guard.ok) return guardStaffError(guard);
    const sb = supabaseServiceRole();
    const audit = async (action: string, targetTable: string, targetId: string, after: unknown) => {
      await logAdminMutation(sb, guard.userId, action, {
        tool: "competition_staff_action",
        table: targetTable,
        traceId: input.trace_id ?? null,
        rowCount: 1,
        extra: { target_id: targetId, after },
      });
    };

    if (input.action === "void_fixture") {
      if (!input.fixture_id) return errorResult("fixture_id is required.", "invalid_input");
      const { data: fx, error: fxError } = await sb
        .from("league_fixtures")
        .select(
          "id, status, season_id, home_team_id, away_team_id, home:home_team_id(name, captain_user_id), away:away_team_id(name, captain_user_id)",
        )
        .eq("id", input.fixture_id)
        .maybeSingle();
      if (fxError) return errorResult(fxError.message, "read_failed");
      if (!fx) return errorResult("Fixture not found.", "not_found");
      const preview = {
        action: input.action,
        fixture_id: input.fixture_id,
        status: (fx as any).status,
        home: (fx as any).home?.name ?? null,
        away: (fx as any).away?.name ?? null,
        will_happen: ["Set status void, clear both scores", "Notify both captains with the reason"],
      };
      const voidTarget = `void_fixture:${input.fixture_id}`;
      if (!input.confirm_token)
        return jsonResult(
          { ...preview, confirm_token: issueConfirmToken({ actorId: guard.userId, tool: TOOL_NAME, target: voidTarget, fingerprint: fingerprintConfirmState(preview) }), next_action: "Show this preview to the admin. Run only after they explicitly approve, by calling again with confirm_token and reason." },
          "competition_staff_preview",
        );
      if (!input.reason) return errorResult("A reason is required (shown to both captains).", "invalid_input");
      const redeemed = await redeemConfirmTokens(sb, {
        actorId: guard.userId,
        tool: TOOL_NAME,
        entries: [{ token: input.confirm_token, target: voidTarget, fingerprint: fingerprintConfirmState(preview) }],
      });
      if (!redeemed.ok) return errorResult(`Refused (${redeemed.code}). Request a fresh preview.`, redeemed.code);
      const { error } = await (sb as any)
        .from("league_fixtures")
        .update({ status: "void", void_reason: input.reason, home_score: null, away_score: null })
        .eq("id", input.fixture_id);
      if (error) return errorResult(error.message, "void_failed");
      await notifyCaptains(
        sb,
        [(fx as any).home?.captain_user_id, (fx as any).away?.captain_user_id],
        "Fixture voided",
        input.reason,
        "/leagues",
        "league_fixture_voided",
        `league_fixture_voided:${input.fixture_id}`,
      );
      await audit("league.fixture_voided", "league_fixtures", input.fixture_id, { status: "void" });
      return jsonResult({ fixture_id: input.fixture_id, voided: true }, "competition_staff_result");
    }

    if (input.action === "auto_confirm_stale_sheets") {
      if (!input.season_id) return errorResult("season_id is required.", "invalid_input");
      const cutoff = new Date(Date.now() - input.older_than_hours * 3600_000).toISOString();
      const { data: stale, error } = await sb
        .from("league_fixtures")
        .select("id")
        .eq("season_id", input.season_id)
        .eq("sheet_status", "pending_confirm")
        .lt("sheet_submitted_at", cutoff);
      if (error) return errorResult(error.message, "read_failed");
      const ids = ((stale ?? []) as any[]).map((r) => r.id);
      const preview = {
        action: input.action,
        season_id: input.season_id,
        older_than_hours: input.older_than_hours,
        will_confirm: ids,
        will_happen: [`Confirm ${ids.length} stale sheet(s) as-is (disputed sheets untouched)`],
      };
      const sheetsTarget = `auto_confirm_stale_sheets:${input.season_id}`;
      if (!input.confirm_token)
        return jsonResult(
          { ...preview, confirm_token: issueConfirmToken({ actorId: guard.userId, tool: TOOL_NAME, target: sheetsTarget, fingerprint: fingerprintConfirmState(preview) }), next_action: "Show this preview to the admin. Run only after they explicitly approve, by calling again with confirm_token." },
          "competition_staff_preview",
        );
      const redeemed = await redeemConfirmTokens(sb, {
        actorId: guard.userId,
        tool: TOOL_NAME,
        entries: [{ token: input.confirm_token, target: sheetsTarget, fingerprint: fingerprintConfirmState(preview) }],
      });
      if (!redeemed.ok) return errorResult(`Refused (${redeemed.code}). Request a fresh preview.`, redeemed.code);
      // Recompute the stale set at confirm time — fixtures confirmed since the
      // preview are not re-touched.
      const { data: fresh } = await sb
        .from("league_fixtures")
        .select("id")
        .eq("season_id", input.season_id)
        .eq("sheet_status", "pending_confirm")
        .lt("sheet_submitted_at", cutoff);
      const freshIds = ((fresh ?? []) as any[]).map((r) => r.id).filter((id: string) => ids.includes(id));
      for (const id of freshIds) {
        await (sb as any)
          .from("league_fixtures")
          .update({ sheet_status: "confirmed" })
          .eq("id", id)
          .eq("sheet_status", "pending_confirm");
      }
      await audit("league.sheets_auto_confirmed", "league_fixtures", input.season_id, { flipped: freshIds });
      return jsonResult({ season_id: input.season_id, flipped: freshIds }, "competition_staff_result");
    }

    if (["message_player", "message_season", "remove_player", "remove_team", "report_player"].includes(String(input.action))) {
      return handleCompetitionPlayerStaffAction(input as CompetitionPlayerStaffActionInput, guard.userId);
    }
    if (input.action !== "notify_captains") {
      return errorResult("Unsupported competition staff action.", "invalid_input");
    }
    // notify_captains
    if (!input.season_id) return errorResult("season_id is required.", "invalid_input");
    const { data: teams, error: teamError } = await sb
      .from("league_teams")
      .select("captain_user_id")
      .eq("season_id", input.season_id)
      .eq("status", "confirmed");
    if (teamError) return errorResult(teamError.message, "read_failed");
    const captains = Array.from(
      new Set(((teams ?? []) as any[]).map((t) => t.captain_user_id).filter(Boolean)),
    ) as string[];
    const preview = {
      action: input.action,
      season_id: input.season_id,
      recipients: captains.length,
      will_happen: [`Send a notice to ${captains.length} confirmed squad captain(s)`],
    };
    const notifyTarget = `notify_captains:${input.season_id}`;
    if (!input.confirm_token)
      return jsonResult(
        { ...preview, confirm_token: issueConfirmToken({ actorId: guard.userId, tool: TOOL_NAME, target: notifyTarget, fingerprint: fingerprintConfirmState(preview) }), next_action: "Show this preview to the admin. Run only after they explicitly approve, by calling again with confirm_token and message." },
        "competition_staff_preview",
      );
    if (!input.message) return errorResult("A message is required.", "invalid_input");
    const redeemed = await redeemConfirmTokens(sb, {
      actorId: guard.userId,
      tool: TOOL_NAME,
      entries: [{ token: input.confirm_token, target: notifyTarget, fingerprint: fingerprintConfirmState(preview) }],
    });
    if (!redeemed.ok) return errorResult(`Refused (${redeemed.code}). Request a fresh preview.`, redeemed.code);
    await notifyCaptains(sb, captains, "League notice", input.message, "/leagues", "league_staff_notice", `league_staff_notice:${input.season_id}:${Date.now()}`);
    await audit("league.season_notified", "league_seasons", input.season_id, { recipients: captains.length });
    return jsonResult({ season_id: input.season_id, recipients: captains.length }, "competition_staff_result");
  },
});
