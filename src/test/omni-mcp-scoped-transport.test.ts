// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { webcrypto } from "node:crypto";
import { auth, defineMcp, defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { createTanStackMcpHandler } from "@lovable.dev/mcp-js/stacks/tanstack";
import { readFileSync } from "node:fs";
import { privateMerchantResponse } from "@/lib/mcp/merchant-response";
import { normalizeMcpToolErrorResponse } from "@/lib/mcp/_protocol-errors";
import { buildOmniRegistry, omniRegisteredSnapshot } from "@/lib/mcp/domains/registry";
import { createOmniScopedTransport } from "@/lib/mcp/domains/scoped-transport.server";
import type { OmniVerifiedPrincipal } from "@/lib/mcp/domains/principal.server";
const RESOURCE="https://ilwirsports.app/mcp",ISSUER="https://example.supabase.co/auth/v1";
const CUSTOMER="11111111-1111-4111-8111-111111111111";
const MANAGER="22222222-2222-4222-8222-222222222222";
const HOST="33333333-3333-4333-8333-333333333333";
const ADMIN="44444444-4444-4444-8444-444444444444";
const OUTAGE="55555555-5555-4555-8555-555555555555";
const DUAL="66666666-6666-4666-8666-666666666666";
const MALFORMED="77777777-7777-4777-8777-777777777777";
let key:CryptoKeyPair;
let jwk:Record<string,unknown>;
beforeAll(async()=>{
  key=await webcrypto.subtle.generateKey({name:"ECDSA",namedCurve:"P-256"},true,["sign","verify"]) as unknown as CryptoKeyPair;
  jwk={...(await webcrypto.subtle.exportKey("jwk",key.publicKey as any)),alg:"ES256",use:"sig",kid:"omni-scope-key"};
  vi.stubGlobal("fetch",vi.fn(async(input:RequestInfo|URL)=>{
    const url=typeof input==="string"?input:String(input);
    if(url===ISSUER+"/.well-known/jwks.json")return Response.json({keys:[jwk]});
    throw new Error("No external network in scoped transport test");
  }));
});
afterAll(()=>vi.unstubAllGlobals());
async function token(sub:string,extra:Record<string,unknown>={}){
  const enc=(x:unknown)=>Buffer.from(JSON.stringify(x)).toString("base64url");
  const input=enc({alg:"ES256",typ:"JWT",kid:"omni-scope-key"})+"."+enc({
    sub,iss:ISSUER,aud:"authenticated",client_id:"exclusive-ilwir-test",
    iat:Math.floor(Date.now()/1000),exp:Math.floor(Date.now()/1000)+1200,...extra});
  const sig=await webcrypto.subtle.sign({name:"ECDSA",hash:"SHA-256"},key.privateKey as any,Buffer.from(input));
  return input+"."+Buffer.from(sig).toString("base64url");
}
const ran=vi.fn();
const tools=["echo","get_my_profile","admin_select","store_list_orders","host_get_roster"].map(name=>defineTool({
  name,title:name,description:"Isolated role test "+name,inputSchema:{text:z.string().optional()},
  annotations:{readOnlyHint:true},
  handler:(_input,ctx)=>{ran(name,ctx.getUserId());return {content:[{type:"text" as const,text:name}]};}
}));
const server=defineMcp({name:"scope-test",title:"Scope test",version:"1.0.0",instructions:"Admin-only internal instructions",metrics:false,
  auth:auth.oauth.issuer({issuer:ISSUER,resource:RESOURCE,acceptedAudiences:["authenticated",RESOURCE],requireOAuthClientClaim:true,jwksUri:ISSUER+"/.well-known/jwks.json"}),tools});
const resolver=vi.fn(async(ctx:any,full:boolean):Promise<OmniVerifiedPrincipal>=>{
  const sub=ctx.getUserId();
  if(sub===OUTAGE&&full)throw new Error("role outage");
  if(sub===MALFORMED&&full)return {authenticated:true,staffRole:null,staffRoles:null,isHost:false} as unknown as OmniVerifiedPrincipal;
  const roles=full&&sub===ADMIN?["admin"]:full&&sub===MANAGER?["store_manager"]:full&&sub===DUAL?["store_manager","tournament_manager"]:[];
  return {authenticated:true,staffRole:roles[0]??null,staffRoles:roles,isHost:full&&sub===HOST};
});
const route=createOmniScopedTransport(server,buildOmniRegistry(tools),{
  resolve:resolver,binding:{resource:RESOURCE,exclusiveClients:["exclusive-ilwir-test"]},
  options:{resourcePath:"/mcp",metadataPath:"/.well-known/oauth-protected-resource"}
});
function req(method:string,url:string,access?:string,body?:unknown){
  return new Request(url,{method,headers:{"content-type":"application/json","accept":"application/json, text/event-stream",
    ...(access?{authorization:"Bearer "+access}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});
}
const rpc=(method:string,params:unknown={})=>({jsonrpc:"2.0",id:1,method,params});
async function call(access:string|undefined,method:string,params:unknown={}){
  return route.mcp({request:req("POST",RESOURCE,access,rpc(method,params))});
}
async function json(response:Response){
  const raw=await response.text();
  return JSON.parse(raw.startsWith("event:")||raw.startsWith("data:")?raw.split("\n").find(x=>x.startsWith("data:"))!.slice(5).trim():raw);
}
describe("actual SDK role-filtered MCP and companion transports",()=>{
  it("serves guidance only to a signed resource-bound admin with no-store headers",async()=>{
    const url="https://ilwirsports.app/.mcp/merchant-guidance.md";
    for(const sub of [CUSTOMER,MANAGER,HOST,DUAL]){
      const r=await route.guidance({request:req("GET",url,await token(sub))});
      expect(r.status).toBe(403);
      expect(await r.text()).not.toContain("Authorized merchant agent guidance");
      expect(r.headers.get("cache-control")).toBe("no-store");
    }
    const missing=await route.guidance({request:req("GET",url)});
    expect(missing.status).toBe(401);
    expect(missing.headers.get("www-authenticate")).toBeTruthy();
    const expired=await route.guidance({request:req("GET",url,await token(ADMIN,{exp:1}))});
    expect(expired.status).toBe(401);
    const other=await route.guidance({request:req("GET",url,await token(ADMIN,{resource:"https://other.example/mcp"}))});
    expect(other.status).toBe(401);
    expect(other.headers.get("www-authenticate")).toBe(
      'Bearer realm="mcp", resource_metadata="https://ilwirsports.app/.well-known/oauth-protected-resource", error="invalid_token"',
    );
    const unavailable=await route.guidance({request:req("GET",url,await token(OUTAGE))});
    expect(unavailable.status).toBe(503);
    const t=await token(ADMIN);
    const allowed=await route.guidance({request:req("GET",url,t)});
    expect(allowed.status).toBe(200);
    expect(allowed.headers.get("content-type")).toContain("text/markdown");
    expect(allowed.headers.get("cache-control")).toBe("no-store");
    expect(allowed.headers.get("vary")?.toLowerCase()).toContain("authorization");
    expect(await allowed.text()).toContain("Authorized merchant agent guidance");
    const head=await route.guidance({request:req("HEAD",url,t)});
    expect(head.status).toBe(200);
    expect(await head.text()).toBe("");
    const post=await route.guidance({request:req("POST",url,t,{})});
    expect(post.status).toBe(405);
    expect(await post.text()).toBe("");
    const preflight=await route.guidance({request:req("OPTIONS",url)});
    expect(await preflight.text()).not.toContain("Authorized merchant agent guidance");
  });
  it("calls the actual contact tool via SDK with its published schema, default masking and structured failure",async()=>{
    const contact=(await import("@/lib/mcp/tools/get-my-account-contact-status")).default;
    const backend=await import("@/lib/mcp/tools/_admin");
    const stub=vi.spyOn(backend,"supabaseForUser");
    try{
      stub.mockReturnValue({rpc:vi.fn(async()=>({data:[{phone:"+60123456789",phone_verified_at:null}],error:null}))} as any);
      const actualServer=defineMcp({name:"contact-contract",title:"Contact contract",version:"1.0.0",instructions:"Contact",metrics:false,
        auth:auth.oauth.issuer({issuer:ISSUER,resource:RESOURCE,acceptedAudiences:["authenticated",RESOURCE],requireOAuthClientClaim:true,jwksUri:ISSUER+"/.well-known/jwks.json"}),tools:[contact]});
      const actualRoute=createOmniScopedTransport(actualServer,buildOmniRegistry([contact]),{
        resolve:resolver,binding:{resource:RESOURCE,exclusiveClients:["exclusive-ilwir-test"]},
        options:{resourcePath:"/mcp",metadataPath:"/.well-known/oauth-protected-resource"}
      });
      const t=await token(CUSTOMER);
      const listing=await json(await actualRoute.mcp({request:req("POST",RESOURCE,t,rpc("tools/list"))}));
      expect(listing.result.tools[0].outputSchema.properties.phone).toBeDefined();
      const r=await json(await actualRoute.mcp({request:req("POST",RESOURCE,t,rpc("tools/call",{name:contact.name,arguments:{}}))}));
      expect(r.result.structuredContent.phone).toMatchObject({present:true,verified:false});
      expect(JSON.stringify(r)).not.toContain("+60123456789");
      stub.mockReturnValue({rpc:vi.fn(async()=>({data:null,error:{message:"PRIVATE_DB"}}))} as any);
      const failed=await json(await actualRoute.mcp({request:req("POST",RESOURCE,t,rpc("tools/call",{name:contact.name,arguments:{}}))}));
      expect(failed.result.isError).toBe(true);
      expect(failed.result.structuredContent.error.code).toBe("profile_read_failed");
      expect(JSON.stringify(failed)).not.toContain("PRIVATE_DB");
    }finally{stub.mockRestore();}
  });
  it("publishes and invokes the actual named health contract via signed SDK transport",async()=>{
    const health=(await import("@/lib/mcp/tools/get-mcp-health")).default;
    const principal=await import("@/lib/mcp/domains/principal.server");
    const stub=vi.spyOn(principal,"resolveVerifiedPrincipal").mockImplementation(resolver);
    try{
      const actualServer=defineMcp({name:"health-contract",title:"Health",version:"1.0.0",instructions:"Health",metrics:false,auth:server.auth,tools:[health]});
      const actualRoute=createOmniScopedTransport(actualServer,buildOmniRegistry([health]),{
        resolve:resolver,binding:{resource:RESOURCE,exclusiveClients:["exclusive-ilwir-test"]},
        options:{resourcePath:"/mcp",metadataPath:"/.well-known/oauth-protected-resource"}
      });
      const t=await token(CUSTOMER);
      const listing=await json(await actualRoute.mcp({request:req("POST",RESOURCE,t,rpc("tools/list"))}));
      expect(listing.result.tools[0].outputSchema.properties.result).toBeDefined();
      const r=await json(await actualRoute.mcp({request:req("POST",RESOURCE,t,rpc("tools/call",{name:health.name,arguments:{}}))}));
      expect(r.result.structuredContent.result).toMatchObject({connectivity:"this_invocation_only",other_connector_health:"not_tested",refresh_revocation:"not_tested",staff_roles:[]});
      expect(JSON.stringify(r)).not.toContain(CUSTOMER);
      stub.mockRejectedValueOnce(new Error("PRIVATE_DB"));
      const failure=await json(await actualRoute.mcp({request:req("POST",RESOURCE,t,rpc("tools/call",{name:health.name,arguments:{}}))}));
      expect(failure.result.structuredContent.error.code).toBe("backend_unavailable");
      expect(JSON.stringify(failure)).not.toContain("PRIVATE_DB");
    }finally{stub.mockRestore();}
  });
  it("calls the actual typed import observation through signed SDK and blocks customers before service access",async()=>{
    const tool=(await import("@/lib/mcp/tools/store-get-import-status")).default;
    const backend=await import("@/lib/mcp/tools/_admin");
    const guard=vi.spyOn(backend,"requireAdmin").mockImplementation(async ctx=>ctx.getUserId()===ADMIN?{ok:true,userId:ADMIN}:{ok:false,code:"forbidden",error:"Denied"});
    const id="12345678-1234-4123-8123-123456789abc";
    const query={select:vi.fn().mockReturnThis(),eq:vi.fn().mockReturnThis(),maybeSingle:vi.fn(async()=>({data:{id,slug:"fixture",status:"archived",is_active:false,metadata:{import:{provider:"generic",fetched_at:"2026-11-24T10:00:00.123456Z",source_url:"PRIVATE_URL"}}},error:null}))};
    const db=vi.spyOn(backend,"supabaseServiceRole").mockReturnValue({from:vi.fn(()=>query)} as any);
    try{
      const actualServer=defineMcp({name:"import-contract",title:"Import",version:"1.0.0",instructions:"Import",metrics:false,auth:server.auth,tools:[tool]});
      const actualRoute=createOmniScopedTransport(actualServer,buildOmniRegistry([tool]),{resolve:resolver,binding:{resource:RESOURCE,exclusiveClients:["exclusive-ilwir-test"]},options:{resourcePath:"/mcp",metadataPath:"/.well-known/oauth-protected-resource"}});
      const denied=await json(await actualRoute.mcp({request:req("POST",RESOURCE,await token(CUSTOMER),rpc("tools/call",{name:tool.name,arguments:{request_id:id}}))}));
      expect(JSON.stringify(denied)).toMatch(/error|not found/i);expect(db).not.toHaveBeenCalled();
      const t=await token(ADMIN);
      const listing=await json(await actualRoute.mcp({request:req("POST",RESOURCE,t,rpc("tools/list"))}));
      expect(listing.result.tools[0].outputSchema.properties.extraction).toBeDefined();
      const r=await json(await actualRoute.mcp({request:req("POST",RESOURCE,t,rpc("tools/call",{name:tool.name,arguments:{request_id:id}}))}));
      expect(r.result.structuredContent).toMatchObject({request_id:id,status:"archived",published:false,publication_verified:false,extraction:{fetched_at:"2026-11-24T10:00:00.123456Z"}});
      expect(JSON.stringify(r)).not.toContain("PRIVATE_URL");
      expect(query.eq).toHaveBeenCalledWith("id",id);
    }finally{db.mockRestore();guard.mockRestore();}
  });
  it("filters raw tools/list for each verified principal and never advertises probe",async()=>{
    const names=async(sub:string)=>{
      const r=await call(await token(sub),"tools/list");
      expect(r.status).toBe(200);
      return (await json(r)).result.tools.map((t:any)=>t.name).sort();
    };
    expect(await names(CUSTOMER)).toEqual(["echo","get_my_profile"]);
    expect(await names(MANAGER)).toEqual(["echo","get_my_profile","store_list_orders"]);
    expect(await names(HOST)).toEqual(["echo","get_my_profile","host_get_roster"]);
    expect(await names(ADMIN)).toEqual(["admin_select","echo","get_my_profile","host_get_roster","store_list_orders"]);
  });
  it("known hidden tool name cannot invoke handler; actual eligible call can",async()=>{
    ran.mockClear();
    const denied=await call(await token(CUSTOMER),"tools/call",{name:"admin_select",arguments:{}});
    expect(JSON.stringify(await json(denied))).toMatch(/error|not found/i);
    expect(ran).not.toHaveBeenCalled();
    const ok=await call(await token(MANAGER),"tools/call",{name:"store_list_orders",arguments:{}});
    expect((await json(ok)).result.content[0].text).toBe("store_list_orders");
    expect(ran).toHaveBeenCalledWith("store_list_orders",MANAGER);
  });
  it("does not allow the private probe as a raw or REST invocation",async()=>{
    const t=await token(ADMIN);
    const p=await call(t,"tools/call",{name:"omni_internal_verified_principal",arguments:{}});
    expect(JSON.stringify(await json(p))).toMatch(/error|not found/i);
    const q=await route.invoke({request:req("POST","https://ilwirsports.app/.mcp/invoke-tool/omni_internal_verified_principal",t,{}),params:{tool:"omni_internal_verified_principal"}});
    expect(q.status).toBe(404);
  });
  it("rejects cross-resource and unrelated client tokens even with signed broad audience",async()=>{
    for(const access of [await token(CUSTOMER,{resource:"https://other.example/mcp"}),await token(CUSTOMER,{client_id:"other-client"}),
      await token(CUSTOMER,{aud:["authenticated","https://other.example/mcp"]}),
      await token(CUSTOMER,{aud:["authenticated",RESOURCE,"https://other.example/mcp"]}),
      await token(CUSTOMER,{resource:[RESOURCE,"https://other.example/mcp"]})]){
      const res = await call(access, "tools/list");
      expect(res.status).toBe(401);
      expect(res.headers.get("www-authenticate")).toBe(
        'Bearer realm="mcp", resource_metadata="https://ilwirsports.app/.well-known/oauth-protected-resource", error="invalid_token"',
      );
    }
    expect((await call(await token(CUSTOMER,{client_id:"other-client",resource:RESOURCE}),"tools/list")).status).toBe(200);
    expect((await call(await token(CUSTOMER,{client_id:"other-client",aud:RESOURCE}),"tools/list")).status).toBe(200);
  });
  it("propagates SDK 401 for absent, expired or wrong issuer token",async()=>{
    for(const access of [undefined,await token(CUSTOMER,{exp:1}),await token(CUSTOMER,{iss:"https://other.example"})]){
      const res=await call(access,"tools/list");expect(res.status).toBe(401);
      expect(res.headers.get("www-authenticate")).toMatch(/Bearer/i);
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(res.headers.get("vary")).toMatch(/Authorization/i);
    }
  });
  it("keeps public Echo database-role independent and reports full-scope outage safely",async()=>{
    const t=await token(OUTAGE);
    const echo=await call(t,"tools/call",{name:"echo",arguments:{}});
    expect((await json(echo)).result.content[0].text).toBe("echo");
    const list=await call(t,"tools/list");
    expect(list.status).toBe(503);expect(await json(list)).toMatchObject({error:"principal_unavailable"});
  });
  it("applies the same filters to REST list and direct invocation",async()=>{
    const t=await token(CUSTOMER);
    const list=await route.list({request:req("GET","https://ilwirsports.app/.mcp/list-tools",t)});
    expect(list.status).toBe(200);
    const raw=await list.text();expect(raw).toContain("get_my_profile");expect(raw).not.toContain("admin_select");
    const blocked=await route.invoke({request:req("POST","https://ilwirsports.app/.mcp/invoke-tool/admin_select",t,{}),params:{tool:"admin_select"}});
    expect(blocked.status).toBe(404);
  });
  it("rejects unbound clients on HEAD and preserves CORS preflight",async()=>{
    const t=await token(CUSTOMER,{client_id:"other-client"});
    const denied=await route.list({request:req("HEAD","https://ilwirsports.app/.mcp/list-tools",t)});
    expect(denied.status).toBe(401);
    expect(denied.headers.get("www-authenticate")).toBe(
      'Bearer realm="mcp", resource_metadata="https://ilwirsports.app/.well-known/oauth-protected-resource", error="invalid_token"',
    );
    expect(denied.headers.get("cache-control")).toBe("no-store");
    const allowed=await route.list({request:req("HEAD","https://ilwirsports.app/.mcp/list-tools",await token(CUSTOMER))});
    expect(allowed.status).toBe(200);
    expect(await allowed.text()).toBe("");
    const preflight=await route.list({request:req("OPTIONS","https://ilwirsports.app/.mcp/list-tools")});
    expect(preflight.ok).toBe(true);
    expect(await preflight.text()).not.toContain("admin_select");
  });
  it("finalizes escaped exceptions without leaking details",async()=>{
    const r=await call(await token(MALFORMED),"tools/list");
    expect(r.status).toBe(503);
    expect(await r.json()).toMatchObject({error:"merchant_transport_unavailable"});
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(r.headers.get("vary")).toMatch(/authorization/i);
  });
  it("preserves private headers after protocol validation normalization",async()=>{
    const request=req("POST",RESOURCE);
    const result={jsonrpc:"2.0",id:1,result:{isError:true,content:[{type:"text",text:"MCP error -32602: Input validation error: Invalid arguments for tool echo: bad"}]}};
    const normalized=privateMerchantResponse(await normalizeMcpToolErrorResponse(request,Response.json(result,{headers:{"vary":"Origin","access-control-allow-origin":"*"}})));
    expect(await normalized.text()).toContain("[invalid_input]");
    expect(normalized.headers.get("cache-control")).toBe("no-store");
    expect(normalized.headers.get("vary")).toContain("Origin");
    expect(normalized.headers.get("vary")).toContain("Authorization");
  });
  it("real full registry signed role listings exactly match independent expected manifest subsets",async()=>{
    const {default:actual}=await import("@/lib/mcp/index");
    const {LEGACY_POLICIES}=await import("@/lib/mcp/domains/legacy-policies");
    const full=defineMcp({...actual,auth:server.auth,metrics:false});
    const scoped = createOmniScopedTransport(full, omniRegisteredSnapshot(), {
      resolve:resolver,binding:{resource:RESOURCE,exclusiveClients:["exclusive-ilwir-test"]},options:{resourcePath:"/mcp",metadataPath:"/.well-known/oauth-protected-resource"}
    });
    const baseline=await json(await createTanStackMcpHandler(full,{resourcePath:"/mcp",metadataPath:"/.well-known/oauth-protected-resource"})({request:req("POST",RESOURCE,await token(ADMIN),rpc("tools/list"))}));
    const manifest=JSON.parse(readFileSync(".lovable/mcp/manifest.json","utf8"));
    for(const [sub,roles] of [[CUSTOMER,["anonymous","customer"]],[HOST,["anonymous","customer","host"]],[MANAGER,["anonymous","customer","store_manager"]],[DUAL,["anonymous","customer","store_manager","tournament_manager"]],[ADMIN,["anonymous","customer","admin"]]] as const){
      const allowed=new Set([...LEGACY_POLICIES].filter(([,p])=>p.audience.some(a=>(roles as readonly string[]).includes(a))).map(([n])=>n));
      // Independent expected policy for the newly composed Agent05 tool.
      if (
        (roles as readonly string[]).some((role) =>
          ["store_manager", "admin", "super_admin"].includes(role),
        )
      )
        allowed.add("store_get_release_status");
      const access=await token(sub);
      const rest=await scoped.list({request:req("GET","https://ilwirsports.app/.mcp/list-tools",access)});
      expect(rest.status).toBe(200);
      expect((await rest.json()).tools).toEqual(manifest.mcp.tools.filter((t:{name:string})=>allowed.has(t.name)));
      const raw=await scoped.mcp({request:req("POST",RESOURCE,access,rpc("tools/list"))});
      expect(raw.status).toBe(200);
      expect((await json(raw)).result.tools).toEqual(baseline.result.tools.filter((t:{name:string})=>allowed.has(t.name)));
    }
  }, 90000); // Full 200-tool signed listings across five roles.
  it("concurrent different principals do not share tool sets",async()=>{
    const [a,b]=await Promise.all([call(await token(CUSTOMER),"tools/list"),call(await token(ADMIN),"tools/list")]);
    expect(JSON.stringify(await json(a))).not.toContain("admin_select");
    expect(JSON.stringify(await json(b))).toContain("admin_select");
  });
});
