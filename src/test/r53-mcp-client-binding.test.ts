// @vitest-environment node
import {afterEach, describe, expect, it, vi} from "vitest";
import type {ToolContext} from "@lovable.dev/mcp-js";
import {CANONICAL_MCP_RESOURCE as resource, verifyClientBinding, bindMcpResource} from "@/lib/mcp/domains/client-binding.server";
import mcp from "@/lib/mcp/index";

const policy={resource,exclusiveClients:["approved-exclusive"]};
const ctx=(claims:unknown,client="unapproved",authenticated=true)=>({
 isAuthenticated:()=>authenticated,getUserId:()=>"11111111-1111-4111-8111-111111111111",getToken:()=>"test",getClientId:()=>client,getClaims:()=>claims
}) as unknown as ToolContext;

afterEach(()=>vi.unstubAllEnvs());
describe("R53 verified MCP resource binding",()=>{
 it("accepts exact issuer-verified resource or audience",()=>{
  expect(verifyClientBinding(ctx({aud:"authenticated",resource}),policy)).toBe("resource");
  expect(verifyClientBinding(ctx({aud:["authenticated",resource]}),policy)).toBe("resource");
 });
 it("denies broad tokens unless an exclusive client was explicitly provisioned",()=>{
  expect(verifyClientBinding(ctx({aud:"authenticated"}),policy)).toBe("denied");
  expect(verifyClientBinding(ctx({aud:"authenticated"},"approved-exclusive"),policy)).toBe("exclusive_client");
 });
 it("does not let exclusivity override malformed or foreign targets",()=>{
  for(const claims of [{aud:["authenticated","other-service"]},{aud:["authenticated","https://foreign.test/mcp"]},{aud:"authenticated",resource:"https://foreign.test/mcp"},{aud:"authenticated",resource:[resource,"other"]},{aud:["authenticated",42]},{aud:"authenticated",resource:null},{}]){
   expect(verifyClientBinding(ctx(claims,"approved-exclusive"),policy)).toBe("denied");
  }
  expect(verifyClientBinding(ctx({aud:resource},"",true),policy)).toBe("denied");
  expect(verifyClientBinding(ctx({aud:resource},"approved-exclusive",false),policy)).toBe("denied");
 });
 it("rejects before the underlying tool handler runs",async()=>{
  const handler=vi.fn(async()=>({content:[{type:"text" as const,text:"executed"}]}));
  const tool=bindMcpResource({name:"probe",description:"probe",handler} as any);
  vi.stubEnv("ILWIR_MCP_EXCLUSIVE_CLIENT_IDS","");
  expect((await tool.handler({},ctx({aud:"authenticated"}))).isError).toBe(true);
  expect(handler).not.toHaveBeenCalled();
  await tool.handler({},ctx({aud:resource}));
  expect(handler).toHaveBeenCalledTimes(1);
 });
 it("protects the actual entrypoint registrations including echo",async()=>{
  vi.stubEnv("ILWIR_MCP_EXCLUSIVE_CLIENT_IDS","");
  for(const name of ["echo","omni_discover_capabilities","admin_set_product_payment_rails"]){
   const tool=mcp.tools.find(t=>t.name===name)!;
   const result=await (tool.handler as any)({text:"probe"},ctx({aud:"authenticated"}));
   expect(result.isError).toBe(true);
   expect(result.structuredContent.error.code).toBe("resource_binding_required");
  }
 });
});
