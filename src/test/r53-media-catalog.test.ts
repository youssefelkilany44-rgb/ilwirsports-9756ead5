// @vitest-environment node
import {beforeEach,afterEach,describe,it,expect,vi} from "vitest";
const actor="11111111-1111-4111-8111-111111111111",assetId="22222222-2222-4222-8222-222222222222",jobId="33333333-3333-4333-8333-333333333333",other="44444444-4444-4444-8444-444444444444";
const sha="a".repeat(64),timestamp="2026-11-27T00:00:00.123456+00:00";
const base="https://test.supabase.co";
const h=vi.hoisted(()=>({reads:[] as Array<{data:unknown;error:unknown;count?:number}>,rpc:vi.fn(),from:vi.fn(),staff:vi.fn(),guard:vi.fn()}));
vi.mock("@/integrations/supabase/client.server",()=>({supabaseAdmin:{from:h.from,rpc:h.rpc,storage:{from:()=>({getPublicUrl:(path:string)=>({data:{publicUrl:base+"/storage/v1/object/public/store-assets/"+path}})})}}}));
vi.mock("@/lib/staff-guard.server",()=>({assertAdmin:h.staff}));
vi.mock("@/lib/mcp/tools/_admin",()=>({requireAdmin:h.guard,guardError:(g:any)=>({isError:true,structuredContent:{error:{code:g.code}}}),jsonResult:(v:any,k:string)=>({structuredContent:{[k]:v}}),errorResult:(message:string,code:string)=>({isError:true,structuredContent:{error:{message,code}}})}));
import {listMediaAssets,listMediaJobs,getMediaLineage,inspectMediaUsage,backfillMediaReferenceSource} from "@/lib/store/media-catalog.server";
import {mediaReferenceSources} from "@/lib/store/media-reference-index";
import listTool from "@/lib/mcp/tools/store-media-library-list";
import jobsTool from "@/lib/mcp/tools/store-media-library-jobs";
import lineageTool from "@/lib/mcp/tools/store-get-media-lineage";
import usageTool from "@/lib/mcp/tools/store-get-media-usage";
import backfillTool from "@/lib/mcp/tools/store-media-reference-backfill";
const asset={id:assetId,sha256:sha,path:"library/"+sha+".png",mime:"image/png",bytes:12,name:"Kit",folder:"",alt:"",focal_x:.5,focal_y:.5,version:1,archived:false};
const job={id:jobId,actor,name:"Kit",mime:"image/png",bytes:12,state:"failed",attempts:1,failure:"SECRET internal signed URL",asset_id:null,created_at:timestamp,expires_at:timestamp,origin_kind:"upload"};
const origin={id:jobId,created_at:timestamp,asset_id:assetId,state:"ready",origin_kind:"legacy",origin_source_id:null,origin_source_sha:null,origin_url:null,origin_transform:null,expected_sha256:null,output_width:null,output_height:null};
const coverage=mediaReferenceSources.map(source=>({source,backfilled:false,scanned:0,gapCount:0,updatedAt:timestamp}));
const usage={assetId,matchedCount:0,usage:[],coverage,complete:false,physicalDeletionAllowed:false,note:"bounded"};
const backfill={source:"products",requestId:jobId,limit:25};
const receipt={source:"products",requestId:jobId,processed:1,scanned:1,backfilled:true};
const ok=(data:unknown,count?:number)=>({data,error:null,count});
beforeEach(()=>{
 vi.stubEnv("SUPABASE_URL",base);h.reads=[];h.rpc.mockReset();h.from.mockReset();h.staff.mockReset().mockResolvedValue(["admin"]);h.guard.mockReset().mockResolvedValue({ok:true,userId:actor});
 h.from.mockImplementation(()=>{const q:any={};for(const m of ["select","eq","neq","order","range","ilike","limit"])q[m]=vi.fn(()=>q);q.maybeSingle=()=>Promise.resolve(h.reads.shift());q.then=(r:any,j:any)=>Promise.resolve(h.reads.shift()).then(r,j);return q;});
});
afterEach(()=>vi.unstubAllEnvs());
describe("recovered media catalog authority",()=>{
 it("lists only matching persisted public receipts and marks storage verification boundary",async()=>{
  h.reads.push(ok([asset],1));
  expect(await listMediaAssets(actor,{search:"Kit",offset:0})).toMatchObject({items:[{id:assetId,publicUrl:base+"/storage/v1/object/public/store-assets/"+asset.path}],total:1,nextOffset:null,basis:"persisted_receipts_not_fresh_storage_verification"});
  for(const bad of [ok([asset],2),ok([{...asset,path:"../private"}],1),ok([{...asset,name:"Other"}],1),ok([asset,asset],2)]){
   h.reads.push(bad);await expect(listMediaAssets(actor,{search:"Kit"})).rejects.toThrow();
  }
 });
 it("scopes job reads to the verified actor and does not disclose raw failure messages",async()=>{
  h.reads.push(ok([job],1));const result=await listMediaJobs(actor,{});
  expect(result.items[0]).not.toHaveProperty("actor");
  expect(JSON.stringify(result)).not.toContain("SECRET");
  h.reads.push(ok([{...job,actor:other}],1));await expect(listMediaJobs(actor,{})).rejects.toThrow();
  h.reads.push(ok([{...job,state:"ready"}],1));await expect(listMediaJobs(actor,{})).rejects.toThrow();
 });
 it("retains unknown legacy provenance and refuses foreign or incomplete lineage",async()=>{
  h.reads.push(ok(asset),ok([origin],1));expect(await getMediaLineage(actor,assetId)).toMatchObject({assetId,sha256:sha,total:1,receipts:[{jobId,origin_kind:"legacy"}],truncated:false});
  h.reads.push(ok(asset),ok([{...origin,asset_id:other}],1));await expect(getMediaLineage(actor,assetId)).rejects.toThrow();
  h.reads.push(ok(asset),ok([origin],2));await expect(getMediaLineage(actor,assetId)).rejects.toThrow();
  h.reads.push(ok(asset),ok([{...origin,origin_kind:"import",origin_source_sha:sha,expected_sha256:sha,output_width:50,output_height:50,origin_url:"https://foreign.test/file.png"}],1));
  await expect(getMediaLineage(actor,assetId)).rejects.toThrow();
 });
 it("uses the actual bounded index and never authorizes deletion",async()=>{
  h.rpc.mockResolvedValueOnce(ok(usage));expect(await inspectMediaUsage(actor,assetId)).toMatchObject({assetId,complete:false,physicalDeletionAllowed:false,incompleteSources:mediaReferenceSources});
  expect(h.rpc).toHaveBeenCalledWith("inspect_store_media_reference_index",{p_actor:actor,p_asset:assetId});
  h.rpc.mockResolvedValueOnce(ok({...usage,matchedCount:1}));await expect(inspectMediaUsage(actor,assetId)).rejects.toThrow();
  h.rpc.mockResolvedValueOnce({data:null,error:{code:"PGRST202"}});await expect(inspectMediaUsage(actor,assetId)).rejects.toThrow();
 });
 it("requires matching bounded backfill receipts from the actor-bound RPC",async()=>{
  h.rpc.mockResolvedValueOnce(ok(receipt));expect(await backfillMediaReferenceSource(actor,backfill)).toEqual(receipt);
  expect(h.rpc).toHaveBeenCalledWith("backfill_store_media_references",{p_actor:actor,p_source:"products",p_request:jobId,p_limit:25});
  h.rpc.mockResolvedValueOnce(ok({...receipt,requestId:other}));await expect(backfillMediaReferenceSource(actor,backfill)).rejects.toThrow();
  h.rpc.mockResolvedValueOnce(ok({...receipt,processed:26}));await expect(backfillMediaReferenceSource(actor,backfill)).rejects.toThrow();
 });
 it("gates every registered adapter before reads or writes",async()=>{
  for(const [tool,input] of [[listTool,{}],[jobsTool,{}],[lineageTool,{id:assetId}],[usageTool,{id:assetId}],[backfillTool,backfill]] as const){
   h.guard.mockResolvedValueOnce({ok:false,code:"forbidden"});expect(await (tool.handler as any)(input,{})).toMatchObject({isError:true});
  }
  expect(h.from).not.toHaveBeenCalled();expect(h.rpc).not.toHaveBeenCalled();
 });
});
