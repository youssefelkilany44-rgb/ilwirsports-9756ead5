import {publicVisualDocument} from "./visual-sources";
import type {SupabaseClient} from "@supabase/supabase-js";
import {supabaseAdmin} from "@/integrations/supabase/client.server";
import {assertStaff,STORE_WRITE_ROLES} from "@/lib/staff-guard.server";
import {issueConfirmToken,verifyConfirmToken,fingerprintConfirmState} from "@/lib/mcp/tools/_confirm-token";
import {canonicalJson} from "./mutation-protocol.server";
import {z} from "zod";
import {orderReadTimestampMicros} from "./order-read-timestamp";
import {visualDocumentSchema,validatePublishablePage,pageSlug,pageKind} from "./visual-page";
import {pageMutationSchema,livePageAction,pageStateSchema,pageListSchema,pageIdSchema,pageReceiptSchema,pageListResultSchema,pageDetailSchema,pagePreviewSchema,type PageMutation,type PageReceipt} from "./visual-page-input";
const db=supabaseAdmin as unknown as SupabaseClient;
const TOOL="store_visual_page_mutate";
const columns="id,slug,kind,version,draft_revision,published_revision,scheduled_revision,publish_at,archived,updated_at";
const fp=(r:PageMutation)=>fingerprintConfirmState(canonicalJson(r));
function unavailable(): never { throw new Error("visual_storage_unavailable"); }
function checkError(error:unknown){
 if(error===null)return;
 const e=error as {message?:unknown;code?:unknown}|null;
 const known=["visual_stale_version","visual_idempotency_conflict","visual_private_page","visual_private_or_empty","visual_schedule_future_required","visual_archived","visual_not_found","visual_revision_not_found","visual_forbidden","visual_invalid_request","visual_invalid_document"];
 if(typeof e?.message==="string"&&known.includes(e.message))throw new Error(e.message);
 unavailable();
}
// Internal server service only: every private caller derives actor from requireAdmin
// or requireSupabaseAuth context, never request input. Recheck role here and in SQL.
async function staff(actor:string,admin=false){
 if(!z.string().uuid().safeParse(actor).success)throw new Error("visual_forbidden");
 await assertStaff(actor,admin?["admin"]:STORE_WRITE_ROLES);
}
async function state(id:string){
 const {data,error}=await db.from("store_visual_pages").select(columns).eq("id",id).maybeSingle();
 checkError(error);if(data===null)throw new Error("visual_not_found");
 const row=pageStateSchema.parse(data);if(row.id!==id)unavailable();return row;
}
async function document(id:string,revision:number){
 const {data,error}=await db.from("store_visual_page_revisions").select("page_id,revision,document").eq("page_id",id).eq("revision",revision).maybeSingle();
 checkError(error);if(data===null)throw new Error("visual_revision_not_found");
 if(data?.page_id!==id||data?.revision!==revision)unavailable();return visualDocumentSchema.parse(data.document);
}
function exactCount(value:unknown):number{if(typeof value!=="number"||!Number.isSafeInteger(value)||value<0)unavailable();return value as number;}
export async function listVisualPages(actor:string,raw:unknown){
 await staff(actor);const input=pageListSchema.parse(raw);
 let q=db.from("store_visual_pages").select(columns,{count:"exact"}).order("slug").order("id").range(input.offset,input.offset+50);
 if(input.search)q=q.ilike("slug",input.search+"%");
 const {data,error,count}=await q;checkError(error);
 const total=exactCount(count);const rows=pageStateSchema.array().max(51).parse(data);
 if(rows.length!==Math.min(51,Math.max(0,total-input.offset))||new Set(rows.map(r=>r.id)).size!==rows.length||new Set(rows.map(r=>r.slug)).size!==rows.length||rows.some(r=>!r.slug.startsWith(input.search)))unavailable();
 const nextOffset=rows.length>50?input.offset+50:null;
 if(nextOffset!==null&&nextOffset>10000)throw new Error("visual_page_limit");
 return pageListResultSchema.parse({items:rows.slice(0,50),nextOffset,basis:"current_page_metadata_not_atomic_snapshot"});
}
export async function getVisualPage(actor:string,rawId:string){
 await staff(actor);const {id}=pageIdSchema.parse({id:rawId});const page=await state(id);
 const {data,error,count}=await db.from("store_visual_page_revisions").select("page_id,revision,created_at",{count:"exact"}).eq("page_id",id).order("revision",{ascending:false}).limit(100);
 checkError(error);const total=exactCount(count);
 const history=z.array(z.object({page_id:z.string().uuid(),revision:z.number().int().positive().safe(),created_at:z.string()}).strict()).max(100).parse(data);
 if(total!==page.draft_revision||history.length!==Math.min(total,100)||history.some((r,i)=>r.page_id!==id||r.revision!==page.draft_revision-i))unavailable();
 const doc=await document(id,page.draft_revision),after=await state(id);
 if(canonicalJson(page)!==canonicalJson(after))throw new Error("visual_stale_version");
 return pageDetailSchema.parse({page,document:doc,history:history.map(({revision,created_at})=>({revision,created_at})),history_complete:total<=100,basis:"version_rechecked_not_atomic_snapshot"});
}
export async function previewPageMutation(actor:string,input:unknown){
 const request=pageMutationSchema.parse(input);await staff(actor,livePageAction(request.action));
 let before:Awaited<ReturnType<typeof state>>|null=null;
 if(request.action!=="create"){
  before=await state(request.id);
  if(before.version!==request.expected)throw new Error("visual_stale_version");
  if(before.archived&&request.action!=="unarchive")throw new Error("visual_archived");
  if(["publish","schedule","rollback"].includes(request.action)){
   if(before.kind==="template"||/^qa(-|$)/.test(before.slug))throw new Error("visual_private_page");
   validatePublishablePage(await document(before.id,request.targetRevision??before.draft_revision));
  }
  if(request.action==="restore")await document(before.id,request.targetRevision!);
 }
 if(request.action==="schedule"&&Date.parse(request.publishAt!)<=Date.now())throw new Error("visual_schedule_future_required");
 return pagePreviewSchema.parse({request,before,token:issueConfirmToken({actorId:actor,tool:TOOL,target:request.id,fingerprint:fp(request)})});
}
export async function confirmPageMutation(actor:string,input:unknown,token:string):Promise<PageReceipt>{
 const request=pageMutationSchema.parse(input);await staff(actor,livePageAction(request.action));
 const verified=verifyConfirmToken({token,actorId:actor,tool:TOOL,target:request.id,fingerprint:fp(request)});
 if(!verified.ok)throw new Error(verified.code);
 // The installed RPC binds the durable request id, actor, exact body and version
 // in one transaction. A repeated exact request returns its original receipt.
 const {data,error}=await db.rpc("mutate_store_visual_page",{p_actor:actor,p_id:request.id,p_expected:request.expected,p_request_id:request.requestId,p_action:request.action,p_slug:request.slug??null,p_kind:request.kind??null,p_document:request.document??null,p_target_revision:request.targetRevision??null,p_publish_at:request.publishAt??null});
 checkError(error);const receipt=pageReceiptSchema.parse(data);
 if(receipt.request_id!==request.requestId||receipt.action!==request.action||receipt.page.id!==request.id||receipt.page.version!==request.expected+1)unavailable();
 if(request.action==="create"&&(receipt.page.slug!==request.slug||receipt.page.kind!==request.kind||receipt.page.draft_revision!==1||receipt.page.published_revision!==null||receipt.page.scheduled_revision!==null))unavailable();
 if(request.action==="save"||request.action==="restore"){
  if(receipt.page.draft_revision<2)unavailable();
  const expectedDocument=request.action==="save"?request.document:await document(request.id,request.targetRevision!);
  if(request.action==="restore"&&request.targetRevision!>=receipt.page.draft_revision)unavailable();
  const committed=await document(request.id,receipt.page.draft_revision);
  if(canonicalJson(committed)!==canonicalJson(expectedDocument))unavailable();
 }
 if(request.action==="rollback"&&receipt.page.published_revision!==request.targetRevision)unavailable();
 if(request.action==="publish"&&receipt.page.published_revision!==receipt.page.draft_revision)unavailable();
 if(request.action==="schedule"&&(receipt.page.scheduled_revision!==receipt.page.draft_revision||!receipt.page.publish_at||orderReadTimestampMicros(receipt.page.publish_at)!==orderReadTimestampMicros(request.publishAt!)))unavailable();
 if(["archive","unpublish"].includes(request.action)&&(receipt.page.published_revision!==null||receipt.page.scheduled_revision!==null))unavailable();
 if(request.action==="archive"&&!receipt.page.archived||request.action==="unarchive"&&receipt.page.archived)unavailable();
 return receipt;
}
export async function getVisualPageReceipt(actor:string,rawId:string){
 await staff(actor);const {id}=pageIdSchema.parse({id:rawId});
 const {data,error}=await db.from("store_visual_page_receipts").select("request_id,actor,page_id,result").eq("request_id",id).eq("actor",actor).maybeSingle();
 checkError(error);if(data===null)return null;
 if(data.request_id!==id||data.actor!==actor)unavailable();
 const receipt=pageReceiptSchema.parse(data.result);
 if(receipt.request_id!==id||receipt.page.id!==data.page_id)unavailable();return receipt;
}
export async function readLiveVisualPage(slug:string){
 if(!pageSlug.safeParse(slug).success||/^qa(-|$)/.test(slug))return null;
 const {data,error}=await db.rpc("read_store_visual_page",{p_slug:slug});
 checkError(error);if(data===null)return null;
 const parsed=z.object({slug:pageSlug,kind:pageKind,revision:z.number().int().positive().safe(),document:visualDocumentSchema}).strict().safeParse(data);
 if(!parsed.success||parsed.data.slug!==slug||parsed.data.kind==="template")unavailable();
 const page=parsed.data;validatePublishablePage(page.document);
 return {...page,document:publicVisualDocument(page.document)};
}
