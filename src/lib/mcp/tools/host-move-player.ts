import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { errorResult, jsonResult, supabaseForUser } from "./_admin";
import { fingerprintConfirmState, issueConfirmToken, redeemConfirmTokens } from "./_confirm-token";
import { hostMoveSpot, loadSessionLineup } from "@/lib/lineup/lineup.server";
import { requireSessionHost } from "@/lib/session-host-ops.server";
import {
  ACTIVE_LINEUP_STATUSES,
  formationFor,
  lineupSnapshot,
  resolveSessionPlayer,
  SLOT_KEY_PATTERN,
  validSlotKeys,
} from "@/lib/mcp/session-lineup-mcp";

const TOOL_NAME = "host_move_player";

/**
 * 023 FR-017 host_move_player: the host places one active player on a team and slot. Host or ILWIR
 * admin only. The player is found by exact display name, or by user_id, inside THIS session only.
 * Preview -> confirm_token -> hostMoveSpot (lineup server re-checks the host and writes its audit row).
 */
export default defineTool({
  name: "host_move_player",
  title: "Host: move a player to a team and slot",
  description:
    "Host (or admin) only. Moves one joined or attended player to a team (0 = Team 1) and slot key (for example GK, CB2, ST, or SUB for the bench). Find the player by exact display name, or by user_id from host_get_lineup. An ambiguous name returns the candidate names only and asks the host which one. First call returns a preview of the move; second call with the same arguments and confirm_token makes it. Joins can be locked: the host may still move players. Audited.",
  inputSchema: {
    session_id: z.string().uuid(),
    player_name: z.string().trim().min(1).max(60).optional(),
    user_id: z.string().uuid().optional(),
    team_index: z.number().int().min(0).max(3),
    slot: z.string().regex(SLOT_KEY_PATTERN, "Use a slot key such as GK, CB2 or SUB."),
    confirm_token: z.string().max(512).optional(),
  },
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  handler: async ({ session_id, player_name, user_id, team_index, slot, confirm_token }, ctx) => {
    const g = await requireSessionHost(ctx, session_id);
    if (!g.ok) return errorResult(g.message, g.code);
    const actorId = g.userId;
    const client = supabaseForUser(ctx);

    if (Boolean(player_name) === Boolean(user_id)) {
      return errorResult(
        "Give exactly one of: the player's exact display name, or their user_id.",
        "player_required",
      );
    }

    const found = await resolveSessionPlayer(
      g.sb,
      session_id,
      { player_name, user_id },
      ACTIVE_LINEUP_STATUSES,
    );
    if (!found.ok) {
      if (found.code === "player_ambiguous") {
        return jsonResult(
          { mode: "ambiguous", candidates: found.candidates, message: found.message },
          "lineup_move",
        );
      }
      return errorResult(found.message, found.code);
    }

    const view = await loadSessionLineup(client, session_id, actorId);
    if (!view) return errorResult("Session not found.", "session_not_found");
    if (team_index >= view.teamCount) {
      return errorResult("That team is not in this lineup.", "TEAM_OUT_OF_RANGE");
    }
    const picked = formationFor(view, view.formation);
    if (!validSlotKeys(picked).includes(slot)) {
      return errorResult("That position is not on this pitch.", "SLOT_UNKNOWN");
    }

    const current = view.spots.find((spot) => spot.userId === found.userId) ?? null;
    const occupant =
      view.spots.find((spot) => spot.teamIndex === team_index && spot.slot === slot) ?? null;
    const target = `lineup-move:${session_id}:${found.userId}`;
    const fingerprint = fingerprintConfirmState({
      session_id,
      user_id: found.userId,
      team_index,
      slot,
      lineup: lineupSnapshot(view),
    });

    if (!confirm_token) {
      return jsonResult(
        {
          mode: "preview",
          confirmation_required: true,
          confirm_token: issueConfirmToken({ actorId, tool: TOOL_NAME, target, fingerprint }),
          player: found.displayName,
          from: current ? { team_index: current.teamIndex, slot: current.slot } : null,
          to: { team_index, slot },
          occupied_by: occupant && occupant.userId !== found.userId ? occupant.displayName : null,
          next_action:
            "Ask the host to confirm this move. If yes, call host_move_player again with the same arguments and the confirm_token (valid 15 minutes).",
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
        "This confirm_token cannot be used for this move (it is stale, expired or already used). Ask for a fresh preview.",
        spent.code,
      );
    }

    const moved = await hostMoveSpot(client, actorId, {
      sessionId: session_id,
      userId: found.userId,
      teamIndex: team_index,
      slot,
    });
    if (!moved.ok) return errorResult(moved.message, moved.code);

    return jsonResult(
      { mode: "applied", player: found.displayName, team_index, slot },
      "lineup_move",
    );
  },
});
