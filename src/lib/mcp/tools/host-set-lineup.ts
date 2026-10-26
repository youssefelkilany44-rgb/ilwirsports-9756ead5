import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { errorResult, jsonResult, supabaseForUser } from "./_admin";
import { fingerprintConfirmState, issueConfirmToken, redeemConfirmTokens } from "./_confirm-token";
import { loadSessionLineup, saveLineupSettings, TEAM_NAME_MAX } from "@/lib/lineup/lineup.server";
import { requireSessionHost } from "@/lib/session-host-ops.server";
import { formationFor, lineupSnapshot, validSlotKeys } from "@/lib/mcp/session-lineup-mcp";

const TOOL_NAME = "host_set_lineup";

/**
 * 023 FR-017 host_set_lineup: team count, formation and team names. Host or ILWIR admin only.
 * Preview -> confirm_token (single use, bound to the exact lineup previewed) -> saveLineupSettings
 * (the lineup server's own host check, RPC and audit row `lineup.settings.update`).
 * Optional `enabled` turns spot picking on or off (omitted keeps the saved flag). Custom position caps
 * are not exposed: saveLineupSettings derives them from the formation.
 */
export default defineTool({
  name: "host_set_lineup",
  title: "Host: set the lineup (teams, formation, team names)",
  description:
    "Host (or admin) only. Sets a football or futsal lineup's team count (2-4), formation, on/off (enabled; omit to keep),  (for example 4-3-3 or futsal 1-2-1, from host_session_options) and team names. First call without confirm_token returns a preview with the players who would move to the bench; second call with the same arguments and the confirm_token saves it. Changing the formation moves players whose slot disappears to the bench of the same team and notifies them. Refused if a player sits on a team being removed. Audited.",
  inputSchema: {
    session_id: z.string().uuid(),
    team_count: z.number().int().min(2).max(4),
    formation: z.string().trim().min(3).max(20),
    team_names: z.array(z.string().trim().min(1).max(TEAM_NAME_MAX)).max(4).optional(),
    enabled: z.boolean().optional(),
    confirm_token: z.string().max(512).optional(),
  },
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  handler: async ({ session_id, team_count, formation, team_names, enabled, confirm_token }, ctx) => {
    const g = await requireSessionHost(ctx, session_id);
    if (!g.ok) return errorResult(g.message, g.code);
    const actorId = g.userId;
    const client = supabaseForUser(ctx);

    const view = await loadSessionLineup(client, session_id, actorId);
    if (!view) return errorResult("Session not found.", "session_not_found");

    const picked = view.sport ? formationFor(view, formation) : null;
    if (!picked) {
      return errorResult(
        "That formation does not fit this sport and format. Call host_session_options for the choices.",
        "INVALID_FORMATION",
      );
    }

    const slots = new Set(validSlotKeys(picked));
    const movingToBench = view.spots.filter(
      (spot) => spot.teamIndex >= team_count || !slots.has(spot.slot),
    ).length;

    const target = `lineup-settings:${session_id}`;
    const fingerprint = fingerprintConfirmState({
      session_id,
      team_count,
      formation: picked.name,
      team_names: team_names ?? null,
      enabled: enabled ?? null,
      lineup: lineupSnapshot(view),
    });

    if (!confirm_token) {
      return jsonResult(
        {
          mode: "preview",
          confirmation_required: true,
          confirm_token: issueConfirmToken({ actorId, tool: TOOL_NAME, target, fingerprint }),
          summary: {
            sport: view.sport,
            format: view.format,
            team_count,
            formation: picked.name,
            starters_per_team: picked.slots.length,
            team_names: team_names ?? "keep the saved names",
            enabled: enabled ?? "keep the saved on/off setting",
            players_moved_to_bench: movingToBench,
          },
          next_action:
            "Show this summary and ask the host to confirm. If yes, call host_set_lineup again with the same arguments and the confirm_token (valid 15 minutes).",
        },
        "lineup_preview",
      );
    }

    const spent = await redeemConfirmTokens(client, {
      actorId,
      tool: TOOL_NAME,
      entries: [{ token: confirm_token, target, fingerprint }],
    });
    if (!spent.ok) {
      return errorResult(
        "This confirm_token cannot be used for this lineup (it is stale, expired or already used). Ask for a fresh preview.",
        spent.code,
      );
    }

    const saved = await saveLineupSettings(client, actorId, {
      sessionId: session_id,
      teamCount: team_count,
      formation: picked.name,
      teams: team_names?.map((name) => ({ name })),
      ...(enabled === undefined ? {} : { enabled }),
    });
    if (!saved.ok) return errorResult(saved.message, saved.code);

    return jsonResult(
      {
        mode: "applied",
        session_id,
        team_count: saved.teamCount,
        formation: saved.formation,
        players_moved_to_bench: saved.moved.length,
      },
      "lineup_settings",
    );
  },
});
