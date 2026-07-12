import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireAdmin, guardError, errorResult, jsonResult } from "./_admin";

const PILLAR_KEYS = [
  "sports_identity",
  "brotherhood",
  "deen",
  "community",
  "identity",
  "story",
] as const;

export default defineTool({
  name: "publish_product_page",
  title: "Publish product page (FAQ + pillars)",
  description:
    "Copy the admin-only product content draft (faq, pillars) from product_seo_drafts into the live products row, delete the draft, and log the publish to the store audit trail. Admin only.",
  inputSchema: { product_id: z.string().uuid() },
  annotations: { readOnlyHint: false, idempotentHint: false, openWorldHint: false },
  handler: async ({ product_id }, ctx) => {
    const guard = await requireAdmin(ctx);
    if (!guard.ok) return guardError(guard);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: product } = await supabaseAdmin
      .from("products")
      .select("id")
      .eq("id", product_id)
      .maybeSingle();
    if (!product) return errorResult("Product not found");
    const { data: draft } = await supabaseAdmin
      .from("product_seo_drafts")
      .select("*")
      .eq("product_id", product_id)
      .maybeSingle();
    if (!draft) return errorResult("No draft to publish");
    const faq = Array.isArray((draft as any).faq) ? (draft as any).faq : null;
    const rawPillars = (draft as any).pillars;
    let pillars: Record<string, string | null> | null = null;
    if (rawPillars && typeof rawPillars === "object") {
      pillars = {};
      for (const k of PILLAR_KEYS) {
        const v = (rawPillars as any)[k];
        pillars[k] = typeof v === "string" && v.trim() ? v.trim() : null;
      }
      if (!Object.values(pillars).some(Boolean)) pillars = null;
    }
    const { data: updated, error } = await supabaseAdmin
      .from("products")
      .update({ faq, pillars } as any)
      .eq("id", product_id)
      .select("id, faq, pillars")
      .single();
    if (error) return errorResult(error.message);
    await supabaseAdmin.from("product_seo_drafts").delete().eq("product_id", product_id);
    await supabaseAdmin.from("store_audit_log").insert({
      actor: guard.userId,
      action: "product_published",
      entity: "product",
      entity_id: product_id,
      after: { via: "mcp", at: new Date().toISOString() },
    } as any);
    return jsonResult({ published: updated }, "result");
  },
});
