import { z } from "zod";
import { auditPageFilter, decodeAuditPageCursor, encodeAuditPageCursor, validTimestamp } from "./tools/_audit-page-cursor";

const actions = [
  "draft_restored", "product_published", "store.product_publish", "store.product_content_publish",
  "draft_edit_fields", "save_product_draft", "draft.product_imported_from_url",
  "draft.product_media_attached", "mcp.store_update_live_product",
] as const;
const uuid = z.string().uuid();
const timestamp = z.string().refine(validTimestamp);
const entity = z.enum(["product", "products"]);
const raw = z.object({
  id:uuid, created_at:timestamp, actor:uuid.nullable(), action:z.enum(actions),
  entity, entity_id:uuid,
}).strict();
const summary = z.object({
  draft_id:uuid.optional(), new_draft_id:uuid.optional(), restored_from:uuid.optional(),
  status:z.enum(["draft","scheduled","published","archived"]).optional(),
  is_active:z.boolean().optional(), catalog_visible:z.boolean().optional(),
  price_cents:z.number().int().nonnegative().safe().optional(),
  currency:z.string().regex(/^[A-Z]{3}$/).optional(),
  row_count:z.number().int().nonnegative().safe().optional(),

}).strict();
const detailKeys=["draft_id","new_draft_id","restored_from","status","is_active","catalog_visible","price_cents","currency","row_count"] as const;
const selected = raw.extend({
  draft_id:z.unknown(),new_draft_id:z.unknown(),restored_from:z.unknown(),
  status:z.unknown(),is_active:z.unknown(),catalog_visible:z.unknown(),
  price_cents:z.unknown(),currency:z.unknown(),row_count:z.unknown(),
}).strict();
const columns=["id","created_at","actor","action","entity","entity_id",
  ...detailKeys.map(key=>key+":after->"+key)].join(",");
export const productAuditEventSchema = raw.extend({after:summary.nullable()}).strict();
export const productAuditPageSchema = z.object({
  product_id:uuid, events:z.array(productAuditEventSchema).max(500), count:z.number().int().nonnegative(),
  has_more:z.boolean(), next_before:z.string().nullable(), effective_limit:z.number().int().min(1).max(500),
  source:z.literal("store_audit_log"), note:z.string(),
}).strict();
export const productAuditExportSchema = productAuditPageSchema.omit({events:true,count:true}).extend({
  from:timestamp.nullable(), to:timestamp.nullable(), rows:z.number().int().nonnegative(), csv:z.string(),
}).strict();
export const auditCursorInput=z.string().min(12).max(256).optional();
export const auditTimeInput=timestamp.optional();
type Event=z.infer<typeof productAuditEventSchema>;
type Page=z.infer<typeof productAuditPageSchema>;
type ReadOptions={product_id:string; limit:number; before?:string; from?:string; to?:string};
const note="Selected persisted product audit actions and scalar details only; raw snapshots omitted. Not a complete mutation ledger or proof of publication. Continue with the same product, date filters and next_before.";
function project(row:z.infer<typeof selected>):Event {
  const picked:Record<string,unknown>={};
  for(const key of detailKeys){
    const value=summary.shape[key].safeParse(row[key]);
    if(value.success&&value.data!==undefined)picked[key]=value.data;
  }
  return productAuditEventSchema.parse({
    id:row.id,created_at:row.created_at,actor:row.actor,action:row.action,
    entity:row.entity,entity_id:row.entity_id,after:Object.keys(picked).length?picked:null,
  });
}
// The validated RFC3339 date is kept at microsecond precision for comparisons.
function micros(s:string):bigint {
  const tail=(s.match(/\.(\d{1,6})(?:Z|[+-]\d{2}:\d{2})$/)?.[1]??"").padEnd(6,"0");
  return BigInt(Date.parse(s))*1000n+BigInt(tail.slice(3));
}
export function validateAuditRead(options:ReadOptions):string|null {
  if(options.before!==undefined&&!decodeAuditPageCursor(options.before))return "invalid_cursor";
  if((options.from!==undefined&&!validTimestamp(options.from))||(options.to!==undefined&&!validTimestamp(options.to)))return "invalid_date_range";
  if(options.from!==undefined&&options.to!==undefined&&micros(options.from)>micros(options.to))return "invalid_date_range";
  return null;
}
export async function readProductAuditPage(admin:{from:(table:string)=>any},options:ReadOptions):Promise<Page>{
  if(validateAuditRead(options))throw new Error("Invalid audit parameters");
  const productId=uuid.parse(options.product_id).toLowerCase();
  const limit=Math.min(500,z.number().int().min(1).max(5000).parse(options.limit));
  const cursor=options.before?decodeAuditPageCursor(options.before):null;
  let q=admin.from("store_audit_log").select(columns,{count:"exact"})
    .in("entity",["product","products"]).eq("entity_id",productId).in("action",[...actions])
    .order("created_at",{ascending:false}).order("id",{ascending:false}).limit(limit);
  if(options.from)q=q.gte("created_at",options.from);
  if(options.to)q=q.lte("created_at",options.to);
  if(cursor)q=q.or(auditPageFilter(cursor));
  const {data,error,count}=await q;
  if(error)throw new Error("Audit read failed");
  const rows=selected.array().max(limit).parse(data);
  // The exact count is for this filtered query, not a lifetime ledger total.
  // A server row cap can shorten the requested page; count still reveals continuation.
  if(typeof count!=="number"||!Number.isSafeInteger(count)||count<rows.length||(!rows.length&&count>0))
    throw new Error("Audit count could not be verified");
  // Verify returned scope, uniqueness and monotonic keyset order, including every returned row.
  const seen=new Set<string>();
  let previous=cursor?{at:micros(cursor.at),id:cursor.id}:null;
  for(const row of rows){
    const at=micros(row.created_at),id=row.id.toLowerCase();
    if(row.entity_id.toLowerCase()!==productId||seen.has(id)||
      (options.from&&at<micros(options.from))||(options.to&&at>micros(options.to))||
      (previous&&(at>previous.at||(at===previous.at&&id>=previous.id))))throw new Error("Audit scope or ordering mismatch");
    seen.add(id);previous={at,id};
  }
  const page=rows,has_more=count>rows.length;
  return productAuditPageSchema.parse({
    product_id:productId,events:page.map(project),count:page.length,has_more,
    next_before:has_more?encodeAuditPageCursor(page[page.length-1]):null,effective_limit:limit,
    source:"store_audit_log",note,
  });
}
function csvEscape(v:string):string {
  // Protect spreadsheet consumers even if future fields are expanded.
  const safe=/^[\s]*[=+\-@]|^[\t\r\n]/.test(v)?"'"+v:v;
  return /[",\r\n]/.test(safe)?'"'+safe.replace(/"/g,'""')+'"':safe;
}
export function exportProductAuditPage(page:Page,from?:string,to?:string){
  const {events,count,...meta}=page;
  const header=["timestamp","action","product_id","actor","details","receipt_id"];
  const rows=events.map(r=>[r.created_at,r.action,r.entity_id,r.actor??"",r.after?JSON.stringify(r.after):"",r.id]);
  return productAuditExportSchema.parse({...meta,from:from??null,to:to??null,rows:count,
    csv:[header,...rows].map(r=>r.map(csvEscape).join(",")).join("\r\n")});
}
