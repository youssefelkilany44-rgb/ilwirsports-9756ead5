import {test} from "node:test";
import assert from "node:assert/strict";
import {probePublicMcp} from "./mcp-public-health-probe.mjs";
const issuer="https://example.supabase.co/auth/v1";
const resource="https://ilwirsports.app/mcp";
const metadata="https://ilwirsports.app/.well-known/oauth-protected-resource";
function stub({badMeta=false,badChallenge=false,badAuth=false,fail=false}={}){
 return async (url,init)=>{
  assert.equal(init.redirect,"error");
  assert.ok(init.signal);
  if(url===resource){
   if(init.method==="POST")assert.equal(init.headers.authorization,"Bearer invalid-probe-not-a-real-token");
   return new Response("PRIVATE_BODY",{status:401,headers:{"www-authenticate":badChallenge?"Bearer":'Bearer resource_metadata="'+metadata+'"'}});
  }
  if(url===metadata)return Response.json({resource:badMeta?"https://wrong.invalid/mcp":resource,authorization_servers:[issuer],bearer_methods_supported:["header"],private:"PRIVATE_METADATA"});
  if(url==="https://example.supabase.co/.well-known/oauth-authorization-server/auth/v1"){
   if(fail)throw Error("PRIVATE_ERROR");
   return Response.json({issuer,authorization_endpoint:issuer+"/oauth/authorize",token_endpoint:issuer+"/oauth/token",grant_types_supported:badAuth?["authorization_code"]:["authorization_code","refresh_token"],code_challenge_methods_supported:["S256"]});
  }
  if(url===issuer+"/.well-known/jwks.json")return Response.json({keys:[{kid:"key",kty:"EC",x:"PRIVATE_KEY_MATERIAL"}]});
  throw Error("unexpected URL");
 };
}
test("public-only healthy discovery never claims authenticated or refresh acceptance",async()=>{
 const r=await probePublicMcp({issuer,fetcher:stub()});
 assert.equal(r.ok,true);assert.equal(r.checks.length,5);assert.equal(r.authenticated_echo,"NOT_TESTED");assert.equal(r.refresh_exchange,"NOT_TESTED");
 assert.doesNotMatch(JSON.stringify(r),/PRIVATE_/);
});
test("challenge and exact resource mismatch fail without following advertised URLs",async()=>{
 const r=await probePublicMcp({issuer,fetcher:stub({badMeta:true,badChallenge:true})});
 assert.equal(r.ok,false);assert.equal(r.checks.filter(c=>!c.ok).length,3);
});
test("missing refresh capability or failed metadata request is actionable and redacted",async()=>{
 const a=await probePublicMcp({issuer,fetcher:stub({badAuth:true})});
 assert.equal(a.ok,false);assert.equal(a.checks[3].code,"authorization_metadata_incomplete_or_mismatched");
 const b=await probePublicMcp({issuer,fetcher:stub({fail:true})});
 assert.equal(b.checks[3].code,"request_or_response_unavailable");assert.doesNotMatch(JSON.stringify(b),/PRIVATE_ERROR/);
});
test("rejects arbitrary or non-HTTPS issuer before any network request",async()=>{
 for(const bad of ["http://example.supabase.co/auth/v1","https://example.invalid/auth/v1","https://example.supabase.co/auth/v1?secret=1"]){
  await assert.rejects(probePublicMcp({issuer:bad,fetcher:()=>{throw Error("must not fetch")}}),/canonical public Supabase issuer/);
 }
});