import {beforeEach,describe,it,expect,vi} from "vitest";
import {z} from "zod";
import * as admin from "@/lib/mcp/tools/_admin";
import {encodeAuditPageCursor,decodeAuditPageCursor} from "@/lib/mcp/tools/_audit-page-cursor";
import tool from "@/lib/mcp/tools/store-get-webhook-deliveries";
const ctx={isAuthenticated:()=>true,getUserId:()=>"actor"} as any;
const a={id:"11111111-1111-4111-8111-111111111111",provider:"hitpay",created_at:"2026-11-25T00:00:00.123456Z",event_type:"completed",signature_valid:true,http_status:200};
const b={...a,id:"22222222-2222-4222-8222-222222222222",created_at:"2026-11-25T08:00:00.123455+08:00",event_type:"private-order-id",http_status:800};
const q:any={};const read=vi.fn();const from=vi.fn();
beforeEach(()=>{
 vi.restoreAllMocks();vi.spyOn(admin,"requireAdmin").mockResolvedValue({ok:true,userId:"actor"});
 for(const m of ["select","eq","order","limit","or"])q[m]=vi.fn(()=>q);
 q.then=(resolve:any,reject:any)=>read().then(resolve,reject);
 read.mockReset().mockResolvedValue({data:[a,b],error:null,count:2});
 from.mockReset().mockReturnValue(q);vi.spyOn(admin,"supabaseServiceRole").mockReturnValue({from} as any);
});
const invoke=(input:any={provider:"hitpay",limit:1})=>tool.handler(input,ctx) as Promise<any>;
describe("merchant HitPay observation ledger",()=>{
 it("uses a scoped exact-count page and preserves microsecond cursor",async()=>{
  const r=await invoke();
  if(!tool.outputSchema)throw Error("Missing webhook output contract");
  expect(z.object(tool.outputSchema).strict().safeParse(r.structuredContent).success).toBe(true);
  expect(r.structuredContent).toMatchObject({has_more:true,provider:"hitpay",deliveries:[{id:a.id,origin:"unverified",event_type:"completed"}]});
  expect(decodeAuditPageCursor(r.structuredContent.next_before)).toEqual({at:a.created_at,id:a.id});
  expect(q.select).toHaveBeenCalledWith("id,provider,created_at,event_type,signature_valid,http_status",{count:"exact"});
  expect(q.eq).toHaveBeenCalledWith("provider","hitpay");
  read.mockResolvedValueOnce({data:[b],error:null,count:1});
  const next=await invoke({provider:"hitpay",limit:1,before:r.structuredContent.next_before});
  expect(next.structuredContent).toMatchObject({has_more:false,next_before:null,deliveries:[{event_type:"unclassified",http_status:null,origin:"unverified"}]});
  expect(JSON.stringify(next)).not.toContain("private-order-id");
 });
 it("refuses clipped, duplicate, wrong-scope and incorrectly ordered pages",async()=>{
  for(const data of [{data:[a],count:3},{data:[a,{...a,id:a.id.toUpperCase()}],count:2},{data:[{...a,provider:"other"}],count:1},{data:[b,a],count:2},{data:[a],count:null}]){
   read.mockResolvedValueOnce({...data,error:null});
   expect((await invoke()).structuredContent.error.code).toBe("backend_contract_error");
  }
  read.mockResolvedValueOnce({data:[a],count:1,error:null});
  expect((await invoke({provider:"hitpay",limit:1,before:encodeAuditPageCursor(a)})).structuredContent.error.code).toBe("backend_contract_error");
 });
 it("fails closed on authorization, malformed cursor and private backend errors",async()=>{
  vi.mocked(admin.requireAdmin).mockResolvedValueOnce({ok:false,code:"forbidden",error:"Denied"});
  expect((await invoke()).structuredContent.error.code).toBe("forbidden");
  expect(from).not.toHaveBeenCalled();
  expect((await invoke({provider:"hitpay",limit:1,before:"invalid"})).structuredContent.error.code).toBe("invalid_cursor");
  expect(from).not.toHaveBeenCalled();
  read.mockResolvedValueOnce({data:null,count:null,error:{message:"SECRET_BACKEND"}});
  const result=await invoke();expect(result.structuredContent.error.code).toBe("webhook_read_failed");
  expect(JSON.stringify(result)).not.toContain("SECRET_BACKEND");
 });
 it("represents verified empty page, not provider capture or delivery proof",async()=>{
  read.mockResolvedValueOnce({data:[],count:0,error:null});
  expect((await invoke()).structuredContent).toMatchObject({deliveries:[],has_more:false,next_before:null,direction:"inbound_and_internal_observations"});
 });
});
