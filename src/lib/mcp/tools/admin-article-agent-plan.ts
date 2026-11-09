/**
 * Authorized editorial planning, not arbitrary database control.
 *
 * An ILWIR admin may ask the Article Brain to prioritize a verified public
 * product. The hourly publisher still controls the spending lease, source
 * verification, correction, publication gate and rollback. This is auditable
 * intent for the agent, never direct publication or a data-access escalation.
 */
import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { errorResult, guardError, jsonResult, requireAdmin, supabaseServiceRole } from "./_admin";

export default defineTool({
  name: "admin_article_agent_plan",
  title: "Admin: prioritize a verified ILWIR article source",
  description:
    "Queue a real, public ILWIR product for the autonomous Article Brain to research, correct or publish on its next scheduled run. " +
    "Requires admin authority. Does not fabricate articles, bypass readiness checks, call an unbounded AI provider or touch sessions, users, money or private messages. " +
    "The queue is persisted as private planning memory with last action, source ID and operator intent.",
  inputSchema: {
    product_id: z.string().uuid(),
    intent: z.string().max(120).regex(/^[A-Za-z0-9 .,:'()&+\/-]*$/)
      .default("Research and publish a helpful source-backed product guide"),
  },
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  handler: async ({ product_id, intent }, ctx) => {
    const guard = await requireAdmin(ctx);
    if (!guard.ok) return guardError(guard);
    const sb = supabaseServiceRole();
    const { data: source, error: readError } = await sb.from("products")
      .select("id,slug,title,status,is_active,catalog_visible,archived_at")
      .eq("id", product_id).maybeSingle();
    if (readError || !source) return errorResult("Product source cannot be verified", "source_unavailable");
    if (source.status !== "published" || source.is_active !== true ||
        source.catalog_visible !== true || source.archived_at) {
      return errorResult("Only a verified, visible, currently buyable product can be prioritized", "not_public");
    }
    const key = `product:${source.id.toLowerCase()}`;
    const { error } = await sb.from("article_agent_memory").upsert({
      topic_key: key,
      kind: "product",
      state: "research",
      source_ids: [source.id],
      keywords: [],
      last_action: "owner_priority",
      last_reason: intent.trim().slice(0, 120) || "Review linked public product",
      canonical_url: null,
      checked_at: new Date().toISOString(),
      next_review_at: new Date().toISOString(),
    }, { onConflict: "topic_key" });
    if (error) return errorResult("Editorial plan could not be saved", "planning_unavailable");
    return jsonResult({
      queued: true,
      topic_key: key,
      product_slug: source.slug,
      next_step: "hourly_authenticated_article_agent_tick",
      note: "This queues source-backed planning; article publication still requires factual readiness and the daily cost lease.",
    });
  },
});
