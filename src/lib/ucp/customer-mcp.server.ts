/** Shopper-only MCP; no merchant imports. All quotes use the canonical ILWIR engine. */
import { createHash, createHmac, randomUUID } from "node:crypto";
import { z } from "zod";
import { isUnexpired, shopperCheckoutOrigin } from "./request-boundary";

export const UCP_VERSION = "2026-08-25";
const ORIGIN = "https://ilwirsports.app";
const line = z.object({ variant_id: z.string().uuid(), quantity:z.number().int().min(1).max(20) }).strict();
const lines = z.array(line).min(1).max(20).refine(
  xs => new Set(xs.map(x=>x.variant_id)).size === xs.length, "duplicate variant");
const tokenPair = z.object({ cart_id:z.string().uuid(),cart_token:z.string().uuid() }).strict();
const createCart = z.object({client_request_id:z.string().uuid(),line_items:lines,shipping_country:z.string().min(2).max(80).default("Malaysia")}).strict();
const updateCart = tokenPair.extend({line_items:lines,revision:z.number().int().positive(),
  shipping_country:z.string().min(2).max(80).default("Malaysia")}).strict();
const CART_COLUMNS = "id,token_hash,revision,lines,status,shipping_country,expires_at";
type Cart = { id:string; token_hash:string;revision:number;lines:Array<z.infer<typeof line>>;
  status:string;shipping_country:string;expires_at:string };
export class ShopperError extends Error {constructor(public code:string,message:string){super(message)}}
const fail=(code:string,message:string):never => {throw new ShopperError(code,message)};
const hash=(value:string)=>createHash("sha256").update(value).digest("hex");
/** Stable bearer on retries. New row IDs are independent of this secret. Legacy
 * token-as-ID rows remain readable only with their original token until expiry. */
function deriveToken(requestId:string) {
  const secret=process.env.UCP_CART_TOKEN_SECRET;
  if(!secret || secret.length<32)throw new ShopperError("cart_configuration_unavailable","The hosted shopping cart is not configured.");
  const h=createHmac("sha256",secret).update("ilwir-ucp-cart:v1:"+requestId).digest("hex");
  return h.slice(0,8)+"-"+h.slice(8,12)+"-4"+h.slice(13,16)+"-a"+h.slice(17,20)+"-"+h.slice(20,32);
}
const wrap=(body:Record<string,unknown>)=>({ucp:{version:UCP_VERSION},...body});
async function admin(){const {supabaseAdmin}=await import("@/integrations/supabase/client.server");return supabaseAdmin as any}
async function publicStore(){const {getPublicStoreClient}=await import("@/lib/store-public-client.server");return getPublicStoreClient()}
async function priced(items:Cart["lines"],country:string){
  try{
    const {resolveCommerceQuote}=await import("@/lib/commerce-quote.server");
    return await resolveCommerceQuote(await admin(),{items,shipping_country:country,reward_code:null},null);
  }catch {return fail("quote_unavailable","Current quote, product or stock unavailable. Recheck the cart.")}
}
function verifiedCart(value:unknown):Cart {
  if(!value||typeof value!=="object")return fail("cart_store_unavailable","Stored cart evidence unavailable.");
  const c=value as Cart;
  if(!isUnexpired(c.expires_at))return fail("cart_expired","Cart expired or expiry could not be verified.");
  if(!z.string().uuid().safeParse(c.id).success || typeof c.token_hash!=="string" || !/^[a-f0-9]{64}$/.test(c.token_hash) ||
     !Number.isSafeInteger(c.revision)||c.revision<1||c.revision>10000|| !["active","cancelled"].includes(c.status)||
     !lines.safeParse(c.lines).success||typeof c.shipping_country!=="string"||c.shipping_country.length<2||c.shipping_country.length>80)
    return fail("cart_store_unavailable","Stored cart evidence unavailable.");
  return c;
}
async function readCart(identity:z.infer<typeof tokenPair>):Promise<Cart>{
  const {data,error}=await (await admin()).from("ucp_agent_carts").select(CART_COLUMNS)
    .eq("id",identity.cart_id).eq("token_hash",hash(identity.cart_token)).maybeSingle();
  if(error)fail("cart_store_unavailable","Cart service unavailable; inspect state before retrying.");
  if(!data||data.id!==identity.cart_id||data.token_hash!==hash(identity.cart_token))fail("cart_not_found","Cart/token not found.");
  return verifiedCart(data);
}
async function currentCartQuote(cart:Cart){
  if(!isUnexpired(cart.expires_at))fail("cart_expired","Cart expired or expiry could not be verified.");
  const quote=cart.status==="active"?await priced(cart.lines,cart.shipping_country):null;
  if(!isUnexpired(cart.expires_at))fail("cart_expired","Cart expired during quote verification.");
  return quote;
}
const cartView=(cart:Cart,quote:unknown)=>({id:cart.id,version:cart.revision,
  status:cart.status,line_items:cart.lines,shipping_country:cart.shipping_country,
  expires_at:cart.expires_at,quote});
async function catalog(filters:{query?:string;ids?:string[];slug?:string;limit:number}){
  const client=await publicStore();
  const {PUBLIC_PRODUCTS_VIEW,readPublicProductRows,hydratePublicProductChildren}=
    await import("@/lib/store-public-catalogue.server");
  const rows=await readPublicProductRows<any>((cols)=>{
    let q=client.from(PUBLIC_PRODUCTS_VIEW).select(cols).limit(filters.limit).order("created_at",{ascending:false});
    if(filters.query)q=q.ilike("title","%"+filters.query.replace(/[%_]/g,"")+"%");
    if(filters.ids)q=q.in("id",filters.ids);
    if(filters.slug)q=q.eq("slug",filters.slug);
    return q;
  });
  return hydratePublicProductChildren(client,rows);
}
function productView(p:any){
  return {id:p.id,slug:p.slug,title:p.title,description:p.description,
    url:ORIGIN+"/product/"+encodeURIComponent(p.slug),currency:p.currency,
    price_cents:p.price_cents,
    images:(p.product_images??[]).slice(0,12).map((i:any)=>({url:i.url,alt:i.alt??""})),
    variants:(p.product_variants??[]).slice(0,30).map((v:any)=>({
      id:v.id,sku:v.sku,size:v.size,color:v.color,price_cents:v.price_cents??p.price_cents,
      currency:p.currency,available:typeof v.available==="number"?v.available>0:null,
    })),
    note:"Guest cart and checkout revalidate server-side price, product access and stock. Account-linked benefits require sign-in."};
}
const obj=(props:Record<string,unknown>,required:string[]=[])=>({
  type:"object",properties:props,required,additionalProperties:false});
const uuid={type:"string",format:"uuid"};
const credentials={cart_id:uuid,cart_token:uuid};
const lineItems={type:"array",minItems:1,maxItems:20,items:obj({
  variant_id:uuid,quantity:{type:"integer",minimum:1,maximum:20}},["variant_id","quantity"])};
export const SHOPPER_TOOLS=[
 {name:"search_catalog",description:"Public ILWIR product search",inputSchema:obj({catalog:obj({
   query:{type:"string",minLength:1,maxLength:80},pagination:obj({limit:{type:"integer",minimum:1,maximum:20}})},["query"])},["catalog"])},
 {name:"lookup_catalog",description:"Batch public product lookup",inputSchema:obj({catalog:obj({
   ids:{type:"array",items:uuid,minItems:1,maxItems:10}},["ids"])},["catalog"])},
 {name:"get_product",description:"Public product details",inputSchema:obj({catalog:obj({
   id:{type:"string",minLength:1,maxLength:120}},["id"])},["catalog"])},
 {name:"create_cart",description:"Create private opaque-token guest cart and authoritative quote",inputSchema:obj({
   client_request_id:uuid,line_items:lineItems,shipping_country:{type:"string",maxLength:80}},["client_request_id","line_items"])},
 {name:"get_cart",description:"Get private cart with fresh quote",inputSchema:obj(credentials,["cart_id","cart_token"])},
 {name:"update_cart",description:"Full PUT replacement with revision CAS",inputSchema:obj({
   ...credentials,revision:{type:"integer",minimum:1},line_items:lineItems,shipping_country:{type:"string",maxLength:80},
 },["cart_id","cart_token","revision","line_items"])},
 {name:"cancel_cart",description:"Cancel token-bound cart idempotently",inputSchema:obj(credentials,["cart_id","cart_token"])},
 {name:"create_checkout",description:"Buyer-operated HitPay checkout escalation; never collects cards",inputSchema:obj({
   checkout:obj(credentials,["cart_id","cart_token"])},["checkout"])},
 {name:"get_checkout",description:"Refresh hosted checkout handoff quote",inputSchema:obj({
   checkout:obj(credentials,["cart_id","cart_token"])},["checkout"])},
 {name:"get_order",description:"Read exact guest receipt token only",inputSchema:obj({
   order_id:uuid,receipt_token:uuid},["order_id","receipt_token"])},
 {name:"search_orders",description:"Signed-in buyer orders only; never lists other accounts",inputSchema:obj({
   limit:{type:"integer",minimum:1,maximum:20}},[])},
 {name:"get_my_benefits",description:"Signed-in buyer's own product benefits and eligible reward unlocks",inputSchema:obj({},[])},
 {name:"ask_business",description:"Ground policy answer in public source links",inputSchema:obj({
   ask:obj({query:{type:"string",minLength:1,maxLength:300}},["query"])},["ask"])},
];
export async function callShopperTool(name:string,raw:unknown,viewerId:string|null=null,requestUrl?:string){
  const a=raw && typeof raw==="object" && !Array.isArray(raw)?raw as Record<string,unknown>:{};
  if(name==="search_catalog"){
    const {query,pagination}=z.object({query:z.string().min(1).max(80),
      pagination:z.object({limit:z.number().int().min(1).max(20).default(10)}).default({limit:10})}).parse(a.catalog);
    const rows=await catalog({query,limit:pagination.limit});
    return wrap({products:rows.map(productView),count:rows.length});
  }
  if(name==="lookup_catalog"){
    const {ids}=z.object({ids:z.array(z.string().uuid()).min(1).max(10)}).parse(a.catalog);
    return wrap({products:(await catalog({ids,limit:10})).map(productView)});
  }
  if(name==="get_product"){
    const {id}=z.object({id:z.string().min(1).max(120)}).parse(a.catalog);
    const rows=await catalog(z.string().uuid().safeParse(id).success?{ids:[id],limit:1}:{slug:id,limit:1});
    if(!rows.length)fail("product_not_found","Product is not in public catalog.");
    return wrap({product:productView(rows[0])});
  }
  if(name==="create_cart"){
    const parsed=createCart.parse(a);
    const cart_token=deriveToken(parsed.client_request_id);
    const request_hash=hash(JSON.stringify({lines:parsed.line_items,country:parsed.shipping_country}));
    const sb=await admin();
    const previous=await sb.from("ucp_agent_carts").select(CART_COLUMNS+",request_hash")
      .eq("client_request_id",parsed.client_request_id).maybeSingle();
    if(previous.error)fail("cart_read_failed","Could not verify a previous cart attempt.");
    if(previous.data){
      if(previous.data.request_hash!==request_hash ||
         previous.data.token_hash!==hash(cart_token))
         fail("idempotency_conflict","This request id was already used for a different cart.");
      const existing=verifiedCart(previous.data);
      const quote=await currentCartQuote(existing);
      return wrap({cart:cartView(existing,quote),cart_token,changed:false});
    }
    const quote=await priced(parsed.line_items,parsed.shipping_country);
    const cartId=randomUUID();
    const {data,error}=await sb.from("ucp_agent_carts")
      .insert({id:cartId,client_request_id:parsed.client_request_id,request_hash,token_hash:hash(cart_token),
        lines:parsed.line_items,shipping_country:parsed.shipping_country})
      .select(CART_COLUMNS).single();
    if(error && error.code==="23505"){
      // Concurrent identical create: fetch once, and verify fingerprint before returning.
      const again=await sb.from("ucp_agent_carts").select(CART_COLUMNS+",request_hash")
        .eq("client_request_id",parsed.client_request_id).maybeSingle();
      if(again.error || !again.data || again.data.request_hash!==request_hash ||
         again.data.token_hash!==hash(cart_token))
        fail("idempotency_conflict","Another cart claimed this request id.");
      const existing=verifiedCart(again.data);
      return wrap({cart:cartView(existing,await currentCartQuote(existing)),cart_token,changed:false});
    }
    if(error||!data)fail("cart_create_failed","Could not persist cart; do not assume success.");
    const saved=verifiedCart(data);
    if(saved.id!==cartId||saved.token_hash!==hash(cart_token)||saved.status!=="active"||saved.revision!==1||
       JSON.stringify(lines.parse(saved.lines))!==JSON.stringify(parsed.line_items)||saved.shipping_country!==parsed.shipping_country)
      fail("cart_create_failed","Cart creation receipt could not be verified.");
    return wrap({cart:cartView(saved,quote),cart_token,changed:true});
  }
  if(name==="get_cart"){
    const c=await readCart(tokenPair.parse(a));
    return wrap({cart:cartView(c,await currentCartQuote(c))});
  }
  if(name==="update_cart"){
    const input=updateCart.parse(a),c=await readCart(input);
    if(c.status!=="active")fail("cart_not_active","Cart is not active.");
    if(c.revision!==input.revision)fail("cart_conflict","Get latest cart before retrying.");
    const quote=await priced(input.line_items,input.shipping_country);
    if(!isUnexpired(c.expires_at))fail("cart_expired","Cart expired during quote verification.");
    const {data,error}=await (await admin()).from("ucp_agent_carts")
      .update({lines:input.line_items,shipping_country:input.shipping_country,revision:c.revision+1,
        updated_at:new Date().toISOString()})
      .eq("id",c.id).eq("token_hash",hash(input.cart_token)).eq("revision",c.revision)
      .eq("status","active").gt("expires_at",new Date().toISOString()).select(CART_COLUMNS).maybeSingle();
    if(error)fail("cart_update_failed","Cart write failed; inspect state before retrying.");
    if(!data)fail("cart_conflict","Concurrent modification. Get current cart.");
    const saved=verifiedCart(data);
    if(saved.id!==c.id||saved.token_hash!==hash(input.cart_token)||saved.revision!==c.revision+1||saved.status!=="active"||
       JSON.stringify(lines.parse(saved.lines))!==JSON.stringify(input.line_items)||saved.shipping_country!==input.shipping_country)
      fail("cart_update_failed","Cart update receipt could not be verified.");
    return wrap({cart:cartView(saved,quote)});
  }
  if(name==="cancel_cart"){
    const id=tokenPair.parse(a),c=await readCart(id);
    if(c.status==="cancelled")return wrap({id:c.id,status:"cancelled",changed:false});
    const {data,error}=await (await admin()).from("ucp_agent_carts")
      .update({status:"cancelled",revision:c.revision+1,updated_at:new Date().toISOString()})
      .eq("id",c.id).eq("token_hash",hash(id.cart_token)).eq("revision",c.revision)
      .eq("status","active").gt("expires_at",new Date().toISOString()).select("id").maybeSingle();
    if(error)fail("cart_cancel_failed","Cart cancellation unavailable.");
    if(!data||data.id!==c.id)fail("cart_conflict","Cart changed; check current state.");
    return wrap({id:c.id,status:"cancelled",changed:true});
  }
  if(name==="create_checkout"||name==="get_checkout"){
    const {checkout}=z.object({checkout:tokenPair}).parse(a),c=await readCart(checkout);
    if(c.status!=="active")fail("cart_not_active","Cannot checkout an inactive cart.");
    const origin=shopperCheckoutOrigin(process.env.PUBLIC_APP_ORIGIN,requestUrl);
    if(!origin) return fail("checkout_origin_unavailable","Hosted checkout origin could not be verified.");
    const quote=await currentCartQuote(c);
    const latest=await readCart(checkout);
    if(latest.status!=="active"||latest.revision!==c.revision)
      fail("cart_conflict","Cart changed during quote verification. Get current cart.");
    const url=new URL("/checkout/guest",origin);
    url.searchParams.set("ucp_cart",c.id);
    url.searchParams.set("ucp_token",checkout.cart_token);
    url.searchParams.set("utm_source","ucp_agent");
    return wrap({checkout:{id:c.id,status:"requires_escalation",quote,
      continue_url:url.toString(),payment_provider:"HitPay",
      note:"Buyer must confirm shipping, contact and final quote in ILWIR checkout. No MCP payment capability."}});
  }
  if(name==="get_order"){
    const {order_id,receipt_token}=z.object({
      order_id:z.string().uuid(),receipt_token:z.string().uuid().optional(),
    }).strict().parse(a);
    if(!receipt_token&&!viewerId)fail("authentication_required","Sign in or supply the private guest receipt token.");
    let q=(await admin()).from("orders")
      .select("id,status,payment_mode,total_cents,currency,created_at,guest_expires_at,order_items(quantity,product_title,variant_label,unit_price_cents)")
      .eq("id",order_id);
    if(receipt_token)q=q.eq("guest_token",receipt_token);
    else q=q.eq("user_id",viewerId);
    const {data,error}=await q.maybeSingle();
    if(error)fail("order_unavailable","Order status unavailable.");
    if(!data)fail("order_not_found","Order is unavailable for the authenticated buyer or receipt token.");
    if(receipt_token && data.guest_expires_at!==null && !isUnexpired(data.guest_expires_at))
      fail("order_not_found","The guest receipt token has expired.");
    return wrap({order:{id:data.id,status:data.status,payment_mode:data.payment_mode,
      total_cents:data.total_cents,currency:data.currency,created_at:data.created_at,
      lines:data.order_items??[],note:"Sandbox paid is not captured live merchandise revenue."}});
  }
  if(name==="search_orders"){
    if(!viewerId)fail("authentication_required","Sign in to see your own orders.");
    const {limit}=z.object({limit:z.number().int().min(1).max(20).default(10)}).parse(a);
    const {data,error}=await (await admin()).from("orders")
      .select("id,status,payment_mode,total_cents,currency,created_at")
      .eq("user_id",viewerId).order("created_at",{ascending:false}).limit(limit);
    if(error)fail("orders_unavailable","Your order list is temporarily unavailable.");
    return wrap({orders:data??[],returned:(data??[]).length});
  }
  if(name==="get_my_benefits"){
    if(!viewerId)fail("authentication_required","Sign in to inspect your own benefits.");
    const sb=await admin();
    const [owned,rewards]=await Promise.all([
      sb.from("product_entitlements").select("id,product_id,order_id,status,downloads_used,created_at")
        .eq("user_id",viewerId).order("created_at",{ascending:false}).limit(30),
      sb.from("reward_unlocks").select("id,reward_code,level,percent,label,unlocked_at,expires_at")
        .eq("user_id",viewerId).order("unlocked_at",{ascending:false}).limit(30),
    ]);
    if(owned.error||rewards.error)fail("benefits_unavailable","Your verified benefits are temporarily unavailable.");
    return wrap({product_entitlements:owned.data??[],reward_unlocks:rewards.data??[],
      note:"This is the current authenticated account's ledger only."});
  }
  if(name==="ask_business"){
    z.object({query:z.string().min(1).max(300)}).parse(a.ask);
    return wrap({answer:"For accurate terms consult the published ILWIR FAQ and shipping/returns. No invented delivery or refund promises.",
      sources:[{url:ORIGIN+"/faq",title:"ILWIR FAQ"},
        {url:ORIGIN+"/shipping-returns",title:"Shipping and Returns"}]});
  }
  fail("tool_not_found","This shopper service does not expose that tool.");
}
const Rpc=z.object({jsonrpc:z.literal("2.0"),id:z.union([z.string(),z.number()]).nullable(),
  method:z.string().min(1).max(80),params:z.record(z.string(),z.unknown()).optional()}).passthrough();
function rpcError(id:unknown,code:number,message:string){return {jsonrpc:"2.0",
  id:typeof id==="string"||typeof id==="number"?id:null,error:{code,message}}}
export async function handleShopperRpc(raw:unknown,viewerId:string|null=null,requestUrl?:string){
  const parsed=Rpc.safeParse(raw);if(!parsed.success)return rpcError(null,-32600,"Invalid JSON-RPC request.");
  const {id,method,params}=parsed.data;
  if(method==="initialize")return {jsonrpc:"2.0",id,result:{
    protocolVersion:"2025-06-18",capabilities:{tools:{}},serverInfo:{name:"ILWIR Shopper",version:"0.1.0"}}};
  if(method==="notifications/initialized")return null;
  if(method==="ping")return {jsonrpc:"2.0",id,result:{}};
  if(method==="tools/list"){
    const {UCP_PUBLIC_TOOLS}=await import("./standardize");
    return {jsonrpc:"2.0",id,result:{tools:UCP_PUBLIC_TOOLS}};
  }
  if(method!=="tools/call")return rpcError(id,-32601,"Method not found.");
  const name=params?.name;
  if(typeof name!=="string")return rpcError(id,-32602,"Invalid tool name.");
  if(!SHOPPER_TOOLS.some(t=>t.name===name))return rpcError(id,-32601,"Tool not found.");
  const args=params?.arguments;
  if(args && typeof args==="object"){
    const profile=(args as any).meta?.["ucp-agent"]?.profile;
    if(profile!=null&&(typeof profile!=="string"||
      !/^https:\/\/[a-z0-9.-]+(?:\/[^?#\s]*)?$/i.test(profile)))return rpcError(id,-32602,"Invalid agent profile URL.");
  }
  try{
    const {normalizeUcpToolArgs,projectUcpToolResponse}=await import("./standardize");
    const isStandard=Boolean((args as any)?.meta?.["ucp-agent"]?.profile);
    const normalized=isStandard?normalizeUcpToolArgs(name,args):args;
    const rawResult=await callShopperTool(name,normalized,viewerId,requestUrl);
    if(!rawResult)throw new ShopperError("shopper_unavailable","The shopper operation produced no result.");
    const data=isStandard?projectUcpToolResponse(name,rawResult,normalized,shopperCheckoutOrigin(process.env.PUBLIC_APP_ORIGIN,requestUrl)):rawResult;
    return {jsonrpc:"2.0",id,result:{structuredContent:data,content:[{type:"text",text:JSON.stringify(data)}]}};
  }catch(e){
    const code=e instanceof ShopperError?e.code:e instanceof z.ZodError?"invalid_input":"shopper_unavailable";
    const message=e instanceof ShopperError?e.message:e instanceof z.ZodError?
      "Invalid tool arguments.":"Shopper service unavailable. Check state before retrying.";
    const data=wrap({messages:[{type:"error",code,content:message}]});
    return {jsonrpc:"2.0",id,result:{isError:true,structuredContent:data,content:[{type:"text",text:JSON.stringify(data)}]}};
  }
}
