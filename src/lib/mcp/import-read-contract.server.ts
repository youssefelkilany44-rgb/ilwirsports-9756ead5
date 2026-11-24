import { z } from "zod";
import { validTimestamp } from "./tools/_audit-page-cursor";
import type { ImportStatus } from "./import-status.server";

const provider=z.enum(["aliexpress","shopee","amazon","lazada","tiktok","pinduoduo","temu","generic"]);
const extractor=z.enum(["direct_html","public_reader","apify_actor","apify_dataset","firecrawl_product"]);
const count=z.number().int().nonnegative();
const extraction=z.object({
 provider:provider.nullable(),extractor:extractor.nullable(),fetched_at:z.string().refine(validTimestamp).nullable(),
 supplier_price_cents:z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).nullable(),
 extraction_confidence:z.number().min(0).max(1).nullable(),needs_review:z.boolean().nullable(),
 currency_needs_review:z.boolean().nullable(),staged_image_count:count.nullable(),variant_claim_count:count.nullable(),
 stock_signal_claim:z.enum(["in_stock","out_of_stock"]).nullable(),warning_count:count.nullable(),
}).strict();
export const importReadSchema=z.object({
 found:z.boolean(),request_id:z.string().uuid(),draft_id:z.string().uuid().nullable(),draft_slug:z.string().max(120).regex(/^[a-z0-9][a-z0-9-]*$/).nullable(),
 status:z.enum(["draft","scheduled","published","archived","unknown","not_found"]),
 published:z.boolean(),active:z.boolean().nullable(),
 extraction:extraction.nullable(),import_metadata_present:z.boolean(),
 publish_blockers:z.array(z.enum(["supplier_cost_review","retail_price_review","image_rights_review","stored_image_required","verified_stock_required","description_review","brand_review","currency_review","imported_variation_stock_review","other_review_required"])),
 recorded_blocker_count:count.nullable(),variant_save_confirmed:z.boolean().nullable(),replay_matches:z.boolean().nullable(),
 publication_verified:z.literal(false),note:z.string(),
}).strict();

function orNull<T extends z.ZodTypeAny>(schema:T,value:unknown):z.infer<T>|null{
 const r=schema.safeParse(value);return r.success?r.data:null;
}
function safeCount(value:unknown):number|null{return Array.isArray(value)?value.length:null;}
function blockerCode(value:string):z.infer<typeof importReadSchema>["publish_blockers"][number]{
 if(value.startsWith("No supplier price could be read"))return "supplier_cost_review";
 if(value.startsWith("Set the ILWIR retail price"))return "retail_price_review";
 if(value.startsWith("Confirm image rights"))return "image_rights_review";
 if(value.startsWith("Attach at least one stored product image"))return "stored_image_required";
 if(value.startsWith("Add at least one variant with verified stock"))return "verified_stock_required";
 if(value.startsWith("Write a product description"))return "description_review";
 if(value.startsWith("Review the supplier brand claim"))return "brand_review";
 if(value.startsWith("Confirm the currency"))return "currency_review";
 if(/^Confirm real stock for \d+ imported variation/.test(value))return "imported_variation_stock_review";
 return "other_review_required";
}
/** Read-only projection. Never expose raw provider strings, URLs, variant metadata or audit text. */
export function projectImportRead(value:ImportStatus){
 const m=value.extraction;
 const metadata=!!m&&typeof m==="object"&&!Array.isArray(m);
 const fields=metadata?m:null;
 const rawBlockers=fields?.publish_blockers;
 return importReadSchema.parse({
  found:value.found,request_id:value.request_id,draft_id:value.draft_id,
  draft_slug:orNull(importReadSchema.shape.draft_slug,value.draft_slug),
  status:value.status,published:value.published,active:value.active,
  extraction:fields?{
   provider:orNull(provider,fields.provider),extractor:orNull(extractor,fields.extractor),
   fetched_at:orNull(z.string().refine(validTimestamp),fields.fetched_at),
   supplier_price_cents:orNull(z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),fields.supplier_price_cents),
   extraction_confidence:orNull(z.number().min(0).max(1),fields.extraction_confidence),
   needs_review:orNull(z.boolean(),fields.needs_review),currency_needs_review:orNull(z.boolean(),fields.currency_needs_review),
   staged_image_count:safeCount(fields.staged_image_urls),variant_claim_count:safeCount(fields.variant_claims),
   stock_signal_claim:orNull(z.enum(["in_stock","out_of_stock"]),fields.stock_signal_claim),
   warning_count:safeCount(fields.extraction_warnings),
  }:null,
  import_metadata_present:metadata,
  publish_blockers:[...new Set(value.publish_blockers.map(blockerCode))],
  recorded_blocker_count:safeCount(rawBlockers),
  variant_save_confirmed:value.variant_save_confirmed,replay_matches:value.replay_matches,
  publication_verified:false,
  note:"Persisted product-row observation only. Found means a product row exists; import metadata is not a verified request receipt. Recorded blockers are historical review hints, not current publish readiness. Variant confirmation compares the original claims to current persisted draft defaults; later legitimate edits may differ. Published reflects stored active + published status, not public delivery. Replay match, when present, compares stored actor and source hash only; it is not payload equality or immutable audit proof. No source URLs or raw extractor metadata returned.",
 });
}
