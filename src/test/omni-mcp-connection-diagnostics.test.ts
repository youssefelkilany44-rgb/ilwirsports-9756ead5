// @vitest-environment node
import { describe,expect,it,vi } from "vitest";
import { merchantFailure,privateMerchantResponse,reportMerchantFailure } from "@/lib/mcp/merchant-response";
describe("Round5 merchant connection diagnostics",()=>{
 it("preserves real OAuth challenge and response body without replacing the 401",async()=>{
  const challenge='Bearer resource_metadata="https://ilwirsports.app/.well-known/oauth-protected-resource", error="invalid_token"';
  const r=privateMerchantResponse(Response.json({error:"unauthorized"},{status:401,headers:{"www-authenticate":challenge,"access-control-expose-headers":"Mcp-Session-Id"}}));
  expect(r.status).toBe(401);expect(r.headers.get("www-authenticate")).toBe(challenge);
  expect(r.headers.get("x-ilwir-mcp-recovery")).toBe("refresh_or_authorize");
  expect(r.headers.get("access-control-expose-headers")).toContain("Mcp-Session-Id");
  expect(r.headers.get("access-control-expose-headers")).toContain("x-ilwir-mcp-request-id");
  expect(await r.json()).toEqual({error:"unauthorized"});
 });
 it("correlates binding failure body/header; preserves status and id across wrappers",async()=>{
  const r=privateMerchantResponse(merchantFailure(403,"resource_binding_required"));
  const payload=await r.json();
  expect(r.status).toBe(403);expect(payload.request_id).toBe(r.headers.get("x-ilwir-mcp-request-id"));
  expect(payload.hint).toContain("refreshing alone may not fix");
  expect(r.headers.get("x-ilwir-mcp-recovery")).toBe("check_permission_or_resource");
  expect(r.headers.get("cache-control")).toBe("no-store");
 });
 it("never advises blind write retries after an outage",async()=>{
  const r=merchantFailure(503,"principal_unavailable");
  expect(r.headers.get("x-ilwir-mcp-recovery")).toBe("check_status_before_retry");
  expect((await r.json()).hint).toContain("do not infer permissions or retry a mutation blindly");
 });
 it("does not consume or alter streaming transport bytes",async()=>{
  const stream=new ReadableStream({start(c){c.enqueue(new TextEncoder().encode("data: test\n\n"));c.close();}});
  const r=privateMerchantResponse(new Response(stream,{headers:{"content-type":"text/event-stream"}}));
  expect(r.headers.get("x-ilwir-mcp-recovery")).toBeNull();expect(await r.text()).toBe("data: test\n\n");
 });
 it("logs only redacted correlation and status, not payload or secret headers",()=>{
  const log=vi.spyOn(console,"warn").mockImplementation(()=>{});
  try{
   const r=privateMerchantResponse(new Response("PRIVATE_BODY",{status:503,headers:{"authorization":"Bearer PRIVATE_TOKEN"}}));
   reportMerchantFailure(r);
   const message=JSON.stringify(log.mock.calls);
   expect(message).toContain(r.headers.get("x-ilwir-mcp-request-id"));expect(message).not.toMatch(/PRIVATE_BODY|PRIVATE_TOKEN/);
  }finally{log.mockRestore();}
 });
});