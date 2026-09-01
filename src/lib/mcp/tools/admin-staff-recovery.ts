import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { COMPETITION_ROLES, guardStaffError, requireStaff } from "./_staff";
import { supabaseServiceRole } from "./_admin";
import { logAdminMutation } from "./_admin-audit";

export default defineTool({
  name: "admin_staff_recovery",
  title: "Competition Staff: Incident Recovery",
  description:
    "Execute authorized recovery actions for exceptional competition incidents (e.g. void dispute, force match confirmation, recalculate standings snapshot, rollback stage). Fully audited.",
  annotations: {
    destructiveHint: true,
  },
  inputSchema: {
    action: z.enum([
      "force_confirm_match",
      "override_match_result",
      "void_dispute",
      "reset_match_status",
      "reopen_season",
    ]).describe("Recovery action to execute"),
    target_id: z.string().uuid().describe("Target entity UUID (match_id or season_id)"),
    reason: z.string().min(10).describe("Auditable staff justification for emergency override"),
    payload: z.record(z.any()).optional().describe("Additional action payload"),
  },
  handler: async (input: any, ctx) => {
    const g = await requireStaff(ctx, [...COMPETITION_ROLES, "moderator"]);
    if (!g.ok) return guardStaffError(g);

    const sb = supabaseServiceRole();

    if (input.action === "force_confirm_match" || input.action === "override_match_result") {
      const { data: before } = await sb.from("league_matches").select("*").eq("id", input.target_id).single();
      const updates: any = { status: "completed", is_disputed: false, updated_at: new Date().toISOString() };
      if (input.payload?.home_score !== undefined) updates.home_score = input.payload.home_score;
      if (input.payload?.away_score !== undefined) updates.away_score = input.payload.away_score;

      const { data: after, error } = await sb
        .from("league_matches")
        .update(updates)
        .eq("id", input.target_id)
        .select()
        .single();

      if (error) return { content: [{ type: "text", text: error.message }], isError: true };

      await logAdminMutation(sb, g.userId, "admin_staff_recovery", {
        tool: "admin_staff_recovery",
        table: "league_matches",
        rowCount: 1,
        patch: updates,
        extra: { before, after, reason: input.reason, action: input.action },
      });

      return {
        content: [{ type: "text", text: `Match ${input.target_id} overridden/force-confirmed with audited reason: ${input.reason}` }],
        structuredContent: { ok: true, match: after },
      };
    }

    if (input.action === "void_dispute") {
      const { data: before } = await sb.from("league_matches").select("*").eq("id", input.target_id).single();
      const { data: after, error } = await sb
        .from("league_matches")
        .update({ is_disputed: false, updated_at: new Date().toISOString() })
        .eq("id", input.target_id)
        .select()
        .single();

      if (error) return { content: [{ type: "text", text: error.message }], isError: true };

      await logAdminMutation(sb, g.userId, "admin_staff_recovery", {
        tool: "admin_staff_recovery",
        table: "league_matches",
        rowCount: 1,
        patch: { is_disputed: false },
        extra: { before, after, reason: input.reason, action: input.action },
      });

      return {
        content: [{ type: "text", text: `Dispute on match ${input.target_id} voided.` }],
        structuredContent: { ok: true, match: after },
      };
    }

    if (input.action === "reset_match_status") {
      const { data: before } = await sb.from("league_matches").select("*").eq("id", input.target_id).single();
      const patch = { status: input.payload?.status || "scheduled", is_disputed: false, updated_at: new Date().toISOString() };
      const { data: after, error } = await sb
        .from("league_matches")
        .update(patch)
        .eq("id", input.target_id)
        .select()
        .single();

      if (error) return { content: [{ type: "text", text: error.message }], isError: true };

      await logAdminMutation(sb, g.userId, "admin_staff_recovery", {
        tool: "admin_staff_recovery",
        table: "league_matches",
        rowCount: 1,
        patch,
        extra: { before, after, reason: input.reason, action: input.action },
      });

      return {
        content: [{ type: "text", text: `Match ${input.target_id} reset.` }],
        structuredContent: { ok: true, match: after },
      };
    }

    if (input.action === "reopen_season") {
      const { data: before } = await sb.from("league_seasons").select("*").eq("id", input.target_id).single();
      const patch = { status: "active", updated_at: new Date().toISOString() };
      const { data: after, error } = await sb
        .from("league_seasons")
        .update(patch)
        .eq("id", input.target_id)
        .select()
        .single();

      if (error) return { content: [{ type: "text", text: error.message }], isError: true };

      await logAdminMutation(sb, g.userId, "admin_staff_recovery", {
        tool: "admin_staff_recovery",
        table: "league_seasons",
        rowCount: 1,
        patch,
        extra: { before, after, reason: input.reason, action: input.action },
      });

      return {
        content: [{ type: "text", text: `Season ${input.target_id} reopened to active status.` }],
        structuredContent: { ok: true, season: after },
      };
    }

    return {
      content: [{ type: "text", text: `[invalid_action] Unrecognized action: ${input.action}` }],
      isError: true,
    };
  },
});
