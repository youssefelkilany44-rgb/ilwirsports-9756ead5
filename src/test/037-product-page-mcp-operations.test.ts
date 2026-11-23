import { beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { canonicalJson, mutationKey } from "@/lib/store/mutation-protocol.server";

const ID="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const DRAFT="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const SECTION="cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const IMAGE="dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const ACTOR="eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
const OTHER="ffffffff-ffff-4fff-8fff-ffffffffffff";
const REASON="Approved layout after preview";
const s=vi.hoisted(()=>({
  actor:"eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
  role:true,
  product:null as any,
  drafts:[] as any[],
  audits:[] as any[],
  media:[] as any[],
  spent:new Set<string>(),
  writes:[] as any[],
  seq:0,
}));
function findRows(table:string,filters:Record<string,unknown>){
  let rows=table==="products"?[s.product].filter(Boolean):table==="product_ai_drafts"?s.drafts
    :table==="store_audit_log"?s.audits:table==="product_images"?s.media:[];
  return rows.filter(row=>Object.entries(filters).every(([key,value])=>row[key]===value));
}
function builder(table:string){
  const filters:Record<string,unknown>={};
  let action:"read"|"insert"|"delete"="read",payload:any=null, ranged=false;
  const q:any={};
  for(const k of ["select","order","limit","range","in","eq","gte","lte"]){
    q[k]=(...args:any[])=>{
      if(k==="eq")filters[args[0]]=args[1];
      if(k==="range")ranged=true;
      return q;
    };
  }
  q.insert=(data:any)=>{action="insert";payload=data;return q};
  q.delete=()=>{action="delete";return q};
  async function resolve(single:boolean){
    if(table==="mcp_confirm_token_uses"){
      const nonce=payload?.nonce;
      if(s.spent.has(nonce))return {data:null,error:{code:"23505"}};
      s.spent.add(nonce);return {data:null,error:null};
    }
    if(action==="read"){
      const rows=findRows(table,filters);
      return {data:single?rows[0]??null:ranged?[]:rows,error:null};
    }
    if(action==="insert"){
      if(table==="product_ai_drafts"){
        const id=payload.id ?? "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
        if(s.drafts.some(row=>row.id===id))return {data:null,error:{code:"23505"}};
        const row={...payload,id,created_at:"2026-11-24T01:00:00Z"};
        s.drafts.push(row);s.writes.push({table,action,id});
        return {data:single?row:[row],error:null};
      }
      s.writes.push({table,action,payload});
      return {data:payload,error:null};
    }
    if(action==="delete"){
      s.writes.push({table,action,filters});
      const old=findRows(table,filters);
      if(table==="product_ai_drafts")s.drafts=s.drafts.filter(x=>!old.includes(x));
      return {data:single?old[0]??null:old,error:null};
    }
    return {data:null,error:null};
  }
  q.maybeSingle=()=>resolve(true);
  q.single=()=>resolve(true);
  q.then=(done:any,fail:any)=>resolve(false).then(done,fail);
  return q;
}
vi.mock("@/lib/mcp/tools/_admin",()=>({
  requireAdmin:vi.fn(async()=>s.role?{ok:true,userId:s.actor}:{ok:false,code:"forbidden",error:"Not admin"}),
  supabaseServiceRole:()=>({from:builder}),
  supabaseForUser:()=>({}),
  guardError:(e:any)=>({isError:true,structuredContent:{error:{code:e.code,message:e.error}}}),
  errorResult:(msg:string,code="tool_error")=>({isError:true,structuredContent:{error:{code,message:msg}}}),
  jsonResult:(value:any)=>({structuredContent:value}),
}));
vi.mock("@/lib/mcp/tools/_staff",()=>({
  requireStaff:vi.fn(async()=>s.role?{ok:true,userId:s.actor,role:"admin"}:{ok:false,code:"forbidden",error:"Not staff"}),
  guardStaffError:(e:any)=>({isError:true,structuredContent:{error:{code:e.code,message:e.error}}}),
  STORE_ROLES:["admin","super_admin","store_manager"],
}));
vi.mock("@/lib/mcp/tools/_admin-audit",()=>({
  logAdminMutation:vi.fn(async(_sb:any,actor:string,action:string,payload:any)=>{
    s.writes.push({table:"store_audit_log",action,actor,payload});
  }),
}));
vi.mock("@/lib/store/product-authority.server",()=>{
  class StaffAccessError extends Error{}
  const previewMutation=vi.fn(async(input:any,authority:any)=>{
    const hash=createHash("sha256").update(canonicalJson({
      actor:authority.userId,updated_at:s.product.updated_at,patch:input.patch,
    })).digest("hex");
    return {mode:"preview",diff:Object.fromEntries(Object.entries(input.patch).map(([k,v])=>[k,{
      before:s.product[k]??null,after:v,
    }])),diffHash:hash};
  });
  const confirmMutation=vi.fn(async(input:any,authority:any)=>{
    const preview=await previewMutation(input,authority);
    if(preview.diffHash!==input.diffHash)throw Error("stale_preview");
    const before=JSON.parse(JSON.stringify(s.product));
    Object.assign(s.product,input.patch,{updated_at:"2026-11-24T02:00:00Z"});
    const key=String(s.seq++);
    const audit={id:"10101010-1010-4010-8010-"+key.padStart(12,"0"),
      entity:"products",entity_id:s.product.id,actor:authority.userId,
      action:"mcp.store_update_live_product",before,after:JSON.parse(JSON.stringify(s.product)),
      created_at:"2026-11-24T02:00:00Z",
      idempotency_key:mutationKey(input.tool,s.product.id,input.diffHash)};
    s.audits.push(audit);s.writes.push({table:"products",action:"mutate",patch:input.patch});
    return {mode:"applied",changed:true,audit_id:audit.id};
  });
  return {StaffAccessError,previewMutation,confirmMutation};
});
const product=()=>({id:ID,updated_at:"2026-11-24T01:00:00Z",metadata:{seo_title:"Keep SEO"},
  faq:[],pillars:null,status:"draft",is_active:false,video_url:null});
const layout=()=>[{id:SECTION,kind:"text" as const,title:"Material",body:"Verified fiber content"}];
const context:any={isAuthenticated:()=>true,getUserId:()=>s.actor,getToken:()=>"admin-token"};
import saveDraft from "@/lib/mcp/tools/save-product-draft";
import publishPage from "@/lib/mcp/tools/publish-product-page";
const save=(args:any)=> (saveDraft as any).handler(args,context);
const publish=(args:any)=> (publishPage as any).handler(args,context);
const errorCode=(out:any)=>out.structuredContent?.error?.code;
beforeEach(()=>{
  process.env.SUPABASE_SERVICE_ROLE_KEY="test-key-approve-layout-"+"k".repeat(44);
  s.actor=ACTOR;s.role=true;s.product=product();s.drafts=[];s.audits=[];
  s.media=[];s.spent=new Set();s.writes=[];s.seq=0;vi.clearAllMocks();
});
describe("Spec037 existing merchant product page tools — schema, role, approval, rollback",()=>{
  it("refuses non-admin write before any DB read or write",async()=>{
    s.role=false;
    const input={product_id:ID,page_sections:layout(),snapshot:{},idempotency_key:DRAFT};
    expect(errorCode(await save(input))).toBe("forbidden");
    expect(errorCode(await publish({product_id:ID,reason:REASON}))).toBe("forbidden");
    expect(s.writes).toHaveLength(0);
  });
  it("dry-run returns exact proposed/reordered sections and never creates a draft",async()=>{
    const out:any=await save({product_id:ID,snapshot:{},page_sections:layout(),
      base_updated_at:s.product.updated_at,dry_run:true,idempotency_key:DRAFT});
    expect(out.structuredContent.mode).toBe("preview");
    expect(out.structuredContent.proposed_layout.map((x:any)=>x.title)).toEqual(["Material"]);
    expect(s.drafts).toHaveLength(0);
    expect(s.writes).toHaveLength(0);
  });
  it("a layout draft requires stable UUID idempotency and refuses stale product versions",async()=>{
    expect(errorCode(await save({product_id:ID,snapshot:{},page_sections:layout()}))).toBe("idempotency_required");
    expect(errorCode(await save({product_id:ID,snapshot:{},page_sections:layout(),
      idempotency_key:DRAFT,base_updated_at:"2020-01-01T00:00:00Z"}))).toBe("stale_preview");
    expect(s.drafts).toHaveLength(0);
  });
  it("saves one bounded page layout and replays identical idempotent request once",async()=>{
    const args={product_id:ID,snapshot:{},page_sections:layout(),idempotency_key:DRAFT,
      base_updated_at:s.product.updated_at,note:"Material section"};
    const first:any=await save(args);
    expect(first.structuredContent.id).toBe(DRAFT);
    const second:any=await save(args);
    expect(second.structuredContent.mode).toBe("replayed");
    expect(second.structuredContent.changed).toBe(false);
    expect(s.drafts).toHaveLength(1);
    expect(s.writes.filter(x=>x.table==="product_ai_drafts")).toHaveLength(1);
  });
  it("same idempotency key with different content cannot create a second draft",async()=>{
    const args={product_id:ID,snapshot:{},page_sections:layout(),idempotency_key:DRAFT};
    await save(args);
    expect(errorCode(await save({...args,page_sections:[{...layout()[0],body:"Different"}]})))
      .toBe("idempotency_conflict");
    expect(s.drafts).toHaveLength(1);
  });
  it("refuses untyped snapshot layout to avoid schema bypass",async()=>{
    expect(errorCode(await save({product_id:ID,snapshot:{pdp_sections:"<script/>"}}))).toBe("invalid_input");
  });
  it("requires draft author identity; another admin cannot publish private draft",async()=>{
    s.drafts.push({id:DRAFT,product_id:ID,created_by:OTHER,snapshot:{
      kind:"pdp_sections_v1",pdp_sections:layout(),product_updated_at:s.product.updated_at,
    }});
    expect(errorCode(await publish({product_id:ID,draft_id:DRAFT,reason:REASON}))).toBe("forbidden");
  });
  it("returns signed read-only preview, then applies approved page without activating product",async()=>{
    s.drafts.push({id:DRAFT,product_id:ID,created_by:ACTOR,snapshot:{
      kind:"pdp_sections_v1",pdp_sections:layout(),product_updated_at:s.product.updated_at,
    }});
    const preview:any=await publish({product_id:ID,draft_id:DRAFT,reason:REASON});
    expect(preview.structuredContent.mode).toBe("preview");
    expect(preview.structuredContent.confirm_token).toMatch(/^v2\./);
    expect(s.writes).toHaveLength(0);
    const refused:any=await publish({product_id:ID,draft_id:DRAFT,reason:REASON,confirm:true});
    expect(errorCode(refused)).toBe("confirmation_required");
    const approved:any=await publish({product_id:ID,draft_id:DRAFT,reason:REASON,confirm:true,
      diff_hash:preview.structuredContent.diff_hash,
      confirm_token:preview.structuredContent.confirm_token});
    expect(approved.structuredContent.mode).toBe("confirmed");
    expect(approved.structuredContent.audit_id).toEqual(expect.any(String));
    expect(approved.structuredContent.actor_user_id).toBe(ACTOR);
    expect(approved.structuredContent.receipt_at).toBe("2026-11-24T02:00:00Z");
    expect(approved.structuredContent.page_sections).toEqual(layout().map(x=>({...x,hidden:false})));
    expect(s.product.metadata.seo_title).toBe("Keep SEO");
    expect(s.product.metadata.pdp_sections_v1).toHaveLength(1);
    expect(s.product.is_active).toBe(false);
    expect(s.writes.filter(x=>x.table==="products")).toHaveLength(1);
  });
  it("replays a timed-out successful publish with the same signed receipt and without a second mutation",async()=>{
    s.drafts.push({id:DRAFT,product_id:ID,created_by:ACTOR,snapshot:{
      kind:"pdp_sections_v1",pdp_sections:layout(),product_updated_at:s.product.updated_at,
    }});
    const args={product_id:ID,draft_id:DRAFT,reason:REASON};
    const preview:any=await publish(args);
    const approved={...args,confirm:true,diff_hash:preview.structuredContent.diff_hash,
      confirm_token:preview.structuredContent.confirm_token};
    const first:any=await publish(approved);
    expect(first.structuredContent.mode).toBe("confirmed");
    const again:any=await publish(approved);
    expect(again.structuredContent.mode).toBe("replayed");
    expect(again.structuredContent.audit_id).toBe(first.structuredContent.audit_id);
    expect(s.writes.filter(x=>x.table==="products")).toHaveLength(1);
  });
  it("rolls back to the previous product layout using a verified audit receipt, without changing publish state",async()=>{
    s.drafts.push({id:DRAFT,product_id:ID,created_by:ACTOR,snapshot:{
      kind:"pdp_sections_v1",pdp_sections:layout(),product_updated_at:s.product.updated_at,
    }});
    const args={product_id:ID,draft_id:DRAFT,reason:REASON};
    const forward:any=await publish(args);
    const live:any=await publish({...args,confirm:true,
      diff_hash:forward.structuredContent.diff_hash,
      confirm_token:forward.structuredContent.confirm_token});
    expect(live.structuredContent.ok).toBe(true);
    const restoreArgs={product_id:ID,rollback_audit_id:live.structuredContent.audit_id,
      reason:"Restore earlier approved section order"};
    const preview:any=await publish(restoreArgs);
    expect(preview.structuredContent.mode).toBe("preview");
    expect(preview.structuredContent.section_count).toBe(0);
    const rollback:any=await publish({...restoreArgs,confirm:true,
      diff_hash:preview.structuredContent.diff_hash,
      confirm_token:preview.structuredContent.confirm_token});
    expect(rollback.structuredContent.ok).toBe(true);
    expect(rollback.structuredContent.page_sections).toEqual([]);
    expect(s.product.metadata.pdp_sections_v1).toEqual([]);
    expect(s.product.is_active).toBe(false);
    expect(s.audits).toHaveLength(2);
  });
  it("refuses stale signed confirmation after another actor changes product",async()=>{
    s.drafts.push({id:DRAFT,product_id:ID,created_by:ACTOR,snapshot:{
      kind:"pdp_sections_v1",pdp_sections:layout(),product_updated_at:s.product.updated_at,
    }});
    const preview:any=await publish({product_id:ID,draft_id:DRAFT,reason:REASON});
    s.product.updated_at="2026-11-24T01:30:00Z";
    const result:any=await publish({product_id:ID,draft_id:DRAFT,reason:REASON,confirm:true,
      diff_hash:preview.structuredContent.diff_hash,
      confirm_token:preview.structuredContent.confirm_token});
    expect(errorCode(result)).toBe("stale_preview");
    expect(s.writes.filter(x=>x.table==="products")).toHaveLength(0);
  });
  it("refuses foreign product image and unsupported video before preview token or write",async()=>{
    const imageLayout=[{id:SECTION,kind:"image",title:"Inside label",image_id:IMAGE}];
    s.drafts.push({id:DRAFT,product_id:ID,created_by:ACTOR,snapshot:{
      kind:"pdp_sections_v1",pdp_sections:imageLayout,product_updated_at:s.product.updated_at,
    }});
    expect(errorCode(await publish({product_id:ID,draft_id:DRAFT,reason:REASON})))
      .toBe("image_not_attached_to_product");
    expect(s.writes).toHaveLength(0);
  });
  it("legacy FAQ/pillars publication still requires a signed confirmation",async()=>{
    // The existing legacy path must not invent a content draft.
    expect(errorCode(await publish({product_id:ID,reason:REASON,confirm:true}))).toBe("no_draft");
  });
});
