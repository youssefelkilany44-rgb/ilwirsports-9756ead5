import { createFileRoute } from "@tanstack/react-router";

/**
 * Buyer-only stateless MCP transport; cannot call a merchant /mcp handler.
 * No card data or user directory; all checkout completion happens in HitPay UI.
 */
export const Route = createFileRoute("/api/ucp/mcp" as any)({
  server:{handlers:{
    POST:async({request})=>{
      if(Number(request.headers.get("content-length")??0)>32768) {
        return Response.json({jsonrpc:"2.0",id:null,error:{code:-32600,message:"Request too large"}},{status:413});
      }
      let body:unknown;
      try{
        const raw=await request.text();
        if(raw.length>32768)return Response.json({jsonrpc:"2.0",id:null,error:{code:-32600,message:"Request too large"}},{status:413});
        body=JSON.parse(raw);
      }catch{return Response.json({jsonrpc:"2.0",id:null,error:{code:-32700,message:"Invalid JSON"}},{status:400})}
      // Local per-isolate throttle; edge/WAF must enforce a distributed limit.
      const {checkRateLimit}=await import("@/lib/rate-limit.server");
      const claimedIp=request.headers.get("cf-connecting-ip")??"unknown";
      const ip=/^[a-f\d:.]{3,48}$/i.test(claimedIp)?claimedIp:"unknown";
      const read=body && typeof body==="object" && (body as any).method==="tools/list";
      const limit=read?120:40;
      const rate=checkRateLimit("ucp-mcp:"+ip,{limit,windowMs:60_000});
      if(!rate.ok)return Response.json({jsonrpc:"2.0",id:(body as any)?.id??null,
        error:{code:-32000,message:"Shopper agent request rate limited; retry later."}},
        {status:429,headers:{"Retry-After":String(Math.ceil(rate.retryAfterMs/1000))}});
      // UCP clients MUST advertise their profile on every tools/call.
      // This is discovery metadata, never a substitute for signed-in user auth.
      if((body as any)?.method==="tools/call" &&
         typeof (body as any)?.params?.arguments?.meta?.["ucp-agent"]?.profile!=="string"){
        return Response.json({jsonrpc:"2.0",id:(body as any)?.id??null,
          error:{code:-32602,message:"UCP agent profile URI is required for tool calls."}},
          {status:400,headers:{"Cache-Control":"no-store"}});
      }
      const {handleShopperRpc}=await import("@/lib/ucp/customer-mcp.server");
      // An arbitrary user_id in the MCP payload is NEVER an identity.
      // Supabase verifies this bearer on the hosted server before scoped reads.
      const bearer=request.headers.get("authorization");
      let verifiedUserId:string|null=null;
      if(bearer?.startsWith("Bearer ")){
        try{
          const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
          const {data,error}=await supabaseAdmin.auth.getUser(bearer.slice(7));
          if(!error && data.user)verifiedUserId=data.user.id;
        }catch{
          // Fail closed to guest scope, not to an asserted user identity.
        }
      }
      const output=await handleShopperRpc(body,verifiedUserId);
      if(output===null)return new Response(null,{status:202,headers:{"Cache-Control":"no-store"}});
      return Response.json(output,{headers:{
        "Cache-Control":"no-store","X-Content-Type-Options":"nosniff",
        "Access-Control-Expose-Headers":"Mcp-Protocol-Version",
        "Mcp-Protocol-Version":"2025-06-18",
      }});
    },
  }},
});
