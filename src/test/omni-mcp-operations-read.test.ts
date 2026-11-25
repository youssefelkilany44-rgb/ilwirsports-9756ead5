import {beforeEach,describe,it,expect,vi} from "vitest";
import {z} from "zod";
import * as admin from "@/lib/mcp/tools/_admin";
import flags from "@/lib/mcp/tools/store-get-feature-flags";
import deliveries from "@/lib/mcp/tools/store-get-webhook-deliveries";
import {encodeAuditPageCursor} from "@/lib/mcp/tools/_audit-page-cursor";
const ctx={isAuthenticated:()=>true,getUserId:()=>"fixture"} as any;
const stamp="2026-11-24T12:01:02.123456Z";
const a={id:"84091a15-d2af-4db1-aa0c-7d11b85f7161",created_at:stamp,event_type:"payment_request.completed",signature_valid:true,http_status:200};
const b={...a,id:"84091a15-d2af-4db1-aa0c-7d11b85f7160",event_type:"private@example.invalid",signature_valid:false,http_status:401};
const f={key:"a",enabled:false,status:"coming_soon",title:null,message:null,updated_at:stamp};
const calls:Array<{method:string,args:unknown[]}>=[];
function backend(data:unknown,error:unknown=null){
 const q:any={};
 for(const method of ["select","order","limit","gt","eq","or"])q[method]=(...args:unknown[])=>{calls.push({method,args});return q;};
 q.then=(resolve:(x:unknown)=>unknown)=>Promise.resolve({data,error}).then(resolve);
 return {from:(name:string)=>{calls.push({method:"from",args:[name]});return q;}} as any;
}
beforeEach(()=>{vi.restoreAllMocks();calls.length=0;vi.spyOn(admin,"requireAdmin").mockResolvedValue({ok:true,userId:"fixture"});});
const check=(tool:any,r:any)=>expect(z.object(tool.outputSchema).strict().safeParse(r.structuredContent).success).toBe(true);
describe("authoritative admin operational reads",()=>{
 it("requires admin and identity before service access",async()=>{
  const spy=vi.spyOn(admin,"supabaseServiceRole");
  for(const tool of [flags,deliveries])expect((await (tool as any).handler({}, {...ctx,getUserId:()=>null})).structuredContent.error.code).toBe("unauthenticated");
  vi.mocked(admin.requireAdmin).mockResolvedValue({ok:false,code:"forbidden",error:"Denied"});
  for(const tool of [flags,deliveries])expect((await (tool as any).handler({},ctx)).structuredContent.error.code).toBe("forbidden");
  expect(spy).not.toHaveBeenCalled();
 });
 it("reads flags from canonical persisted rows with exact key continuation",async()=>{
  vi.spyOn(admin,"supabaseServiceRole").mockReturnValue(backend([f,{...f,key:"b"}]));
  const r=await flags.handler({limit:1,after_key:"0"},ctx) as any;check(flags,r);
  expect(r.structuredContent).toMatchObject({flags:[f],has_more:true,next_after_key:"a",source:"feature_flags"});
  expect(calls).toContainEqual({method:"gt",args:["key","0"]});expect(calls).toContainEqual({method:"limit",args:[2]});
 });
 it("does not report a failed or malformed flag read as an empty success",async()=>{
  vi.spyOn(admin,"supabaseServiceRole").mockReturnValue(backend(null,{message:"PRIVATE"}));
  const r=await flags.handler({limit:10,after_key:undefined},ctx) as any;expect(r.structuredContent.error.code).toBe("feature_flags_read_failed");expect(JSON.stringify(r)).not.toContain("PRIVATE");
  vi.mocked(admin.supabaseServiceRole).mockReturnValue(backend([{...f,enabled:"yes"}]));
  expect((await flags.handler({limit:10,after_key:undefined},ctx) as any).structuredContent.error.code).toBe("backend_contract_error");
 });
 it("reads only redacted inbound webhook receipts, preserves timestamp precision and cursor tie break",async()=>{
  vi.spyOn(admin,"supabaseServiceRole").mockReturnValue(backend([a,b]));
  const r=await deliveries.handler({provider:"hitpay",limit:1,before:undefined},ctx) as any;check(deliveries,r);
  expect(r.structuredContent).toMatchObject({deliveries:[{...a,origin:"unverified"}],has_more:true,next_before:encodeAuditPageCursor(a),direction:"inbound_and_internal_observations"});
  expect(calls).toContainEqual({method:"select",args:["id,created_at,event_type,signature_valid,http_status"]});
  expect(calls).toContainEqual({method:"eq",args:["provider","hitpay"]});
  vi.mocked(admin.supabaseServiceRole).mockReturnValue(backend([b]));
  const next=await deliveries.handler({provider:"hitpay",limit:1,before:r.structuredContent.next_before},ctx) as any;check(deliveries,next);
  expect(next.structuredContent.deliveries[0].event_type).toBe("unclassified");expect(JSON.stringify(next)).not.toContain("private@example.invalid");
  expect(calls).toContainEqual({method:"or",args:["created_at.lt."+stamp+",and(created_at.eq."+stamp+",id.lt."+a.id+")"]});
 });
 it("rejects malformed timestamps rather than reporting valid source records",async()=>{
  vi.spyOn(admin,"supabaseServiceRole").mockReturnValue(backend([{...f,updated_at:"invalid"}]));
  expect((await flags.handler({limit:1,after_key:undefined},ctx) as any).structuredContent.error.code).toBe("backend_contract_error");
  vi.mocked(admin.supabaseServiceRole).mockReturnValue(backend([{...a,created_at:"2026-02-30T00:00:00Z"}]));
  expect((await deliveries.handler({provider:"hitpay",limit:1,before:undefined},ctx) as any).structuredContent.error.code).toBe("backend_contract_error");
 });
 it("rejects invalid cursor and fails closed on provider errors",async()=>{
  const spy=vi.spyOn(admin,"supabaseServiceRole");
  expect((await deliveries.handler({provider:"hitpay",limit:1,before:"malformedcursor"},ctx) as any).structuredContent.error.code).toBe("invalid_cursor");
  expect(spy).not.toHaveBeenCalled();
  spy.mockReturnValue(backend(null,{message:"PRIVATE"}));
  const r=await deliveries.handler({provider:"hitpay",limit:1,before:undefined},ctx) as any;expect(r.structuredContent.error.code).toBe("webhook_read_failed");expect(JSON.stringify(r)).not.toContain("PRIVATE");
 });
});