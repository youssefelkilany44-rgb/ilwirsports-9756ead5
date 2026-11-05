import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { errorResult, jsonResult, supabaseForUser } from "./_admin";
import { fingerprintConfirmState, issueConfirmToken, redeemConfirmTokens } from "./_confirm-token";
import { loadSessionLineup, saveLineupSettings, TEAM_NAME_MAX } from "@/lib/lineup/lineup.server";
import { defaultLimits } from "@/lib/lineup/formations";
import { requireSessionHost } from "@/lib/session-host-ops.server";
import { formationFor, lineupSnapshot, validSlotKeys } from "@/lib/mcp/session-lineup-mcp";

const TOOL_NAME = "host_set_lineup";

/**
 * 023 FR-017 host_set_lineup: team count, formation, team names and the bench size per team.
 * Host or ILWIR admin only.
 * Preview -> confirm_token (single use, bound to the exact lineup previewed) -> saveLineupSettings
 * (the lineup server's own host check, RPC and audit row `lineup.settings.update`).
 * Optional `enabled` turns spot picking on or off (omitted keeps the saved flag). Optional
 * `bench_per_team` (0..99) sets how many substitutes each team may hold; omitted keeps the
 * capacity-derived default. Active lineup capacity is derived from starters and bench in the same
 * atomic RPC, and the RPC refuses a bench smaller than the players already sitting on it.
 */
export default defineTool({
  name: "host_set_lineup",
  title: "Host: set the lineup (teams, formation, team names, bench size)",
  description:
    "Host (or admin) only. Sets a football or futsal lineup's team count (2-4), formation (for example 4-3-3 or futsal 1-2-1, from host_session_options), team names, on/off (enabled; omit to keep) and bench size per team (bench_per_team, 0-99; omit for the capacity-derived default). Active lineup capacity is derived from starters and bench and cannot exceed 200. First call without confirm_token returns a preview with the players who would move to the bench; second call with the same arguments and the confirm_token saves it atomically. Changing the formation moves players whose slot disappears to the bench of the same team and notifies them. Refused if a player sits on a team being removed, or if the bench would be smaller than the players already on it. Audited.",
  inputSchema: {
    session_id: z.string().uuid(),
    team_count: z.number().int().min(2).max(4),
    formation: z.string().trim().min(3).max(20),
    team_names: z.array(z.string().trim().min(1).max(TEAM_NAME_MAX)).max(4).optional(),
    enabled: z.boolean().optional(),
    bench_per_team: z.number().int().min(0).max(99).optional(),
    confirm_token: z.string().max(512).optional(),
  },
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  handler: async (
    { session_id, team_count, formation, team_names, enabled, bench_per_team, confirm_token },
    ctx,
  ) => {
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

    // The same integer bound the server and the RPC enforce. Checked here so an out-of-range
    // bench is refused before a preview token is minted.
    if (
      bench_per_team !== undefined &&
      (!Number.isInteger(bench_per_team) || bench_per_team < 0 || bench_per_team > 99)
    ) {
      return errorResult("Choose 0 to 99 bench players per team.", "INVALID_BENCH");
    }
    // Omitted: the number saveLineupSettings will derive from the capacity.
    const derivedBench = defaultLimits(picked, view.capacity ?? 0, team_count)?.subCap ?? 0;
    const effectiveBench = bench_per_team ?? derivedBench;

    const slots = new Set(validSlotKeys(picked));
    const movingToBench = view.spots.filter(
      (spot) => spot.teamIndex >= team_count || !slots.has(spot.slot),
    ).length;

    // Mirrors the RPC: each remaining team must fit its active SUBs plus the players whose
    // slot vanishes. Refusing here keeps the preview honest instead of minting a doomed token.
    const benchNeededPerTeam = Array.from(
      { length: team_count },
      (_, teamIndex) =>
        view.spots.filter(
          (spot) => spot.teamIndex === teamIndex && (spot.slot === "SUB" || !slots.has(spot.slot)),
        ).length,
    );
    const benchNeeded = Math.max(0, ...benchNeededPerTeam);
    if (effectiveBench < benchNeeded) {
      return errorResult(
        `${benchNeeded} player${benchNeeded === 1 ? " is" : "s are"} already on the bench of a team. Choose at least ${benchNeeded} bench places per team, or move them first.`,
        "SUB_CAP_FULL",
      );
    }

    // Bench and team count are the booking capacity, not just a pitch label.
    // The same value goes to the atomic capacity RPC as the browser path.
    const capacityAfter = (picked.slots.length + effectiveBench) * team_count;
    if (capacityAfter < 2 || capacityAfter > 200) {
      return errorResult(
        "This lineup would exceed the 200-player session limit. Reduce the bench size first.",
        "INVALID_CAPACITY",
      );
    }
    const target = `lineup-settings:${session_id}`;
    const fingerprint = fingerprintConfirmState({
      session_id,
      team_count,
      formation: picked.name,
      team_names: team_names ?? null,
      enabled: enabled ?? null,
      bench_per_team: effectiveBench,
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
            bench_per_team: effectiveBench,
            capacity_after: capacityAfter,
            bench_source: bench_per_team === undefined ? "capacity default" : "chosen",
            players_on_bench: view.spots.filter((spot) => spot.slot === "SUB").length,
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
      benchPerTeam: effectiveBench,
      capacity: capacityAfter,
      ...(enabled === undefined ? {} : { enabled }),
    });
    if (!saved.ok) return errorResult(saved.message, saved.code);

    return jsonResult(
      {
        mode: "applied",
        session_id,
        team_count: saved.teamCount,
        formation: saved.formation,
        bench_per_team: effectiveBench,
        capacity_after: saved.capacity,
        players_moved_to_bench: saved.moved.length,
      },
      "lineup_settings",
    );
  },
});
