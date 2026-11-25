// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { webcrypto } from "node:crypto";
import { defineMcp, defineTool, auth } from "@lovable.dev/mcp-js";
import { createTanStackMcpHandler } from "@lovable.dev/mcp-js/stacks/tanstack";
import { z } from "zod";

/** Isolated SDK transport contract — NOT a hosted Supabase/JWKS E2E test. */
const echo=defineTool({
  name:"omni_test_echo",title:"Echo test",
  description:"Read-only isolated test of the actual Lovable SDK MCP JSON-RPC transport.",
  inputSchema:{text:z.string().min(1)},
  annotations:{readOnlyHint:true,idempotentHint:true,openWorldHint:false},
  handler:({text})=>({content:[{type:"text" as const,text}]}),
});
const server=defineMcp({name:"ilwir-test-transport",title:"ILWIR transport test",
  version:"0.1.5",instructions:"Isolated transport test; do not use to charge money",
  tools:[echo],
});
const route=createTanStackMcpHandler(server,{resourcePath:"/mcp"});
const tokenRoute=createTanStackMcpHandler(defineMcp({
  ...server,
  auth:auth.oauth.issuer({
    issuer:"https://example.supabase.co/auth/v1",
    resource:"https://ilwirsports.app/mcp",
    acceptedAudiences:"authenticated",
    requireOAuthClientClaim:true,
    jwksUri:"https://example.supabase.co/auth/v1/.well-known/jwks.json",
  }),
}),{resourcePath:"/mcp",metadataPath:"/.well-known/oauth-protected-resource"});
function makeRequest(method:string,params?:unknown,id:number|string=1,token?:string){
  return new Request("https://ilwirsports.app/mcp",{
    method:"POST",
    headers:{"content-type":"application/json","accept":"application/json, text/event-stream",
      "mcp-protocol-version":"2025-06-18",...(token?{"authorization":"Bearer "+token}:{})},
    body:JSON.stringify({jsonrpc:"2.0",id,method,...(params?{params}:{})}),
  });
}
async function invoke(method:string,params?:unknown,token?:string){
  const response=await route({request:makeRequest(method,params,1,token)});
  const raw=await response.text();
  return {response,raw};
}
describe("OmniCommerce actual SDK JSON-RPC transport",()=>{
  it("initializes with a declared protocol and returns server capabilities",async()=>{
    const {response,raw}=await invoke("initialize",{
      protocolVersion:"2025-06-18",capabilities:{},clientInfo:{name:"test",version:"1.0.0"},
    });
    expect(response.status).toBe(200);
    expect(raw).toMatch(/protocolVersion|serverInfo/);
  });
  it("lists only registered tools, including input schema",async()=>{
    const {response,raw}=await invoke("tools/list",{});
    expect(response.status).toBe(200);
    expect(raw).toContain("omni_test_echo");
    expect(raw).toContain("inputSchema");
  });
  it("validates and calls actual registered echo handler",async()=>{
    const {response,raw}=await invoke("tools/call",{name:"omni_test_echo",
      arguments:{text:"probe"}});
    expect(response.status).toBe(200);
    expect(raw).toContain("probe");
  });
  it("refuses a tool name not registered in the server",async()=>{
    const {raw}=await invoke("tools/call",{name:"admin_insert",arguments:{}});
    expect(raw).not.toContain("probe");
    expect(raw).toMatch(/not found|unknown|isError|error/i);
  });
  it("rejects unauthenticated invocation on the production-style OAuth gate",async()=>{
    const res=await tokenRoute({request:makeRequest("tools/list",{})});
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toMatch(/Bearer/);
  });
  it("rejects invalid, expired and wrong-audience JWTs with a local signed JWKS",async()=>{
    // Use the runtime's native Web Crypto; no transitive test dependencies.
    const {publicKey,privateKey}=await webcrypto.subtle.generateKey(
      {name:"ECDSA",namedCurve:"P-256"},true,["sign","verify"]);
    const jwk={...(await webcrypto.subtle.exportKey("jwk",publicKey)),alg:"ES256",use:"sig",kid:"omni-local-key"};
    const priorFetch=globalThis.fetch;
    const fetchMock=vi.fn(async(input:RequestInfo|URL,init?:RequestInit)=>{
      const url=typeof input==="string"?input:String(input);
      if(url.includes("/.well-known/jwks.json"))
        return Response.json({keys:[jwk]});
      return priorFetch(input,init);
    });
    vi.stubGlobal("fetch",fetchMock);
    const sign=async(opts:{audience:string;expiry:number;omitClient?:boolean})=>{
      const encode=(value:unknown)=>Buffer.from(JSON.stringify(value),"utf8").toString("base64url");
      const header=encode({alg:"ES256",kid:"omni-local-key",typ:"JWT"});
      const payload=encode({sub:"12345678-1234-4234-8234-123456789012",
        ...(!opts.omitClient?{client_id:"omni-test-client"}:{}),role:"authenticated",
        iss:"https://example.supabase.co/auth/v1",aud:opts.audience,
        iat:Math.floor(Date.now()/1000),exp:opts.expiry});
      const input=header+"."+payload;
      const signature=await webcrypto.subtle.sign({name:"ECDSA",hash:"SHA-256"},
        privateKey,Buffer.from(input,"utf8"));
      return input+"."+Buffer.from(signature).toString("base64url");
    };
    try {
      const invalid=await tokenRoute({request:makeRequest("tools/list",{},2,"not-a-jwt")});
      expect(invalid.status).toBe(401);
      const valid=await tokenRoute({request:makeRequest("tools/list",{},5,
        await sign({audience:"authenticated",expiry:Math.floor(Date.now()/1000)+3600}))});
      expect(valid.status).toBe(200);
      const expired=await tokenRoute({request:makeRequest("tools/list",{},3,
        await sign({audience:"authenticated",expiry:Math.floor(Date.now()/1000)-3600}))});
      expect(expired.status).toBe(401);
      const wrongAudience=await tokenRoute({request:makeRequest("tools/list",{},4,
        await sign({audience:"not-this-resource",expiry:Math.floor(Date.now()/1000)+3600}))});
      expect(wrongAudience.status).toBe(401);
      const missingClient=await tokenRoute({request:makeRequest("tools/list",{},6,
        await sign({audience:"authenticated",expiry:Math.floor(Date.now()/1000)+3600,omitClient:true}))});
      expect(missingClient.status).toBe(401);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
