/** Preserve SDK challenge, streaming and CORS headers; never cache a merchant response.
 * Correlation and recovery metadata are server-generated, not caller-controlled.
 * Do not read or buffer the body here: SSE and OAuth responses stay intact.
 */
import { getRequestDiagnosticId } from "@/lib/worker-request-context.server";
const ID_HEADER="x-ilwir-mcp-request-id";
const RECOVERY_HEADER="x-ilwir-mcp-recovery";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function recoveryFor(status:number):string|null {
  if(status===401)return "refresh_or_authorize";
  if(status===403)return "check_permission_or_resource";
  if(status===429)return "respect_retry_after";
  if(status>=500)return "check_status_before_retry";
  return null;
}
export function privateMerchantResponse(response:Response):Response{
  const headers=new Headers(response.headers);
  headers.set("cache-control","no-store");
  const vary=(headers.get("vary")??"").split(",").map(v=>v.trim()).filter(Boolean);
  if(!vary.some(v=>v.toLowerCase()==="authorization"||v==="*"))vary.push("Authorization");
  headers.set("vary",vary.join(", "));
  const current=headers.get(ID_HEADER);
  const requestId = getRequestDiagnosticId();
  if (requestId) headers.set(ID_HEADER, requestId);
  else if (!current || !UUID.test(current)) headers.set(ID_HEADER, crypto.randomUUID());
  const recovery=recoveryFor(response.status);
  if(recovery)headers.set(RECOVERY_HEADER,recovery);
  else headers.delete(RECOVERY_HEADER);
  const exposed=(headers.get("access-control-expose-headers")??"").split(",").map(v=>v.trim()).filter(Boolean);
  for(const name of ["WWW-Authenticate",ID_HEADER,RECOVERY_HEADER]){
    if(!exposed.some(v=>v.toLowerCase()===name.toLowerCase()))exposed.push(name);
  }
  headers.set("access-control-expose-headers",exposed.join(", "));
  return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
}
const hints:Readonly<Record<string,string>>=Object.freeze({
  resource_binding_required:"Use an OAuth grant for the canonical ILWIR merchant resource. Ask the administrator to verify this client's registration; refreshing alone may not fix a mismatched resource. Never use a token for another resource.",
  principal_unavailable:"The authenticated role lookup could not complete. Retry a read-only check after service recovery; do not infer permissions or retry a mutation blindly.",
  merchant_transport_unavailable:"The merchant transport could not complete. Retry initialization or a read-only health check. For a write, inspect its authoritative receipt before retrying.",
});
export function merchantFailure(status:number,code:string):Response{
  const request_id = getRequestDiagnosticId() ?? crypto.randomUUID();
  const hint=Object.hasOwn(hints,code)?hints[code]:"Inspect the canonical connection and operation status before retrying.";
  return privateMerchantResponse(Response.json({error:code,request_id,hint},{status,
    headers:{"access-control-allow-origin":"*","access-control-expose-headers":"WWW-Authenticate",[ID_HEADER]:request_id}}));
}
/** Log only a server-generated ID, HTTP status and a fixed recovery category.
 * No token, actor, client ID, request URL, query, or body is retained.
 */
export function reportMerchantFailure(response:Response):void {
  if(response.status<400)return;
  console.warn("[ilwir-mcp] request_failed",{
    request_id:response.headers.get(ID_HEADER),status:response.status,
    recovery:response.headers.get(RECOVERY_HEADER)??"inspect_protocol_response",
  });
}
