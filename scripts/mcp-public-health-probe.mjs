// Public, credential-free OAuth/MCP probe. Does not register clients, acquire tokens,
// refresh grants, or call authorized tools. Never print response bodies or headers.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
const RESOURCE="https://ilwirsports.app/mcp";
const META="https://ilwirsports.app/.well-known/oauth-protected-resource";
const allowedMeta=[META,META+"/mcp"];
const isIssuer=(value)=>typeof value==="string"&&/^https:\/\/[a-z0-9-]+\.supabase\.co\/auth\/v1$/.test(value);
export async function probePublicMcp({issuer,fetcher=fetch,timeoutMs=8000}){
 if(!isIssuer(issuer))throw new Error("Expected canonical public Supabase issuer.");
 const origin=new URL(issuer).origin;
 const checks=[];
 async function run(name,url,init,inspect){
  const started=performance.now();
  let status=null;
  try{
   const res=await fetcher(url,{...init,redirect:"error",signal:AbortSignal.timeout(timeoutMs)});
   status=res.status;
   const detail=await inspect(res);
   checks.push({name,status,ok:detail.ok,code:detail.code,elapsed_ms:Math.round(performance.now()-started)});
  }catch{checks.push({name,status,ok:false,code:"request_or_response_unavailable",elapsed_ms:Math.round(performance.now()-started)});}
 }
 const challenge=(r)=>{
  const h=r.headers.get("www-authenticate")??"";
  const match=/resource_metadata\s*=\s*"([^"]+)"/i.exec(h);
  return {ok:r.status===401&&/^Bearer\b/i.test(h)&&!!match&&allowedMeta.includes(match[1]),
    code:r.status===401&&/^Bearer\b/i.test(h)&&!!match&&allowedMeta.includes(match[1])?"oauth_challenge_present":"oauth_challenge_missing_or_invalid"};
 };
 await run("anonymous_mcp_challenge",RESOURCE,{method:"GET",headers:{accept:"application/json, text/event-stream"}},challenge);
 await run("invalid_token_challenge",RESOURCE,{method:"POST",headers:{authorization:"Bearer invalid-probe-not-a-real-token","content-type":"application/json",accept:"application/json, text/event-stream"},body:JSON.stringify({jsonrpc:"2.0",id:1,method:"initialize",params:{protocolVersion:"2025-06-18",capabilities:{},clientInfo:{name:"ilwir-public-health-probe",version:"1"}}})},challenge);
 await run("protected_resource_metadata",META,{method:"GET"},async r=>{
  const b=await r.json();
  const ok=r.ok&&b.resource===RESOURCE&&Array.isArray(b.authorization_servers)&&b.authorization_servers.length===1&&b.authorization_servers[0]===issuer&&Array.isArray(b.bearer_methods_supported)&&b.bearer_methods_supported.includes("header");
  return {ok,code:ok?"canonical_resource_advertised":"resource_metadata_mismatch"};
 });
 await run("authorization_server_metadata",origin+"/.well-known/oauth-authorization-server/auth/v1",{method:"GET"},async r=>{
  const b=await r.json();
  const ok=r.ok&&b.issuer===issuer&&b.authorization_endpoint===issuer+"/oauth/authorize"&&b.token_endpoint===issuer+"/oauth/token"&&Array.isArray(b.grant_types_supported)&&b.grant_types_supported.includes("authorization_code")&&b.grant_types_supported.includes("refresh_token")&&Array.isArray(b.code_challenge_methods_supported)&&b.code_challenge_methods_supported.includes("S256");
  return {ok,code:ok?"authorization_code_refresh_pkce_advertised":"authorization_metadata_incomplete_or_mismatched"};
 });
 await run("issuer_jwks",issuer+"/.well-known/jwks.json",{method:"GET"},async r=>{
  const b=await r.json();const ok=r.ok&&Array.isArray(b.keys)&&b.keys.some(k=>k&&typeof k.kid==="string"&&["EC","RSA","OKP"].includes(k.kty));
  return {ok,code:ok?"public_signing_keys_present":"signing_keys_unavailable"};
 });
 return {schema_version:"1.0.0",checked_at:new Date().toISOString(),resource:RESOURCE,scope:"PUBLIC_DISCOVERY_ONLY",authenticated_echo:"NOT_TESTED",refresh_exchange:"NOT_TESTED",checks,ok:checks.every(c=>c.ok)};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  const manifest=JSON.parse(readFileSync(new URL("../.lovable/mcp/manifest.json",import.meta.url),"utf8"));
  const result=await probePublicMcp({issuer:manifest.auth.issuer});
  console.log(JSON.stringify(result,null,2));if(!result.ok)process.exitCode=1;
 }catch{console.error(JSON.stringify({error:"public_probe_unavailable"}));process.exitCode=1;}
}