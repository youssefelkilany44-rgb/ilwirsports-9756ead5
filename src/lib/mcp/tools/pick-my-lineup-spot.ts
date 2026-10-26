import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { errorResult, jsonResult, supabaseForUser } from "./_admin";
import { fingerprintConfirmState, issueConfirmToken, redeemConfirmTokens } from "./_confirm-token";
import { writeAdminAudit } from "@/lib/admin-audit.server";
import { claimSpot, loadSessionLineup } from "@/lib/lineup/lineup.server";
import {
  formationFor,
  lineupSnapshot,
  SLOT_KEY_PATTERN,
  validSlotKeys,
} from "@/lib/mcp/session-lineup-mcp";

const TOOL_NAME = "pick_my_lineup_spot";

/**
 * 023 FR-017 pick_my_lineup_spot: the signed-in player takes a free spot in the lineup.
 * Preview -> confirm_token -> claimSpot (the claim RPC re-checks the join, the lock and the slot under
 * lock; a taken slot is refused by the database) -> an audit row, because claimSpot does not write one.
 */
export default defineTool({
  name: "pick_my_lineup_spot",
  title: "Player: pick my spot in the lineup",
  description:
    "Signed-in player. Takes a free spot for you in a session's lineup, after you have joined the session. Give the team (0 = Team 1) and the slot key (for example CB2 or SUB) from get_session_lineup. First call returns a preview; second call with the same arguments and confirm_token takes the spot. The database refuses a taken spot ('Just taken, pick another'). Audited.",
  inputSchema: {
    session_id: z.string().uuid(),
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
  handler: async ({ session_id, team_index, slot, confirm_token }, ctx) => {
    if (!ctx.isAuthenticated()) return errorResult("Sign in to pick a spot.", "unauthenticated");
    const userId = ctx.getUserId() as string;
    const client = supabaseForUser(ctx);

    const view = await loadSessionLineup(client, session_id, userId);
    if (!view) return errorResult("Session not found.", "session_not_found");
    if (!view.enabled)
      return errorResult("Spot picking is off for this session.", "LINEUP_DISABLED");
    if (team_index >= view.teamCount) {
      return errorResult("That team is not in this lineup.", "TEAM_OUT_OF_RANGE");
    }
    const picked = formationFor(view, view.formation);
    if (!validSlotKeys(picked).includes(slot)) {
      return errorResult("That position is not on this pitch.", "SLOT_UNKNOWN");
    }
    const occupant = view.spots.find(
      (spot) => spot.teamIndex === team_index && spot.slot === slot && spot.userId !== userId,
    );
    if (occupant) return errorResult("Just taken — pick another.", "SLOT_TAKEN");

    const mine = view.mySpot;
    const target = `lineup-claim:${session_id}`;
    const fingerprint = fingerprintConfirmState({
      session_id,
      user_id: userId,
      team_index,
      slot,
      lineup: lineupSnapshot(view),
    });

    if (!confirm_token) {
      return jsonResult(
        {
          mode: "preview",
          confirmation_required: true,
          confirm_token: issueConfirmToken({
            actorId: userId,
            tool: TOOL_NAME,
            target,
            fingerprint,
          }),
          from: mine ? { team_index: mine.teamIndex, slot: mine.slot } : null,
          to: { team_index, slot },
          next_action:
            "Ask the player to confirm. If yes, call pick_my_lineup_spot again with the same arguments and the confirm_token (valid 15 minutes).",
        },
        "lineup_preview",
      );
    }

    const spent = await redeemConfirmTokens(client, {
      actorId: userId,
      tool: TOOL_NAME,
      entries: [{ token: confirm_token, target, fingerprint }],
    });
    if (!spent.ok) {
      return errorResult(
        "This confirm_token cannot be used for this pick (it is stale, expired or already used). Ask for a fresh preview.",
        spent.code,
      );
    }

    const claimed = await claimSpot(client, { sessionId: session_id, teamIndex: team_index, slot });
    if (!claimed.ok) return errorResult(claimed.message, claimed.code);

    await writeAdminAudit({
      actorUserId: userId,
      action: "lineup.spot.claim",
      targetTable: "session_lineup_spots",
      targetId: session_id,
      after: { team_index, slot_key: slot },
      metadata: { via: "mcp", tool: TOOL_NAME },
    });

    return jsonResult({ mode: "applied", session_id, team_index, slot }, "lineup_claim");
  },
});
