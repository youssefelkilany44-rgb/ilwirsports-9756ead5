import { beforeEach,describe,expect,it,vi } from "vitest";
const state=vi.hoisted(()=>({roles:{} as Record<string,unknown>,roleError:null as unknown,hostRows:[] as unknown,hostError:null as unknown}));
const actor="11111111-1111-4111-8111-111111111111";
const session="22222222-2222-4222-8222-222222222222";
vi.mock("@/lib/mcp/tools/_admin",()=>({
 supabaseForUser:vi.fn(()=>({
  rpc:vi.fn((_fn:string,p:{_role:string})=>({abortSignal:async()=>({data:state.roles[p._role]??false,error:state.roleError})})),
  from:vi.fn(()=>({select:()=>({eq:()=>({limit:()=>({abortSignal:async()=>({data:state.hostRows,error:state.hostError})})})})}))
 })),
 errorResult:(message:string,code:string)=>({isError:true,structuredContent:{error:{message,code}}}),
 jsonResult:(data:unknown,key:string)=>({structuredContent:{[key]:data}}),
}));
import {resolveVerifiedPrincipal} from "@/lib/mcp/domains/principal.server";
import {registerOmniRuntimeTools} from "@/lib/mcp/domains/registry";
import health from "@/lib/mcp/tools/get-mcp-health";
import {supabaseForUser} from "@/lib/mcp/tools/_admin";
const ctx=(token:string|null="test-token")=>({isAuthenticated:()=>true,getUserId:()=>actor,getToken:()=>token,getScopes:()=>["read:store"]}) as any;
beforeEach(()=>{state.roles={};state.roleError=null;state.hostRows=[];state.hostError=null;vi.clearAllMocks();});
describe("R53 caller principal and health evidence",()=>{
 it("requires verified token before any database call",async()=>{
  await expect(resolveVerifiedPrincipal(ctx(null),true)).rejects.toThrow("verified principal required");
  expect(supabaseForUser).not.toHaveBeenCalled();
 });
 it("keeps all strictly verified staff roles and actor-scoped host evidence",async()=>{
  state.roles={admin:true,store_manager:true};state.hostRows=[{id:session,host_id:actor}];
  expect(await resolveVerifiedPrincipal(ctx(),true)).toEqual({authenticated:true,staffRole:"admin",staffRoles:["admin","store_manager"],isHost:true});
 });
 it("fails closed on malformed role values and foreign host rows",async()=>{
  state.roles={admin:"true"};
  await expect(resolveVerifiedPrincipal(ctx(),true)).rejects.toThrow("role resolution unavailable");
  state.roles={};state.hostRows=[{id:session,host_id:session}];
  await expect(resolveVerifiedPrincipal(ctx(),true)).rejects.toThrow("host resolution unavailable");
 });
 it("does not replace database errors with denied or guest state",async()=>{
  state.roleError={message:"private"};await expect(resolveVerifiedPrincipal(ctx(),true)).rejects.toThrow("role resolution unavailable");
  state.roleError=null;state.hostError={message:"private"};await expect(resolveVerifiedPrincipal(ctx(),true)).rejects.toThrow("host resolution unavailable");
 });
 it("health proves only the current invocation, never another connector",async()=>{
  registerOmniRuntimeTools([health]);
  const r=await health.handler({},ctx()) as any;
  expect(r.structuredContent.result).toMatchObject({authentication:"verified_sdk_identity",visible_tools:1,typed_outputs:1,connectivity:"this_invocation_only",other_connector_health:"not_tested",refresh_revocation:"not_tested"});
  expect(JSON.stringify(r)).not.toContain("test-token");
  state.roleError={message:"private"};
  const denied=await health.handler({},ctx()) as any;
  expect(denied.structuredContent.error.code).toBe("backend_unavailable");
  expect(JSON.stringify(denied)).not.toContain("private");
 });
});
