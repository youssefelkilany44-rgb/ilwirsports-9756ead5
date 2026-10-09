/**
 * Admin-only: enqueue a promo push campaign that respects the new
 * `notif_promos` preference category and the no-PII payload rule.
 *
 * Supports `dry_run=true` to preview the payload without inserting.
 */
import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireAdmin, guardError, supabaseServiceRole, jsonResult, errorResult } from "./_admin";
import { checkNoPii } from "@/lib/notification-matrix";
import type { Json, TablesInsert } from "@/integrations/supabase/types";

export default defineTool({
  name: "admin_send_promo_campaign",
  title: "Admin: send promo campaign",
  description:
    "Admin-only. Enqueues a promo/store push campaign (category=promos) so it respects notif_promos preferences. Blocks payloads containing emails, phone numbers, or auth tokens. Supports dry_run.",
  inputSchema: {
    title: z.string().trim().min(1).max(120),
    body: z.string().trim().min(1).max(500),
    url: z.string().trim().max(500).optional(),
    audience: z
      .object({
        type: z.enum(["all", "role", "city", "club", "session", "topic"]).optional(),
        role: z.string().optional(),
        city: z.string().optional(),
        club_id: z.string().uuid().optional(),
        session_id: z.string().uuid().optional(),
        topic: z.string().optional(),
      })
      .optional(),
    scheduled_at: z.string().datetime().optional(),
    dry_run: z.boolean().optional(),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  handler: async ({ title, body, url, audience, scheduled_at, dry_run }, ctx) => {
    const g = await requireAdmin(ctx);
    if (!g.ok) return guardError(g);

    const pii = checkNoPii({ title, body, url: url ?? null });
    if (!pii.ok) {
      return errorResult(
        `Payload rejected: ${pii.reason} in ${pii.field}. Promo pushes must not contain emails, phone numbers, or tokens.`,
        "pii_check_failed",
      );
    }

    // Only real push_campaigns columns (FR-019-10), typed against the generated Insert so a
    // phantom column fails tsc. The category column marks it a promo.
    const payload: TablesInsert<"push_campaigns"> = {
      title,
      body,
      url: url ?? null,
      category: "promos",
      status: dry_run ? "draft" : "queued",
      audience: (audience ?? { type: "all" }) as Json,
      scheduled_at: scheduled_at ?? new Date().toISOString(),
      created_by: g.userId,
      is_test: false,
    };

    if (dry_run) {
      return jsonResult({ dry_run: true, would_insert: payload });
    }

    try {
      const sb = supabaseServiceRole();
      const { data, error } = await sb
        .from("push_campaigns")
        .insert(payload)
        .select("id,status,scheduled_at")
        .single();
      if (error) return errorResult(`Insert failed: ${error.message}`, "campaign_insert_failed");
      return jsonResult({ ok: true, campaign: data });
    } catch (e) {
      const msg = e instanceof Error ? e.message : "unknown_error";
      return errorResult(`Insert failed: ${msg}`, "campaign_insert_failed");
    }
  },
});
