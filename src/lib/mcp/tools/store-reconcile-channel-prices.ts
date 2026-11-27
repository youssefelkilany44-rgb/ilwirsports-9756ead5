import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireAdmin, guardError, errorResult, jsonResult } from "./_admin";
import { loadFeedItems } from "@/lib/store-feed.server";
import { reconcileChannelSnapshot, previewMerchantProductInput } from "@/lib/store-channel-reconciliation.server";
const channel=z.enum(["shopee","tiktok","lazada","google_merchant"]);
const availability=z.enum(["in_stock","out_of_stock","preorder"]);
const comparison=z.object({source:z.literal("caller_supplied_snapshot_not_provider_verified"),channel,counts_complete:z.literal(false),compared:z.number().int().nonnegative(),local_offers:z.number().int().nonnegative(),unmapped_local_count:z.number().int().nonnegative(),rows:z.array(z.object({offer_id:z.string(),local_offer_id:z.string(),price_state:z.enum(["unavailable","currency_mismatch","price_mismatch","match"]),availability_state:z.enum(["unavailable","match","mismatch"]),local_price:z.string().nullable(),observed_price:z.string(),local_availability:availability.nullable(),observed_availability:availability}).strict()).max(200)}).strict();
const productInput=z.object({offerId:z.string(),contentLanguage:z.string(),feedLabel:z.string(),productAttributes:z.object({title:z.string(),description:z.string(),link:z.string().url(),imageLink:z.string().url(),additionalImageLinks:z.array(z.string().url()),availability:z.enum(["IN_STOCK","OUT_OF_STOCK","PREORDER"]),price:z.object({amountMicros:z.string().regex(/^\d+$/),currencyCode:z.string()}).strict(),condition:z.literal("NEW"),brand:z.string(),itemGroupId:z.string()}).strict()}).strict();
const preview=z.object({source:z.literal("local_preview_not_submitted"),channel:z.literal("google_merchant"),counts_complete:z.literal(false),total:z.number().int().nonnegative(),previewed:z.number().int().nonnegative(),invalid_previews:z.number().int().nonnegative(),truncated:z.boolean(),items:z.array(z.object({local_offer_id:z.string(),product_input:productInput.nullable()}).strict()).max(200)}).strict();
export default defineTool({
  name:"store_reconcile_channel_prices",
  title:"Store channel price and availability reconciliation",
  description:"Admin-only read-only local feed reconciliation with explicitly mapped caller-supplied provider snapshots, or Google Merchant API ProductInput preview. No network provider access or publication. Missing mappings and currencies stay separate.",
  inputSchema:{
    channel:z.enum(["shopee","tiktok","lazada","google_merchant"]),
    mode:z.enum(["compare_snapshot","preview_google_inputs"]),
    snapshot:z.array(z.object({offer_id:z.string().min(1).max(200),local_offer_id:z.string().min(1).max(200),price:z.string().max(30),availability:z.enum(["in_stock","out_of_stock","preorder"])})).max(200).optional(),
    feed_label:z.string().regex(/^[A-Z0-9_-]{1,20}$/).optional(),
    content_language:z.string().regex(/^[a-z]{2}$/).optional()
  },
  outputSchema:{channel_reconciliation:comparison.optional(),merchant_product_inputs:preview.optional()},
  annotations:{readOnlyHint:true,idempotentHint:true,openWorldHint:false},
  handler:async(input,ctx)=>{
    const guard=await requireAdmin(ctx); if(!guard.ok)return guardError(guard);
    if(input.mode==="compare_snapshot"&&!input.snapshot?.length)return errorResult("Explicit offer mappings and snapshot required","invalid_input");
    if(input.mode==="preview_google_inputs"&&(input.channel!=="google_merchant"||!input.feed_label||!input.content_language))return errorResult("Google feed label and language required","invalid_input");
    try{
      const feed=await loadFeedItems();
      if(feed.error||!Array.isArray(feed.items))return errorResult("Local public feed unavailable","feed_read_failed");
      if(new Set(feed.items.map(item=>item.id)).size!==feed.items.length) return errorResult("Duplicate local offer identifiers","backend_contract_error");
      if(input.mode==="compare_snapshot")return jsonResult(comparison.parse({channel:input.channel,counts_complete:false,...reconcileChannelSnapshot(feed.items,input.snapshot!)}), "channel_reconciliation");
      const items=feed.items.slice(0,200).map(item=>({local_offer_id:item.id,product_input:previewMerchantProductInput(item,input.feed_label!,input.content_language!)}));
      return jsonResult(preview.parse({source:"local_preview_not_submitted",channel:input.channel,counts_complete:false,total:feed.items.length,previewed:items.length,invalid_previews:items.filter(item=>item.product_input===null).length,truncated:feed.items.length>items.length,items}),"merchant_product_inputs");
    }catch{return errorResult("Duplicate or invalid offer mappings","invalid_input");}
  }
});
