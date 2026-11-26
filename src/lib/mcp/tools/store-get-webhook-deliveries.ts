import {defineTool} from "@lovable.dev/mcp-js";
import {z} from "zod";
import {requireAdmin,guardError,errorResult,jsonResult,supabaseServiceRole} from "./_admin";
import {encodeAuditPageCursor,decodeAuditPageCursor,auditPageFilter} from "./_audit-page-cursor";
import {compareOrderReadPosition,isOrderReadTimestamp} from "@/lib/store/order-read-timestamp";
const raw=z.object({id:z.string().uuid().transform(v=>v.toLowerCase()),provider:z.literal("hitpay"),created_at:z.string().refine(isOrderReadTimestamp),event_type:z.string().nullable(),signature_valid:z.boolean().nullable(),http_status:z.number().int().nullable()}).strict();
const delivery=raw.omit({provider:true}).extend({origin:z.literal("unverified"),event_type:z.string().max(100).nullable(),http_status:z.number().int().min(100).max(599).nullable()});
const recognizedEvents=new Set(["completed","succeeded","charged","active","failed","past_due","cancelled","canceled","expired","refunded","partially_refunded","pending","payment_request.completed","payment_request.failed"]);
const outputSchema={deliveries:z.array(delivery).max(100),has_more:z.boolean(),next_before:z.string().nullable(),source:z.literal("webhook_events"),direction:z.literal("inbound_and_internal_observations"),provider:z.literal("hitpay"),note:z.string()};
export default defineTool({
 name:"store_get_webhook_deliveries",title:"Read redacted HitPay webhook observations",
 description:"Admin-only read of the same HitPay observation ledger used by payment settings, including inbound requests and internal audit records. No raw payload, provider/payment/order IDs, secret values or error text. Stable pagination. This does not list outbound subscriptions or authorize replay.",
 inputSchema:{provider:z.literal("hitpay").default("hitpay"),limit:z.number().int().min(1).max(100).default(25),before:z.string().min(12).max(256).optional()},outputSchema,
 annotations:{readOnlyHint:true,idempotentHint:true,openWorldHint:false},
 handler:async({limit,before},ctx)=>{
  if(!ctx.isAuthenticated()||!ctx.getUserId())return errorResult("Sign in first.","unauthenticated");
  const g=await requireAdmin(ctx);if(!g.ok)return guardError(g);
  const cursor=before?decodeAuditPageCursor(before):null;
  if(before&&!cursor)return errorResult("Invalid webhook receipt cursor.","invalid_cursor");
  try{
   const size=z.number().int().min(1).max(100).parse(limit??25);
   let q=supabaseServiceRole().from("webhook_events").select("id,provider,created_at,event_type,signature_valid,http_status",{count:"exact"}).eq("provider","hitpay").order("created_at",{ascending:false}).order("id",{ascending:false}).limit(size+1);
   if(cursor)q=q.or(auditPageFilter(cursor));
   const {data,error,count}=await q;
   if(error!==null)return errorResult("Could not read webhook receipts.","webhook_read_failed");
   const rows=raw.array().max(size+1).safeParse(data);
   if(!rows.success||typeof count!=="number"||!Number.isSafeInteger(count)||count<0||rows.data.length!==Math.min(count,size+1)||new Set(rows.data.map(r=>r.id)).size!==rows.data.length)return errorResult("Could not verify webhook receipts.","backend_contract_error");
   let previous=cursor?{created_at:cursor.at,id:cursor.id}:null;
   for(const row of rows.data){if(previous&&compareOrderReadPosition(previous,row)<=0)return errorResult("Could not verify webhook receipt order.","backend_contract_error");previous=row;}
   const page=rows.data.slice(0,size);
   const deliveries=page.map(({provider: _provider,...row})=>({...row,origin:"unverified" as const,
    event_type:row.event_type===null?null:recognizedEvents.has(row.event_type)?row.event_type:"unclassified",
    http_status:row.http_status!==null&&row.http_status>=100&&row.http_status<=599?row.http_status:null,
   }));
   const has_more=rows.data.length>size;
   return jsonResult(z.object(outputSchema).strict().parse({deliveries,has_more,next_before:has_more?encodeAuditPageCursor(page[page.length-1]):null,source:"webhook_events",direction:"inbound_and_internal_observations",provider:"hitpay",note:"The ledger mixes inbound requests with internal audit observations without trusted per-row provenance. Origin is unverified: do not count rows as external deliveries or infer capture/fulfilment."}));
  }catch{return errorResult("Could not read webhook receipts.","webhook_read_failed");}
 },
});
