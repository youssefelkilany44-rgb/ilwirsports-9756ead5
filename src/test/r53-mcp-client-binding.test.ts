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
 it("accepts exact issuer-verified resource or audience including array inclusion and trailing slash",()=>{
  expect(verifyClientBinding(ctx({aud:"authenticated",resource}),policy)).toBe("resource");
  expect(verifyClientBinding(ctx({aud:["authenticated",resource]}),policy)).toBe("resource");
  expect(verifyClientBinding(ctx({aud:["authenticated",`${resource}/`]}),policy)).toBe("resource");
  expect(verifyClientBinding(ctx({aud:"authenticated",resource:[resource]}),policy)).toBe("resource");
  expect(verifyClientBinding(ctx({aud:"authenticated",resource:[`${resource}/`]}),policy)).toBe("resource");
 });
 it("enforces exclusive client allowlist when configured and accepts verified OAuth client tokens when unset",()=>{
  expect(verifyClientBinding(ctx({aud:"authenticated"}),policy)).toBe("denied");
  expect(verifyClientBinding(ctx({aud:"authenticated"},"approved-exclusive"),policy)).toBe("exclusive_client");
  expect(verifyClientBinding(ctx({aud:"authenticated"},"dynamic-oauth-client"),{resource,exclusiveClients:[]})).toBe("oauth_client");
  expect(verifyClientBinding(ctx({aud:["authenticated"]},"dynamic-oauth-client"),{resource,exclusiveClients:[]})).toBe("oauth_client");
  expect(verifyClientBinding(ctx({aud:"authenticated"},""),{resource,exclusiveClients:[]})).toBe("denied");
 });
 it("does not let exclusivity or empty allowlist override malformed or foreign targets",()=>{
  for(const claims of [{aud:["authenticated","other-service"]},{aud:["authenticated","https://foreign.test/mcp"]},{aud:"authenticated",resource:"https://foreign.test/mcp"},{aud:"authenticated",resource:[resource,"other"]},{aud:["authenticated",42]},{aud:"authenticated",resource:null},{}]){
   expect(verifyClientBinding(ctx(claims,"approved-exclusive"),policy)).toBe("denied");
   expect(verifyClientBinding(ctx(claims,"dynamic-oauth-client"),{resource,exclusiveClients:[]})).toBe("denied");
  }
  expect(verifyClientBinding(ctx({aud:resource},"",true),policy)).toBe("denied");
  expect(verifyClientBinding(ctx({aud:resource},"approved-exclusive",false),policy)).toBe("denied");
 });
 it("rejects before the underlying tool handler runs when allowlist denies or target is foreign",async()=>{
  const handler=vi.fn(async()=>({content:[{type:"text" as const,text:"executed"}]}));
  const tool=bindMcpResource({name:"probe",description:"probe",handler} as any);
  vi.stubEnv("ILWIR_MCP_EXCLUSIVE_CLIENT_IDS","approved-exclusive");
  expect((await tool.handler({},ctx({aud:"authenticated"},"unapproved"))).isError).toBe(true);
  expect(handler).not.toHaveBeenCalled();
  await tool.handler({},ctx({aud:resource},"unapproved"));
  expect(handler).toHaveBeenCalledTimes(1);
  vi.stubEnv("ILWIR_MCP_EXCLUSIVE_CLIENT_IDS","");
  expect((await tool.handler({},ctx({aud:["authenticated","https://foreign.test/mcp"]},"dynamic-client"))).isError).toBe(true);
  expect(handler).toHaveBeenCalledTimes(1);
  await tool.handler({},ctx({aud:"authenticated"},"dynamic-client"));
  expect(handler).toHaveBeenCalledTimes(2);
 });
 it("allows authenticated get_mcp_health through to report diagnostic status instead of throwing resource_binding_required",async()=>{
  const handler=vi.fn(async()=>({content:[{type:"text" as const,text:"diagnostic"}]}));
  const healthTool=bindMcpResource({name:"get_mcp_health",description:"health",handler} as any);
  vi.stubEnv("ILWIR_MCP_EXCLUSIVE_CLIENT_IDS","approved-exclusive");
  const res=await healthTool.handler({},ctx({aud:"authenticated"},"unapproved",true));
  expect(res.isError).toBeUndefined();
  expect(handler).toHaveBeenCalledTimes(1);
  const unauth=await healthTool.handler({},ctx({aud:"authenticated"},"unapproved",false));
  expect(unauth.isError).toBe(true);
  expect(unauth.structuredContent.error.code).toBe("unauthenticated");
 });
 it("protects the actual entrypoint registrations including echo",async()=>{
  vi.stubEnv("ILWIR_MCP_EXCLUSIVE_CLIENT_IDS","approved-exclusive");
  for(const name of ["echo","omni_discover_capabilities","admin_set_product_payment_rails"]){
   const tool=mcp.tools.find(t=>t.name===name)!;
   const result=await (tool.handler as any)({text:"probe"},ctx({aud:"authenticated"},"unapproved"));
   expect(result.isError).toBe(true);
   expect(result.structuredContent.error.code).toBe("resource_binding_required");
  }
 });
});
