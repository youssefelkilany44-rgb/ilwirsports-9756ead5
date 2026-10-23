import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireAdmin, guardError, errorResult, jsonResult } from "./_admin";
import { CANONICAL_PILLAR_KEYS } from "@/lib/store-product-truth";
import { classifyToolError } from "../_telemetry";

function safeDatabaseError(operation: string, error: unknown, failureCode?: string) {
  const postgresCode = String((error as { code?: unknown } | null)?.code ?? "");
  const mapped = classifyToolError({ code: postgresCode, message: `Could not ${operation}.` });
  const hint = mapped.hint ?? "Retry once; if it repeats, ask an admin to check this operation.";
  const code = failureCode !== undefined && !postgresCode && mapped.code === "uncaught" ? failureCode : mapped.code;
  return errorResult(`publish_product_page: ${mapped.message} — ${hint}`, code);
}

export default defineTool({
  name: "publish_product_page",
  title: "Publish product page content (FAQ + pillars)",
  description:
    "Copy an admin-only FAQ/pillar draft into the product content fields. First call returns a preview of exactly what would be copied; the copy happens only after a second call with confirm=true. This does not activate the product or publish it to shoppers; use store_publish_product_with_confirmation for that. Admin only.",
  inputSchema: { product_id: z.string().uuid(), confirm: z.boolean().default(false) },
  annotations: { readOnlyHint: false, idempotentHint: false, openWorldHint: false },
  handler: async ({ product_id, confirm }, ctx) => {
    const guard = await requireAdmin(ctx);
    if (!guard.ok) return guardError(guard);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: product, error: productError } = await supabaseAdmin
      .from("products")
      .select("id")
      .eq("id", product_id)
      .maybeSingle();
    if (productError) return safeDatabaseError("read the product", productError, "read_failed");
    if (!product) return errorResult("Product not found", "not_found");
    const { data: draft, error: draftError } = await supabaseAdmin
      .from("product_seo_drafts")
      .select("*")
      .eq("product_id", product_id)
      .maybeSingle();
    if (draftError) return safeDatabaseError("read the product content draft", draftError, "read_failed");
    if (!draft) return errorResult("No draft to publish", "no_draft");
    const faq = Array.isArray((draft as any).faq) ? (draft as any).faq : null;
    const rawPillars = (draft as any).pillars;
    let pillars: Record<string, string | null> | null = null;
    if (rawPillars && typeof rawPillars === "object") {
      pillars = {};
      for (const k of CANONICAL_PILLAR_KEYS) {
        const v = (rawPillars as any)[k];
        pillars[k] = typeof v === "string" && v.trim() ? v.trim() : null;
      }
      if (!Object.values(pillars).some(Boolean)) pillars = null;
    }
    if (!confirm) {
      return jsonResult(
        {
          product_id,
          would_copy: { faq, pillars },
          confirmation_required: true,
          next_action:
            "Show this preview to the admin. Copy only after they explicitly approve confirm=true.",
        },
        "result",
      );
    }
    const { data: updated, error } = await supabaseAdmin
      .from("products")
      .update({ faq, pillars } as any)
      .eq("id", product_id)
      .select("id, faq, pillars")
      .single();
    if (error) return safeDatabaseError("publish the product content", error);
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
