/** Preserve SDK challenge, streaming and CORS headers; never cache a merchant response. */
export function privateMerchantResponse(response:Response):Response{
  const headers=new Headers(response.headers);
  headers.set("cache-control","no-store");
  const vary=(headers.get("vary")??"").split(",").map(v=>v.trim()).filter(Boolean);
  if(!vary.some(v=>v.toLowerCase()==="authorization"||v==="*"))vary.push("Authorization");
  headers.set("vary",vary.join(", "));
  return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
}
export function merchantFailure(status:number,code:string):Response{
  return privateMerchantResponse(Response.json({error:code,request_id:crypto.randomUUID()},{status,
    headers:{"access-control-allow-origin":"*","access-control-expose-headers":"WWW-Authenticate"}}));
}
