import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireAdmin, guardError, errorResult, jsonResult } from "./_admin";
import { loadFeedItems } from "@/lib/store-feed.server";
import { reconcileChannelSnapshot, previewMerchantProductInput } from "@/lib/store-channel-reconciliation.server";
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
  annotations:{readOnlyHint:true,idempotentHint:true,openWorldHint:false},
  handler:async(input,ctx)=>{
    const guard=await requireAdmin(ctx); if(!guard.ok)return guardError(guard);
    if(input.mode==="compare_snapshot"&&!input.snapshot?.length)return errorResult("Explicit offer mappings and snapshot required","invalid_input");
    if(input.mode==="preview_google_inputs"&&(input.channel!=="google_merchant"||!input.feed_label||!input.content_language))return errorResult("Google feed label and language required","invalid_input");
    const feed=await loadFeedItems();
    if(feed.error)return errorResult("Local public feed unavailable","feed_read_failed");
    try{
      if(input.mode==="compare_snapshot")return jsonResult({channel:input.channel,...reconcileChannelSnapshot(feed.items,input.snapshot!)}, "channel_reconciliation");
      const items=feed.items.slice(0,200).map(item=>({local_offer_id:item.id,product_input:previewMerchantProductInput(item,input.feed_label!,input.content_language!)}));
      return jsonResult({source:"local_preview_not_submitted",channel:input.channel,total:feed.items.length,previewed:items.length,truncated:feed.items.length>items.length,items},"merchant_product_inputs");
    }catch{return errorResult("Duplicate or invalid offer mappings","invalid_input");}
  }
});
