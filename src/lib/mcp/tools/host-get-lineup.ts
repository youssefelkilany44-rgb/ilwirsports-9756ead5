import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { errorResult, jsonResult, supabaseForUser } from "./_admin";
import { loadSessionLineup } from "@/lib/lineup/lineup.server";
import { requireSessionHost } from "@/lib/session-host-ops.server";
import { formationFor, openSlotsByTeam, spotOutput } from "@/lib/mcp/session-lineup-mcp";

/**
 * 023 FR-017 host_get_lineup: the host's full view of the pitch. Host or ILWIR admin only.
 * Read path is the same loader the browser uses (loadSessionLineup), with the caller's own client.
 */
export default defineTool({
  name: "host_get_lineup",
  title: "Host: the lineup for my session (teams, spots, open places)",
  description:
    "Host (or admin) only. Returns the lineup: whether it is on, the sport and format, the formation, team count and names, every team's spots (player display name, slot, payment tick label), the open spots per team and totals. Each spot includes user_id so a name can be disambiguated. Never returns phone numbers, emails, payment references or the WhatsApp link.",
  inputSchema: { session_id: z.string().uuid() },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ session_id }, ctx) => {
    const g = await requireSessionHost(ctx, session_id);
    if (!g.ok) return errorResult(g.message, g.code);

    const view = await loadSessionLineup(supabaseForUser(ctx), session_id, g.userId);
    if (!view) return errorResult("Session not found.", "session_not_found");

    const formation = formationFor(view, view.formation);
    const open = openSlotsByTeam(view, formation);
    const startersPerTeam = formation?.slots.length ?? 0;
    const startersNeeded = view.teamCount * startersPerTeam;
    const filled = view.spots.length;

    return jsonResult(
      {
        session_id,
        enabled: view.enabled,
        sport: view.sport,
        format: view.format,
        formation: view.formation || null,
        team_count: view.teamCount,
        teams: view.teams.map((team) => {
          const teamSpots = view.spots.filter((spot) => spot.teamIndex === team.index);
          return {
            index: team.index,
            name: team.name,
            filled: teamSpots.length,
            open_slots: open.find((entry) => entry.team_index === team.index)?.open_slots ?? [],
            spots: teamSpots.map((spot) => spotOutput(spot, true)),
          };
        }),
        bench: view.spots.filter((spot) => spot.slot === "SUB").length,
        counts: {
          starters_needed: startersNeeded,
          filled,
          open_starting_spots: Math.max(
            0,
            startersNeeded - view.spots.filter((spot) => spot.slot !== "SUB").length,
          ),
        },
      },
      "session_lineup",
    );
  },
});
