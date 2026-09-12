import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireAdmin, guardError, supabaseServiceRole, jsonResult, errorResult } from "./_admin";
import { ILWIR_PILLARS } from "@/lib/ilwir-store-brand";

export default defineTool({
  name: "ilwir_generate_canva_brief",
  title: "ILWIR: generate Canva brief",
  description:
    "Admin-only. Canva-ready creative brief (format, headline, visual direction, color/material, 5-pillar copy, export sizes). Does not call Canva.",
  inputSchema: {
    product_id: z.string().uuid().optional(),
    feature_key: z.string().max(80).optional(),
    format: z.enum(["ig_post_1x1", "ig_story_9x16", "ig_reel_9x16", "poster_a3"]).optional(),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ product_id, feature_key, format }, ctx) => {
    const g = await requireAdmin(ctx);
    if (!g.ok) return guardError(g);
    if (!product_id && !feature_key)
      return errorResult("Provide product_id or feature_key", "bad_input");
    let subject = feature_key ?? "ILWIR";
    if (product_id) {
      try {
        const sb = supabaseServiceRole();
        const { data: p, error } = await sb
          .from("products")
          .select("title")
          .eq("id", product_id)
          .maybeSingle();
        if (error) return errorResult(error.message, "read_failed");
        if (p?.title) subject = p.title;
      } catch (error) {
        return errorResult(error instanceof Error ? error.message : String(error), "read_failed");
      }
    }
    const fmt = format ?? "ig_post_1x1";
    const sizes: Record<string, { w: number; h: number }> = {
      ig_post_1x1: { w: 1080, h: 1080 },
      ig_story_9x16: { w: 1080, h: 1920 },
      ig_reel_9x16: { w: 1080, h: 1920 },
      poster_a3: { w: 3508, h: 4961 },
    };
    return jsonResult(
      {
        is_draft: true,
        subject,
        format: fmt,
        export_size_px: sizes[fmt],
        headline: `${subject}. Built for the arena.`,
        visual_direction:
          "Obsidian black background, emerald depth, metallic gold accents, matte materials, cinematic lighting.",
        color_palette: ["#0B0B0F", "#0E3B2E", "#C9A24E"],
        material_language: "Matte, brushed metal, woven jersey texture, subtle grain.",
        pillar_copy: ILWIR_PILLARS.reduce<Record<string, string>>((acc, p) => {
          acc[p] = `${p}.`;
          return acc;
        }, {}),
        export_sizes_additional: [
          { name: "square", w: 1080, h: 1080 },
          { name: "portrait", w: 1080, h: 1350 },
          { name: "story", w: 1080, h: 1920 },
        ],
        brand_rules: [
          "No fake reviews, stats, crowds, or countdowns.",
          "Modest athlete kit only: compression pants or sports bottoms must completely cover both knees.",
          "Never override ILWIR wordmark colours.",
        ],
      },
      "canva_brief",
    );
  },
});
