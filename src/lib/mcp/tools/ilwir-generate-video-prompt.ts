import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireAdmin, guardError, supabaseServiceRole, jsonResult, errorResult } from "./_admin";

const BRAND = [
  "Obsidian black, emerald depth, metallic gold accents",
  "Premium sports-tech, cinematic, matte materials, subtle grain",
  "Muslim athlete — quiet confidence, no ego",
  "Modest kit: jersey plus long compression pants/tights or full-length bottoms covering knees",
  "No fake claims, no fake stats, no fake crowds",
];

const PILLARS = ["Sports", "Brotherhood", "Community", "Deen", "Identity"];

export default defineTool({
  name: "ilwir_generate_video_prompt",
  title: "ILWIR: generate video prompt",
  description:
    "Admin-only. Brand-safe video prompt blocks + captions for Seedance / Omni / Canva / generic engines.",
  inputSchema: {
    product_id: z.string().uuid().optional(),
    feature_key: z.string().max(80).optional(),
    engine: z.enum(["seedance", "omni", "canva", "generic"]),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ product_id, feature_key, engine }, ctx) => {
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
    const scenes = [
      { t: "0-2s", beat: `Close-up: ${subject} — matte texture, gold thread catches light` },
      { t: "2-5s", beat: "Athlete in modest kit strides across obsidian court, emerald rim light" },
      { t: "5-8s", beat: "Micro-details: stitch, grip, cuff — no talking heads, no fake stats" },
      { t: "8-10s", beat: "ILWIR wordmark reveal on obsidian, gold underline" },
    ];
    const captions = [
      "Built for the arena.",
      "Modest. Premium. ILWIR.",
      ...PILLARS.map((p) => `${p}.`),
    ];
    const enginePrompt = {
      seedance: `Cinematic 10s vertical 9:16. Subject: ${subject}. ${BRAND.join(". ")}. Scenes: ${scenes.map((s) => `${s.t} ${s.beat}`).join(" | ")}.`,
      omni: { subject, brand: BRAND, scenes, ratio: "9:16", duration_s: 10 },
      canva: { format: "9:16 short video", subject, brand: BRAND, scenes, captions },
      generic: { subject, brand_rules: BRAND, scenes, captions },
    }[engine];
    return jsonResult(
      { is_draft: true, engine, subject, prompt: enginePrompt, captions, brand_rules: BRAND },
      "video_prompt",
    );
  },
});
