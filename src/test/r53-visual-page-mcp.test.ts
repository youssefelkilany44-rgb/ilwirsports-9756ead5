// @vitest-environment node
import {beforeEach,describe,it,expect,vi} from "vitest";
import {z} from "zod";
const actor="11111111-1111-4111-8111-111111111111";
const pageId="22222222-2222-4222-8222-222222222222";
const requestId="33333333-3333-4333-8333-333333333333";
const other="44444444-4444-4444-8444-444444444444";
const nodeId="55555555-5555-4555-8555-555555555555";
const timestamp="2026-11-27T00:00:00.123456Z";
const h=vi.hoisted(()=>({reads:[] as Array<{data:unknown;error:unknown;count?:number}>,rpc:vi.fn(),from:vi.fn(),staff:vi.fn(),admin:vi.fn()}));
vi.mock("@/integrations/supabase/client.server",()=>({supabaseAdmin:{from:h.from,rpc:h.rpc}}));
vi.mock("@/lib/staff-guard.server",()=>({assertStaff:h.staff,STORE_WRITE_ROLES:["admin","store_manager"]}));
vi.mock("@/lib/mcp/tools/_admin",()=>({
 requireAdmin:h.admin,guardError:(g:any)=>({isError:true,structuredContent:{error:{code:g.code}}}),errorResult:(message:string,code:string)=>({isError:true,structuredContent:{error:{message,code}}}),jsonResult:(v:any,k:string)=>({structuredContent:{[k]:v}})
}));
import {defaultDocument,newNode,visualDocumentSchema,pageSlug,pageHref} from "@/lib/store/visual-page";
import {listVisualPages,getVisualPage,getVisualPageReceipt,previewPageMutation,confirmPageMutation,readLiveVisualPage} from "@/lib/store/visual-page.server";
import listTool from "@/lib/mcp/tools/store-list-pages";
import detailTool from "@/lib/mcp/tools/store-get-page";
import receiptTool from "@/lib/mcp/tools/store-get-visual-page-receipt";
import mutateTool from "@/lib/mcp/tools/store-visual-page-mutate";
import authoringTool from "@/lib/mcp/tools/store-list-section-types";
const page={id:pageId,slug:"training",kind:"landing",version:1,draft_revision:1,published_revision:null,scheduled_revision:null,publish_at:null,archived:false,updated_at:timestamp};
const doc=visualDocumentSchema.parse({...defaultDocument("Training"),nodes:[newNode("rich_text",null,nodeId)]});
const req={id:pageId,requestId,action:"create",expected:0,slug:"training",kind:"landing",document:doc};
const ctx={isAuthenticated:()=>true,getUserId:()=>actor,getToken:()=>"test"} as any;
const ok=(data:unknown,count?:number)=>({data,error:null,count});
beforeEach(()=>{
 process.env.SUPABASE_SERVICE_ROLE_KEY="isolated-test-secret-for-confirmation";
 h.reads=[];h.rpc.mockReset();h.from.mockReset();h.staff.mockReset().mockResolvedValue(["admin"]);h.admin.mockReset().mockResolvedValue({ok:true,userId:actor});
 h.from.mockImplementation(()=>{const q:any={};for(const m of ["select","eq","order","range","ilike","limit"])q[m]=vi.fn(()=>q);q.maybeSingle=()=>Promise.resolve(h.reads.shift());q.then=(r:any,j:any)=>Promise.resolve(h.reads.shift()).then(r,j);return q;});
});
describe("R53 recovered visual page authority",()=>{
 it("uses strict complete page evidence and refuses clipping",async()=>{
  h.reads.push(ok([page],1));expect(await listVisualPages(actor,{offset:0,search:"train"})).toMatchObject({items:[page],nextOffset:null});
  h.reads.push(ok([page],2));await expect(listVisualPages(actor,{offset:0,search:""})).rejects.toThrow("visual_storage_unavailable");
  h.reads.push(ok([page],1));await expect(listVisualPages(actor,{offset:0,search:"different"})).rejects.toThrow("visual_storage_unavailable");
 });
 it("checks revision scope and rechecks exact page after reading history",async()=>{
  h.reads.push(ok(page),ok([{page_id:pageId,revision:1,created_at:timestamp}],1),ok({page_id:pageId,revision:1,document:doc}),ok(page));
  expect(await getVisualPage(actor,pageId)).toMatchObject({page,document:doc,history_complete:true});
  h.reads.push(ok(page),ok([{page_id:other,revision:1,created_at:timestamp}],1));
  await expect(getVisualPage(actor,pageId)).rejects.toThrow("visual_storage_unavailable");
  h.reads.push(ok(page),ok([{page_id:pageId,revision:1,created_at:timestamp}],1),ok({page_id:pageId,revision:1,document:doc}),ok({...page,version:2}));
  await expect(getVisualPage(actor,pageId)).rejects.toThrow("visual_stale_version");
 });
 it("binds confirmation to actor, action and canonical request, validates exact receipt",async()=>{
  const preview=await previewPageMutation(actor,req);expect(h.rpc).not.toHaveBeenCalled();
  await expect(confirmPageMutation(other,req,preview.token)).rejects.toThrow();
  await expect(confirmPageMutation(actor,{...req,slug:"changed"},preview.token)).rejects.toThrow();expect(h.rpc).not.toHaveBeenCalled();
  const receipt={request_id:requestId,action:"create",page};
  h.rpc.mockResolvedValueOnce(ok(receipt));expect(await confirmPageMutation(actor,req,preview.token)).toEqual(receipt);
  expect(h.rpc).toHaveBeenCalledWith("mutate_store_visual_page",expect.objectContaining({p_actor:actor,p_id:pageId,p_expected:0,p_request_id:requestId,p_document:doc}));
  h.rpc.mockResolvedValueOnce(ok({...receipt,page:{...page,id:other}}));await expect(confirmPageMutation(actor,req,preview.token)).rejects.toThrow("visual_storage_unavailable");
 });
 it("checks the immutable saved or restored document rather than accepting only a page pointer",async()=>{
  const save={id:pageId,requestId,action:"save",expected:1,document:doc};
  h.reads.push(ok(page));const preview=await previewPageMutation(actor,save);
  const next={...page,version:2,draft_revision:2};
  h.rpc.mockResolvedValueOnce(ok({request_id:requestId,action:"save",page:next}));
  h.reads.push(ok({page_id:pageId,revision:2,document:doc}));
  expect(await confirmPageMutation(actor,save,preview.token)).toMatchObject({page:next});
  h.rpc.mockResolvedValueOnce(ok({request_id:requestId,action:"save",page:next}));
  h.reads.push(ok({page_id:pageId,revision:2,document:{...doc,title:"different"}}));
  await expect(confirmPageMutation(actor,save,preview.token)).rejects.toThrow("visual_storage_unavailable");
 });
 it("rejects trailing line terminators in canonical slugs and links",()=>{
  expect(pageSlug.safeParse("training\n").success).toBe(false);
  expect(pageHref.safeParse("/store\n").success).toBe(false);
 });
 it("requires the same actor and request identity to recover a receipt",async()=>{
  const result={request_id:requestId,action:"create",page};
  h.reads.push(ok({request_id:requestId,actor,page_id:pageId,result}));expect(await getVisualPageReceipt(actor,requestId)).toEqual(result);
  h.reads.push(ok({request_id:requestId,actor:other,page_id:pageId,result}));await expect(getVisualPageReceipt(actor,requestId)).rejects.toThrow("visual_storage_unavailable");
  h.reads.push(ok(null));expect(await getVisualPageReceipt(actor,requestId)).toBeNull();
 });
 it("refuses foreign, QA, template and malformed public data without exposing drafts",async()=>{
  expect(await readLiveVisualPage("qa-fixture")).toBeNull();expect(h.rpc).not.toHaveBeenCalled();
  h.rpc.mockResolvedValueOnce(ok({slug:"different",kind:"landing",revision:1,document:doc}));await expect(readLiveVisualPage("training")).rejects.toThrow();
  h.rpc.mockResolvedValueOnce(ok({slug:"training",kind:"template",revision:1,document:doc}));await expect(readLiveVisualPage("training")).rejects.toThrow();
  const hidden={...newNode("rich_text",null,other),visible:"hidden",settings:{...newNode("rich_text",null,other).settings,text:"PRIVATE_DRAFT"}};
  h.rpc.mockResolvedValueOnce(ok({slug:"training",kind:"landing",revision:1,document:{...doc,nodes:[...doc.nodes,hidden]}}));
  expect(JSON.stringify(await readLiveVisualPage("training"))).not.toContain("PRIVATE_DRAFT");
 });
 it("MCP requires admin before reads or mutations; returns typed bounded authoring metadata",async()=>{
  const calls:[[any,any],[any,any],[any,any],[any,any],[any,any]]=[[listTool,{offset:0,search:""}],[detailTool,{id:pageId}],[receiptTool,{id:requestId}],[mutateTool,{request:req}],[authoringTool,{}]];
  for(const [tool,input] of calls){h.admin.mockResolvedValueOnce({ok:false,code:"forbidden"});expect((await tool.handler(input,ctx)).isError).toBe(true);}
  expect(h.from).not.toHaveBeenCalled();expect(h.rpc).not.toHaveBeenCalled();
  const r=await authoringTool.handler({},ctx);if(!authoringTool.outputSchema)throw Error("Missing authoring output contract");expect(z.object(authoringTool.outputSchema).strict().safeParse(r.structuredContent).success).toBe(true);
 });
});
