import {z} from "zod";
export const mediaReferenceSources=["products","product_images","store_collections","store_homepage_sections","store_versions","articles","store_visual_page_revisions","store_visual_page_receipts","article_agent_revisions","store_product_input_drafts","product_seo_drafts","product_ai_drafts","store_audit_log","store_media_uploads","store_product_media_slots","store_product_media_slot_receipts"] as const;
export const mediaReferenceSourceSchema=z.enum(mediaReferenceSources);
export const mediaReferenceBackfillSchema=z.object({source:mediaReferenceSourceSchema,requestId:z.string().uuid(),limit:z.number().int().min(1).max(100).default(25)}).strict();
export const mediaReferenceCoverageSchema=z.object({source:mediaReferenceSourceSchema,backfilled:z.boolean(),scanned:z.number().int().nonnegative(),gapCount:z.number().int().nonnegative(),updatedAt:z.string()}).strict();
export const mediaReferenceIndexResultSchema=z.object({
 assetId:z.string().uuid(),matchedCount:z.number().int().nonnegative(),
 usage:z.array(z.object({source:mediaReferenceSourceSchema,record_id:z.string().uuid(),record_revision:z.number().int().nonnegative(),field:z.string().min(1).max(100)}).strict()).max(500),
 coverage:z.array(mediaReferenceCoverageSchema).min(14).max(16),
 complete:z.literal(false),physicalDeletionAllowed:z.literal(false),note:z.string()
}).strict().refine(v=>new Set(v.coverage.map(c=>c.source)).size===v.coverage.length&&mediaReferenceSources.slice(0,14).every(s=>v.coverage.some(c=>c.source===s))&&[14,16].includes(v.coverage.length)&&v.matchedCount>=v.usage.length,"Invalid index coverage or match count");
export const mediaReferenceBackfillResultSchema=z.object({requestId:z.string().uuid(),source:mediaReferenceSourceSchema,processed:z.number().int().min(0).max(100),scanned:z.number().int().nonnegative(),backfilled:z.boolean()}).strict();
export type MediaReferenceCoverage=z.infer<typeof mediaReferenceCoverageSchema>;
