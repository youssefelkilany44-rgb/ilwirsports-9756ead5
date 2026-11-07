import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { errorResult, jsonResult, supabaseForUser, supabaseServiceRole } from "./_admin";
import { classifyToolError } from "../_telemetry";
import { claimSpot, loadSessionLineup } from "@/lib/lineup/lineup.server";
import { formationFor, validSlotKeys, SLOT_KEY_PATTERN } from "@/lib/mcp/session-lineup-mcp";

function safeDatabaseError(operation: string, error: unknown) {
  const postgresCode = String((error as { code?: unknown } | null)?.code ?? "");
  const mapped = classifyToolError({ code: postgresCode, message: `Could not ${operation}.` });
  const hint = mapped.hint ?? "Retry once; if it repeats, ask a session admin to check the operation.";
  return errorResult(`host_seat_myself: ${mapped.message} — ${hint}`, mapped.code);
}

/**
 * Spec 017 FR-017-24 — the host takes their own playing spot.
 * Uses the same locked `join_session` RPC every player uses (capacity,
 * lifecycle and waitlist rules apply), with the caller's own token, so the
 * host's roster row and check-in QR are created exactly like a joiner's.
 */
export default defineTool({
  name: "host_seat_myself",
  title: "Host: put me on the roster (I'm playing)",
  description:
    "For the session HOST: join the roster and optionally claim their selected team+position in one guided action. When football/futsal lineup is enabled and the host has no position, ask for team_index and slot first; never silently count the host without assigning a position. Safe to call for a host already on the roster. Not for other players.",
  inputSchema: { session_id: z.string().uuid(), team_index: z.number().int().min(0).max(3).optional(), slot: z.string().regex(SLOT_KEY_PATTERN).optional() },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: async ({ session_id, team_index, slot }, ctx) => {
    if (!ctx.isAuthenticated()) return errorResult("Sign in to ILWIR first.", "unauthenticated");
    const userId = ctx.getUserId() as string;
    const sb = supabaseForUser(ctx) as any;
    const { data: s, error: sessionError } = await sb
      .from("sessions")
      .select("id, host_id, title, slug")
      .eq("id", session_id)
      .maybeSingle();
    if (sessionError) return safeDatabaseError("read the session", sessionError);
    if (!s) return errorResult("Session not found.", "not_found");
    if (s.host_id !== userId) return errorResult("Only the host can use this. Players join with join_session_with_confirmation.", "forbidden");
    const { data: mine, error: participantError } = await sb
      .from("session_participants")
      .select("status")
      .eq("session_id", session_id)
      .eq("user_id", userId)
      .maybeSingle();
    if (participantError) return safeDatabaseError("read your roster status", participantError);
    const lineup = await loadSessionLineup(sb, session_id, userId);
    if (lineup?.enabled) {
      const formation = formationFor(lineup, lineup.formation);
      const allowed = validSlotKeys(formation);
      if (team_index === undefined || !slot) {
        if (lineup.mySpot && mine && ["joined", "attended"].includes(mine.status)) {
          return jsonResult({ ok: true, already_on_roster: true, status: mine.status, host_position: { team_index: lineup.mySpot.teamIndex, slot: lineup.mySpot.slot } }, "host_seat");
        }
        return jsonResult({ status: "needs_input", questions: [
          { field: "team_index", ask: "Which team will you play for?", choices: lineup.teams.map((t) => ({ value: t.index, label: t.name })) },
          { field: "slot", ask: "Which playing position will you take?", choices: [...(formation?.slots ?? []).map((s) => ({ value: s.key, label: s.label })), { value: "SUB", label: "Substitute / bench" }] },
        ], next_step: "Get both host choices before seating the host. Do not default them." }, "host_position_questions");
      }
      if (team_index >= lineup.teamCount) return errorResult("That team does not exist.", "TEAM_OUT_OF_RANGE");
      if (!allowed.includes(slot)) return errorResult("This position is not part of the selected formation.", "SLOT_UNKNOWN");
    } else if (team_index !== undefined || slot !== undefined) {
      return errorResult("This session does not have an enabled football/futsal lineup.", "LINEUP_DISABLED");
    }
    const claimIfRequested = async () => {
      if (!lineup?.enabled || team_index === undefined || !slot) return null;
      const result = await claimSpot(sb, { sessionId: session_id, teamIndex: team_index, slot });
      return result.ok ? { status: "saved" as const, team_index, slot } : { status: "failed" as const, reason: result.message };
    };
    const setHostFlag = async () => (supabaseServiceRole() as any).rpc("set_session_include_host", {
      p_session_id: session_id,
      p_include_host: true,
      p_actor_id: userId,
    });
    if (mine && ["joined", "attended"].includes(mine.status)) {
      const { error: seatError } = await setHostFlag();
      if (seatError) return safeDatabaseError("update the host roster flag", seatError);
      const position = await claimIfRequested();
      return jsonResult({ ok: !position || position.status === "saved", already_on_roster: true, status: mine.status, host_position: position, next_step: position?.status === "failed" ? "Host remains on the roster; choose a different open lineup position." : undefined }, "host_seat");
    }
    const { data: status, error } = await sb.rpc("join_session", { _session_id: session_id });
    if (error) return safeDatabaseError("add you to the roster", error);
    const { error: seatError } = await setHostFlag();
    if (seatError) return safeDatabaseError("update the host roster flag", seatError);
    const position = status === "waitlist" ? null : await claimIfRequested();
    return jsonResult(
      {
        ok: !position || position.status === "saved",
        status,
        host_position: position,
        message: status === "waitlist" ? "The session is full — you're on the waitlist." : `You're on the roster for "${s.title}".`,
        session_link: `https://ilwirsports.app/sessions/${session_id}`,
      },
      "host_seat",
    );
  },
});
