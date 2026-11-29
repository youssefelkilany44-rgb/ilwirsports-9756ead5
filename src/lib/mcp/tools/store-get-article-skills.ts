import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireAdmin, guardError, errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import { ARTICLE_SKILLS, ARTICLE_MODEL_REVIEW_SKILL } from "@/lib/article-skill-registry";

const state = z.enum([
  "queued",
  "blocked",
  "reviewing",
  "retry_wait",
  "passed",
  "rejected",
  "stale",
  "failed",
]);
const timestamp = z.string().datetime({ offset: true });
const skill = z.object({
  name: z.string(),
  version: z.literal("1.0.0"),
  owner: z.string(),
  reviewer: z.string(),
  permissions: z.array(z.string()),
  tools: z.array(z.string()),
  sourceRequirements: z.array(z.string()),
  dependencies: z.array(z.string()),
  timeoutMs: z.number().int().positive(),
  budget: z.string(),
  retry: z.string(),
  failure: z.literal("block_publication"),
  purpose: z.string(),
  inputs: z.array(z.string()),
  outputs: z.array(z.string()),
  qualityGate: z.string(),
});
const report = z.object({
  worker_observation: z.object({
    version: z.literal("1.0.0"),
    pass: z.boolean(),
    fingerprint: z.string().regex(/^[0-9a-f]{64}$/),
    results: z
      .array(
        z.object({
          name: z.enum(["product_fact_check", "editorial_originality", "source_and_link_check"]),
          version: z.literal("1.0.0"),
          pass: z.boolean(),
          metrics: z.object({
            unsupported_claim_count: z.number().int().nonnegative().optional(),
            word_count: z.number().int().nonnegative().optional(),
            repeated_paragraphs: z.number().int().nonnegative().optional(),
            duplicate_headings: z.number().int().nonnegative().optional(),
            substantive_target: z.boolean().optional(),
            unverified_link_count: z.number().int().nonnegative().optional(),
            approved_hero: z.boolean().optional(),
          }),
        }),
      )
      .length(3),
    independent_review: z.literal("not_performed"),
  }),
  database_validation: z.object({
    pass: z.boolean(),
    reason: z.literal("source_missing").optional(),
    word_count: z.number().int().nonnegative().optional(),
    duplicate_paragraphs: z.number().int().nonnegative().optional(),
    duplicate_headings: z.number().int().nonnegative().optional(),
    invalid_links: z.number().int().nonnegative().optional(),
    canonical_links: z.number().int().nonnegative().optional(),
    unsupported_claims: z.number().int().nonnegative().optional(),
    approved_hero: z.boolean().optional(),
  }),
});
const review = z.object({
  kind: z.literal("separate_model_review").optional(),
  model: z.literal("google/gemini-2.5-flash").optional(),
  score: z.number().int().min(0).max(100).optional(),
  critical: z
    .array(
      z.enum([
        "unsupported_fact",
        "fabricated_source",
        "privacy",
        "unsafe_content",
        "misleading_product",
        "religious_claim_unverified",
        "editorial_integrity",
      ]),
    )
    .max(7)
    .optional(),
  quality: z
    .array(
      z.enum([
        "thin",
        "repetitive",
        "unclear",
        "irrelevant",
        "missing_direct_answer",
        "unsubstantiated_comparison",
      ]),
    )
    .max(6)
    .optional(),
  reason: z.literal("review_failed").optional(),
});
const receipt = z.object({
  id: z.string().uuid(),
  article_id: z.string().uuid(),
  article_version: timestamp,
  registry_version: z.literal("1.0.0"),
  state,
  attempts: z.number().int().min(0).max(3),
  created_at: timestamp,
  finished_at: timestamp.nullable(),
  deterministic: report,
  review: review.nullable(),
});
const result = z.object({
  registry: z.array(skill).length(4),
  database_gate: z.enum(["enabled", "disabled", "unavailable"]),
  runtime_flag: z.boolean(),
  receipt_state: z.enum(["readable", "unavailable"]),
  receipts: z.array(receipt).max(50),
});
export default defineTool({
  name: "store_get_article_skills",
  title: "Article Brain: versioned executable skills and review receipts",
  description:
    "Admin only. Lists real executable local validation skills and bounded persisted review receipts. Model review is separate from writing and is not independent human endorsement, publication or indexing evidence. Does not call a provider.",
  inputSchema: { limit: z.number().int().min(1).max(50).default(20) },
  outputSchema: { article_skills: result },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ limit }, ctx) => {
    const g = await requireAdmin(ctx);
    if (!g.ok) return guardError(g);
    const runtimeFlag =
      process.env.ILWIR_ARTICLE_SKILL_REVIEW_ENABLED === "1" &&
      process.env.ILWIR_OMNI_CANONICAL_EVENTS_ENABLED === "1" &&
      process.env.ILWIR_AGENT_DRY_RUN !== "1";
    try {
      const db = supabaseServiceRole();
      const [r, p] = await Promise.all([
        db
          .from("article_skill_receipts" as never)
          .select(
            "id,article_id,article_version,registry_version,state,attempts,created_at,finished_at,deterministic,review",
          )
          .order("created_at", { ascending: false })
          .order("id", { ascending: false })
          .limit(limit),
        db
          .from("omni_article_skill_policy" as never)
          .select("enabled")
          .eq("id", true)
          .maybeSingle(),
      ]);
      const gate = z.object({ enabled: z.boolean() }).safeParse(p.data);
      const receiptsReadable = !r.error && Array.isArray(r.data);
      return jsonResult(
        result.parse({
          registry: [...ARTICLE_SKILLS, ARTICLE_MODEL_REVIEW_SKILL],
          database_gate:
            p.error || !gate.success ? "unavailable" : gate.data.enabled ? "enabled" : "disabled",
          runtime_flag: runtimeFlag,
          receipt_state: receiptsReadable ? "readable" : "unavailable",
          receipts: receiptsReadable ? r.data : [],
        }),
        "article_skills",
      );
    } catch {
      return jsonResult(
        result.parse({
          registry: [...ARTICLE_SKILLS, ARTICLE_MODEL_REVIEW_SKILL],
          database_gate: "unavailable",
          runtime_flag: runtimeFlag,
          receipt_state: "unavailable",
          receipts: [],
        }),
        "article_skills",
      );
    }
  },
});
