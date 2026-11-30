import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { jsonResult } from "./_admin";

/**
 * R161 — ILWIR Sports 5-Pillar Product Creation & Page Design Skill Registry.
 * Mirrors `store_get_article_skills` so every connected MCP agent (Gemini,
 * Antigravity, Codex) follows the exact ILWIR 5-Pillar commerce playbook
 * before creating, designing, or publishing any store product.
 */
export const PRODUCT_5_PILLAR_SKILLS = [
  {
    pillar: 1,
    name: "identity_and_athlete_fit",
    title: "Pillar 1 — Product Identity & Malaysian Athlete Fit",
    purpose:
      "Ground the product in real ILWIR athlete needs (football, futsal, badminton, pickleball, running, deen/recovery) with honest specs, sizing, and zero invented claims.",
    required_fields: ["title", "slug", "category", "product_type (physical|digital|free)", "short_description", "target_sport"],
    mcp_tools: ["store_create_product_draft", "admin_create_advanced_product", "store_create_product_from_json"],
    quality_gate: "Never invent specs, materials, certifications, or athlete endorsements.",
  },
  {
    pillar: 2,
    name: "problem_mechanism_proof_copy",
    title: "Pillar 2 — Problem → Mechanism → Proof Copy",
    purpose:
      "Craft conversion-ready, adab-aligned copy showing the real athlete pain point, how the product works, and verifiable proof/care instructions.",
    required_fields: ["problem_statement", "mechanism_highlights", "care_or_usage", "faq_items"],
    mcp_tools: ["admin_generate_pillar_copy", "ilwir_generate_product_page_draft", "store_update_product_draft"],
    quality_gate: "Requires owner review before publishing; zero hype or unverified medical/religious claims.",
  },
  {
    pillar: 3,
    name: "visual_media_and_video_slots",
    title: "Pillar 3 — Visual Media, Product Slots & Video",
    purpose:
      "Populate hero, gallery, lifestyle, and short-form vertical/horizontal product video slots cleanly via the canonical media library.",
    required_fields: ["primary_image_url", "gallery_alt_texts", "optional_video_aspect (16:9|9:16|1:1)"],
    mcp_tools: ["ilwir_generate_product_media_plan", "store_product_media_slot", "store_manage_product_media", "admin_attach_product_video"],
    quality_gate: "Every image needs descriptive alt text; never pass unverified or broken URLs.",
  },
  {
    pillar: 4,
    name: "pricing_variants_rails_and_rewards",
    title: "Pillar 4 — Pricing, Variants, Payment Rails & Free Rewards",
    purpose:
      "Configure MYR pricing, size/color variants, inventory, HitPay/DuitNow/WhatsApp payment rails, and optional free-product reward or promo code offers.",
    required_fields: ["price_cents", "variants", "inventory_qty", "payment_rails"],
    mcp_tools: [
      "store_set_variants",
      "store_adjust_inventory",
      "admin_set_product_payment_rails",
      "store_manage_promo_code",
      "admin_set_free_product_reward",
    ],
    quality_gate: "Active paid products require >= 1 enabled payment rail; XP boosts stay HitPay-only; HitPay stays sandbox until owner commands GO LIVE.",
  },
  {
    pillar: 5,
    name: "page_design_seo_and_launch",
    title: "Pillar 5 — Visual Page Design, SEO/JSON-LD, Banners & Launch",
    purpose:
      "Design the storefront/product page sections, validate schema.org JSON-LD, configure promo banners/bundles, publish with confirmation, and broadcast via email or closed-app FCM push.",
    required_fields: ["jsonld_valid", "visual_sections", "publish_confirm_token"],
    mcp_tools: [
      "store_visual_page_mutate",
      "validate_product_jsonld",
      "store_manage_marketing",
      "store_publish_product_with_confirmation",
      "publish_product_page",
      "store_manage_email_campaign",
      "admin_send_fcm_push",
    ],
    quality_gate: "Always preview -> owner confirm_token before publishing live, flipping payment mode, or broadcasting push/email.",
  },
] as const;

export default defineTool({
  name: "store_get_product_skills",
  title: "Store: 5-Pillar product creation & page design skills",
  description:
    "Staff only (read-only). Returns the canonical ILWIR Sports 5-Pillar product creation, copy, media, pricing/rails, visual page design, and launch playbook plus the exact MCP tool sequence for agents.",
  inputSchema: {
    pillar: z.number().int().min(1).max(5).optional().describe("Optional pillar number (1–5) to filter"),
  },
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: async (input, ctx) => {
    const guard = await requireStaff(ctx, STORE_ROLES);
    if (!guard.ok) return guardStaffError(guard);

    const pillars = input.pillar
      ? PRODUCT_5_PILLAR_SKILLS.filter((p) => p.pillar === input.pillar)
      : PRODUCT_5_PILLAR_SKILLS;

    return jsonResult({
      version: "1.0.0",
      framework: "ILWIR Sports 5-Pillar Product & Storefront Playbook",
      pillars,
      recommended_sequence: [
        "1. Call store_get_product_skills to load the 5-Pillar rules.",
        "2. Create draft via store_create_product_draft or admin_create_advanced_product.",
        "3. Generate 5-pillar copy via admin_generate_pillar_copy and attach media via store_product_media_slot / admin_attach_product_video.",
        "4. Configure variants (store_set_variants), inventory (store_adjust_inventory), and rails (admin_set_product_payment_rails).",
        "5. Customize storefront/page sections via store_visual_page_mutate and validate SEO via validate_product_jsonld.",
        "6. Preview & publish via store_publish_product_with_confirmation, then announce via store_manage_email_campaign or admin_send_fcm_push.",
      ],
    });
  },
});
