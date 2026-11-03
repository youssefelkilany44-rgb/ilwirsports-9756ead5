import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { errorResult, jsonResult, supabaseForUser } from "./_admin";
import { loadSessionLineup } from "@/lib/lineup/lineup.server";
import { formationFor, openSlotsByTeam, spotOutput } from "@/lib/mcp/session-lineup-mcp";

/**
 * 023 FR-017 get_session_lineup: the lineup as the signed-in viewer may see it. The caller's own client
 * is used, so RLS decides which spots and sessions are visible (the same loader the app uses). Anonymous
 * callers are refused: the spots table is not granted to anonymous users. Never returns user ids,
 * phone numbers, emails, payment data or the WhatsApp group link.
 */
export default defineTool({
  name: "get_session_lineup",
  title: "Get a session's lineup (who is where)",
  description:
    "Signed-in, read-only. Returns a session's lineup as the viewer may see it: teams and names, formation, each spot (player display name, slot, and the payment tick label), the open spots per team and the viewer's own spot. Sessions and spots you cannot see are reported as not found. Never returns phone numbers, emails, user ids, payment references or the WhatsApp group link.",
  inputSchema: { session_id: z.string().uuid() },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ session_id }, ctx) => {
    if (!ctx.isAuthenticated())
      return errorResult("Sign in to see a session's lineup.", "unauthenticated");
    const viewerId = ctx.getUserId() as string;

    const view = await loadSessionLineup(supabaseForUser(ctx), session_id, viewerId);
    if (!view) return errorResult("Session not found.", "session_not_found");

    const formation = formationFor(view, view.formation);
    const open = openSlotsByTeam(view, formation);
    return jsonResult(
      {
        session_id,
        enabled: view.enabled,
        sport: view.sport,
        format: view.format,
        formation: view.formation || null,
        team_count: view.teamCount,
        teams: view.teams.map((team) => ({
          index: team.index,
          name: team.name,
          filled: view.spots.filter((spot) => spot.teamIndex === team.index).length,
          open_slots: open.find((entry) => entry.team_index === team.index)?.open_slots ?? [],
        })),
        // A payment tick is shown only on the viewer's own spot: another player's payment state is not shared.
        spots: view.spots.map((spot) => ({
          ...spotOutput(spot, false),
          tick: spot.userId === viewerId ? (spot.tick?.label ?? null) : null,
        })),
        // The viewer's own spot, without any user id: the MCP surface never
        // carries identifiers, only team and slot.
        my_spot: view.mySpot ? { teamIndex: view.mySpot.teamIndex, slot: view.mySpot.slot } : null,
      },
      "session_lineup",
    );
  },
});
