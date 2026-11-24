// @vitest-environment node
import {beforeEach,describe,it,expect,vi} from "vitest";
import {z} from "zod";
const state=vi.hoisted(()=>({role:"",fail:false,unverified:false}));
vi.mock("@/lib/mcp/domains/principal.server",()=>({resolveVerifiedPrincipal:vi.fn(async()=>{
 if(state.fail)throw new Error("PRIVATE_DB");
 return {authenticated:!state.unverified,staffRole:state.role||null,staffRoles:state.role?[state.role]:[],isHost:false};
})}));
import {registerOmniRuntimeTools} from "@/lib/mcp/domains/registry";
import list from "@/lib/mcp/tools/list-store-capabilities";
import byDomain from "@/lib/mcp/tools/list-tools-by-domain";
import diagnose from "@/lib/mcp/tools/diagnose-tool-error";
import health from "@/lib/mcp/tools/get-mcp-health";
const ctx={isAuthenticated:()=>true,getUserId:()=>"PRIVATE_ID",getScopes:()=>["openid","email","openid","bad scope\nsecret"]} as any;
const target=vi.fn(()=>{throw Error("target invoked");});
const fixture=(name:string,typed=false)=>({name,title:name,description:"Registered fixture "+name,inputSchema:{},...(typed?{outputSchema:{result:z.string()}}:{}),annotations:{readOnlyHint:true},handler:target});
const page={query:undefined,cursor:undefined,limit:40};
const data=(r:any)=>r.structuredContent.result;
const check=(tool:any,r:any)=>expect(z.object(tool.outputSchema).strict().safeParse(r.structuredContent).success).toBe(true);
beforeEach(()=>{
 state.role="";state.fail=false;state.unverified=false;target.mockClear();
 registerOmniRuntimeTools([fixture("echo"),fixture("get_my_profile",true),fixture("admin_select"),fixture("store_manage_kit_prices"),fixture("store_list_orders"),list,byDomain,diagnose,health] as any);
});
describe("exact named developer capabilities",()=>{
 it("customer cannot enumerate private merchant operations; manager cannot enumerate admin CRUD",async()=>{
  let r=await list.handler(page,ctx);check(list,r);expect(data(r).items).toEqual([]);
  state.role="store_manager";r=await list.handler(page,ctx);check(list,r);
  expect(data(r).items.map((t:any)=>t.name)).toEqual(["store_manage_kit_prices","store_list_orders"]);expect(JSON.stringify(r)).not.toContain("admin_select");
  state.role="admin";r=await list.handler(page,ctx);expect(data(r).items.map((t:any)=>t.name)).toContain("admin_select");expect(target).not.toHaveBeenCalled();
 });
 it("uses canonical domain and role-bound cursor, rejecting changed filters or permissions",async()=>{
  state.role="store_manager";
  const first=await byDomain.handler({...page,domain:"merchant",limit:1},ctx);check(byDomain,first);
  const cursor=data(first).next_cursor;expect(cursor).toBeTruthy();
  const next=await byDomain.handler({...page,domain:"merchant",limit:1,cursor},ctx);expect(data(next).complete).toBe(true);
  expect((await byDomain.handler({...page,domain:"customer",limit:1,cursor},ctx) as any).structuredContent.error.code).toBe("invalid_input");
  state.role="";expect((await list.handler({...page,limit:1,cursor},ctx) as any).isError).toBe(true);
 });
 it("returns canonical timeout recovery without execution",async()=>{
  const r=await diagnose.handler({code:"timeout"},ctx);check(diagnose,r);expect(data(r).retryable).toBe(false);expect(data(r).steps.join(" ")).toMatch(/status|receipt/);expect(target).not.toHaveBeenCalled();
 });
 it("health verifies actual caller-visible counts and never claims other connectors or refresh",async()=>{
  const r=await health.handler({},ctx);check(health,r);
  expect(data(r)).toMatchObject({visible_tools:6,typed_outputs:5,staff_roles:[],other_connector_health:"not_tested",refresh_revocation:"not_tested",granted_oauth_scopes:["openid","email"]});
  expect(JSON.stringify(r)).not.toContain("PRIVATE_ID");expect(JSON.stringify(r)).not.toContain("bad scope");expect(target).not.toHaveBeenCalled();
  state.role="admin";const a=await health.handler({},ctx);expect(data(a).visible_tools).toBe(9);
 });
 it("rejects a resolved but unverified principal",async()=>{
  state.unverified=true;state.role="admin";
  for(const [tool,input] of [[list,page],[byDomain,{...page,domain:"merchant"}]] as const){
   const r=await (tool as any).handler(input,ctx);expect(r.structuredContent.error.code).toBe("backend_unavailable");expect(JSON.stringify(r)).not.toContain("admin_select");
  }
  expect((await health.handler({},ctx) as any).structuredContent.error.code).toBe("unauthenticated");
 });
 it("denies absent identity and fails closed on role lookup outages",async()=>{
  for(const [tool,input] of [[list,page],[byDomain,{...page,domain:"merchant"}],[diagnose,{code:"timeout"}],[health,{}]] as const){
   const r=await (tool as any).handler(input,{...ctx,getUserId:()=>null});expect(r.structuredContent.error.code).toBe("unauthenticated");
  }
  state.fail=true;
  for(const [tool,input] of [[list,page],[byDomain,{...page,domain:"merchant"}],[health,{}]] as const){
   const r=await (tool as any).handler(input,ctx);expect(r.structuredContent.error.code).toBe("backend_unavailable");expect(JSON.stringify(r)).not.toContain("PRIVATE_DB");
  }
 });
});