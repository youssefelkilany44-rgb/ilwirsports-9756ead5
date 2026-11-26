import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { handleShopperRpc, SHOPPER_TOOLS, callShopperTool } from "@/lib/ucp/customer-mcp.server";
import { getIlwirUcpProfile } from "@/lib/ucp/profile";

const s=vi.hoisted(()=>({
  cart:null as any,
  writes:[] as Array<{kind:string,table:string,payload:any}>,
  order:null as any,
  duplicateWinner:null as any,
  onQuote:null as null|(()=>void),
}));
const CART_ID="f42a014a-1735-4909-ad52-07027fa27765";
const REQUEST_ID="45aee521-83b8-41bc-87a0-c45303aa5e64";
const VARIANT_ID="4af926b6-d6ec-4e52-9e68-bc6e5cb29824";
function dbQuery(table:string){
  let action:"read"|"insert"|"update"="read";
  let pending:any=null;
  const filters:Record<string,unknown>={};
  const greater:Record<string,string>={};
  const q:any={};
  for(const method of ["select","eq","gt","order","limit"]){
    q[method]=(...args:any[])=>{
      if(method==="eq")filters[args[0]]=args[1];
      if(method==="gt")greater[args[0]]=args[1];
      return q;
    };
  }
  q.insert=(record:any)=>{action="insert";pending=record;s.writes.push({kind:action,table,payload:record});return q};
  q.update=(record:any)=>{action="update";pending=record;s.writes.push({kind:action,table,payload:record});return q};
  const resolve=async()=>{
    if(table==="ucp_agent_carts"){
      if(action==="read"){
        const row=s.cart;
        if(!row)return {data:null,error:null};
        const matched=Object.entries(filters).every(([k,v])=>row[k]===v);
        return {data:matched?{...row}:null,error:null};
      }
      if(action==="insert"){
        s.cart={id:CART_ID,revision:1,status:"active",expires_at:"2099-01-01T00:00:00Z",...pending};
        if(s.duplicateWinner){s.cart={...s.cart,...s.duplicateWinner};return {data:null,error:{code:"23505"}};}
        return {data:{...s.cart},error:null};
      }
      if(action==="update"){
        if(!s.cart||!Object.entries(filters).every(([k,v])=>s.cart[k]===v)||
          !Object.entries(greater).every(([k,v])=>Date.parse(s.cart[k])>Date.parse(v)))
          return {data:null,error:null};
        s.cart={...s.cart,...pending};
        return {data:{...s.cart},error:null};
      }
    }
    if(table==="orders"){
      const row=s.order;
      const matched=row&&Object.entries(filters).every(([k,v])=>row[k]===v);
      return {data:matched?{...row}:null,error:null};
    }
    return {data:null,error:{code:"42P01"}};
  };
  q.maybeSingle=resolve;
  q.single=resolve;
  return q;
}
vi.mock("@/integrations/supabase/client.server",()=>({
  supabaseAdmin:{from:(table:string)=>dbQuery(table)},
}));
vi.mock("@/lib/commerce-quote.server",()=>({
  resolveCommerceQuote:async (_client:any,request:any,userId:any)=>{
    if(userId!==null)throw Error("Wrong customer scope");
    if(request.items.some((x:any)=>x.quantity>2))throw Error("No stock");
    s.onQuote?.();
    return {quote_hash:"a".repeat(64),currency:"MYR",grand_total_cents:2700,
      shipping_region:"MY",lines:request.items};
  },
}));
vi.mock("@/lib/store-public-client.server",()=>({
  getPublicStoreClient:()=>({from:()=>{
    const q:any={};
    for(const k of ["select","order","limit","ilike","in","eq"])q[k]=()=>q;
    q.then=(done:any)=>Promise.resolve({data:[],error:null}).then(done);
    return q;
  }}),
}));
vi.mock("@/lib/store-public-catalogue.server",()=>({
  PUBLIC_PRODUCTS_VIEW:"store_public_products",
  readPublicProductRows:async(fn:any)=>{
    // Public projection owned by the underlying public view; no admin table.
    const q:any={select:()=>q,order:()=>q,limit:()=>q,ilike:()=>q,in:()=>q,eq:()=>q,
      then:(resolve:any)=>Promise.resolve({data:[{
        id:"79c234db-bdb5-459b-ae75-90117f6ec02b",slug:"public-jersey",title:"Visible ILWIR Jersey",
        description:"A live public product",currency:"MYR",price_cents:2700,
        product_images:[{url:"https://ilwirsports.app/img.jpg",alt:"Jersey"}],
        product_variants:[{id:VARIANT_ID,sku:"VISIBLE",size:"L",available:1,stock:10,reserved:9}],
        metadata:{supplier_secret:"NOT_PUBLIC"},
      }],error:null}).then(resolve)};
    await fn("public columns");
    return [{id:"79c234db-bdb5-459b-ae75-90117f6ec02b",slug:"public-jersey",title:"Visible ILWIR Jersey",
      description:"A live public product",currency:"MYR",price_cents:2700,
      product_images:[{url:"https://ilwirsports.app/img.jpg",alt:"Jersey"}],
      product_variants:[{id:VARIANT_ID,sku:"VISIBLE",size:"L",available:1,stock:10,reserved:9}],
      metadata:{supplier_secret:"NOT_PUBLIC"}}];
  },
  hydratePublicProductChildren:async(_client:any,products:any[])=>products,
}));
const call=(name:string,args:any,requestUrl:string|undefined="https://stage.example/api/ucp/mcp")=>handleShopperRpc({jsonrpc:"2.0",id:1,
  method:"tools/call",params:{name,arguments:args}},null,requestUrl);
const line_items=[{variant_id:VARIANT_ID,quantity:1}];
beforeEach(()=>{
  s.cart=null;s.order=null;s.writes=[];s.duplicateWinner=null;s.onQuote=null;
  vi.stubEnv("UCP_CART_TOKEN_SECRET","spec037-test-only-secret-32-characters-do-not-deploy");
  vi.stubEnv("PUBLIC_APP_ORIGIN","https://stage.example");
});
afterEach(()=>vi.unstubAllEnvs());
describe("Spec 037 isolated customer MCP and UCP discovery",()=>{
  it("advertises the shopper endpoint, not the merchant /mcp or admin capabilities",()=>{
    const p=getIlwirUcpProfile();
    expect(p.ucp.services["dev.ucp.shopping"][0].endpoint).toBe("https://ilwirsports.app/api/ucp/mcp");
    expect(JSON.stringify(p)).not.toContain("service_role");
    expect(JSON.stringify(p)).not.toContain("admin_");
    expect(p.ucp.version).toBe("2026-08-25");
  });
  it("tools/list returns only buyer tools and no direct payment or refund operations",async()=>{
    const out:any=await handleShopperRpc({jsonrpc:"2.0",id:1,method:"tools/list"});
    const names=out.result.tools.map((x:any)=>x.name);
    expect(names).toEqual(SHOPPER_TOOLS.map(x=>x.name));
    for(const forbidden of ["admin_insert","store_refund_order","complete_checkout","store_manage_promo_code","admin_get_store_analytics"])
      expect(names).not.toContain(forbidden);
  });
  it("rejects calls to merchant tools even when the caller guesses the name",async()=>{
    const out:any=await call("store_refund_order",{order_id:CART_ID});
    expect(out.error.code).toBe(-32601);
  });
  it("uses JSON-RPC initialize and rejects malformed/unsupported methods",async()=>{
    expect((await handleShopperRpc({jsonrpc:"2.0",id:1,method:"initialize"}) as any).result.serverInfo.name).toContain("Shopper");
    expect((await handleShopperRpc({jsonrpc:"2.0",id:2,method:"unknown"}) as any).error.code).toBe(-32601);
    expect((await handleShopperRpc({method:"tools/list"}) as any).error.code).toBe(-32600);
  });
  it("returns a redacted public product with exact variant available boolean",async()=>{
    const out:any=await call("get_product",{catalog:{id:"public-jersey"}});
    expect(out.result.structuredContent.product.variants[0].available).toBe(true);
    expect(JSON.stringify(out)).not.toContain("supplier_secret");
    expect(JSON.stringify(out)).not.toContain("reserved");
  });
  it("rejects invalid agent profile URLs before touching commerce backend",async()=>{
    const out:any=await call("create_cart",{line_items,meta:{"ucp-agent":{profile:"http://127.0.0.1/private"}}});
    expect(out.error.code).toBe(-32602);
    expect(s.writes).toHaveLength(0);
  });
  it("requires a deployed deterministic signing secret for carts",async()=>{
    vi.stubEnv("UCP_CART_TOKEN_SECRET","");
    const out:any=await call("create_cart",{client_request_id:REQUEST_ID,line_items});
    expect(out.result.isError).toBe(true);
    expect(out.result.structuredContent.messages[0].code).toBe("cart_configuration_unavailable");
    expect(s.writes).toHaveLength(0);
  });
  it("creates a short-lived cart without storing raw token or payment details",async()=>{
    const out:any=await call("create_cart",{client_request_id:REQUEST_ID,line_items});
    expect(out.result.isError).toBeUndefined();
    const result=out.result.structuredContent;
    expect(result.cart.quote.grand_total_cents).toBe(2700);
    expect(result.cart.status).toBe("active");
    expect(result.cart_token).toMatch(/^[0-9a-f-]{36}$/);
    expect(s.writes).toHaveLength(1);
    expect(s.cart.token_hash).not.toBe(result.cart_token);
    expect(s.cart.id).not.toBe(result.cart_token);
    expect(JSON.stringify(s.writes)).not.toContain(result.cart_token);
    expect(s.cart.token_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(s.cart)).not.toContain("card");
  });
  it("repeating the same create request reuses the cart token and does not write again",async()=>{
    const one:any=await call("create_cart",{client_request_id:REQUEST_ID,line_items});
    const two:any=await call("create_cart",{client_request_id:REQUEST_ID,line_items});
    expect(two.result.structuredContent.cart_token).toBe(one.result.structuredContent.cart_token);
    expect(two.result.structuredContent.changed).toBe(false);
    expect(s.writes).toHaveLength(1);
  });
  it("round-trips an opaque standard handle without treating the storage ID as a bearer",async()=>{
    const meta={"ucp-agent":{profile:"https://agent.example/profile"},"idempotency-key":REQUEST_ID};
    const created:any=await call("create_cart",{meta,cart:{line_items:[{item:{id:VARIANT_ID},quantity:1}]}});
    expect(created.result.structuredContent.continue_url).toBe("https://stage.example/store");
    const handle=created.result.structuredContent.id;
    expect(handle.split(".")).toHaveLength(2);expect(handle.split(".")[0]).toBe(s.cart.id);
    expect(handle.split(".")[1]).not.toBe(s.cart.id);
    const denied:any=await call("get_cart",{meta,id:s.cart.id});
    expect(denied.result.structuredContent.messages[0].code).toBe("cart_not_found");
    const read:any=await call("get_cart",{meta,id:handle});expect(read.result.structuredContent.id).toBe(handle);
    expect(read.result.structuredContent.continue_url).toBe("https://stage.example/store");
    const other:any=await call("get_cart",{meta,id:handle},"https://ilwirsports.app/api/ucp/mcp");
    expect(other.result.structuredContent.continue_url).toBeUndefined();
    const changed:any=await call("update_cart",{meta:{...meta,"ilwir-version":1},id:handle,cart:{line_items:[{item:{id:VARIANT_ID},quantity:2}]}});
    expect(changed.result.structuredContent.id).toBe(handle);expect(changed.result.structuredContent.version).toBe(2);
    const checkout:any=await call("create_checkout",{meta,checkout:{cart_id:handle}});
    expect(checkout.result.structuredContent.id).toBe(handle);
    expect(new URL(checkout.result.structuredContent.continue_url).searchParams.get("ucp_token")).toBe(handle.split(".")[1]);
    const cancelled:any=await call("cancel_cart",{meta,id:handle});expect(cancelled.result.structuredContent.id).toBe(handle);
  });
  it("retains existing legacy handles until their expiry without rewriting them",async()=>{
    const created:any=await call("create_cart",{client_request_id:REQUEST_ID,line_items});
    const token=created.result.structuredContent.cart_token;s.cart.id=token;
    const meta={"ucp-agent":{profile:"https://agent.example/profile"}};
    const read:any=await call("get_cart",{meta,id:token});expect(read.result.structuredContent.id).toBe(token);
    const replay:any=await call("create_cart",{client_request_id:REQUEST_ID,line_items});
    expect(replay.result.structuredContent.cart.id).toBe(token);expect(replay.result.structuredContent.changed).toBe(false);
    expect(s.writes).toHaveLength(1);
  });
  it("refuses use of the same idempotency key for a changed basket",async()=>{
    await call("create_cart",{client_request_id:REQUEST_ID,line_items});
    const out:any=await call("create_cart",{client_request_id:REQUEST_ID,line_items:[{variant_id:VARIANT_ID,quantity:2}]});
    expect(out.result.structuredContent.messages[0].code).toBe("idempotency_conflict");
    expect(s.writes).toHaveLength(1);
  });
  it("cart updates require exact revision and refuse duplicate race",async()=>{
    const created:any=await call("create_cart",{client_request_id:REQUEST_ID,line_items});
    const id={cart_id:created.result.structuredContent.cart.id,cart_token:created.result.structuredContent.cart_token};
    const newCart:any=await call("update_cart",{...id,revision:1,line_items:[{variant_id:VARIANT_ID,quantity:2}]});
    expect(newCart.result.structuredContent.cart.version).toBe(2);
    const retry:any=await call("update_cart",{...id,revision:1,line_items});
    expect(retry.result.structuredContent.messages[0].code).toBe("cart_conflict");
  });
  it("cart cancellation is idempotent, scoped, and cannot checkout",async()=>{
    const created:any=await call("create_cart",{client_request_id:REQUEST_ID,line_items});
    const id={cart_id:created.result.structuredContent.cart.id,cart_token:created.result.structuredContent.cart_token};
    const first:any=await call("cancel_cart",id);
    const retry:any=await call("cancel_cart",id);
    expect(first.result.structuredContent.changed).toBe(true);
    expect(retry.result.structuredContent.changed).toBe(false);
    const checkout:any=await call("create_checkout",{checkout:id});
    expect(checkout.result.structuredContent.messages[0].code).toBe("cart_not_active");
  });
  it("checkout only escalates to ILWIR hosted buyer/HitPay, never issues payment",async()=>{
    const created:any=await call("create_cart",{client_request_id:REQUEST_ID,line_items});
    const id={cart_id:created.result.structuredContent.cart.id,cart_token:created.result.structuredContent.cart_token};
    const checkout:any=await call("create_checkout",{checkout:id});
    const c=checkout.result.structuredContent.checkout;
    expect(c.status).toBe("requires_escalation");
    expect(c.payment_provider).toBe("HitPay");
    expect(new URL(c.continue_url).origin).toBe("https://stage.example");
    expect(c.continue_url).toContain("/checkout/guest?ucp_cart=");
    expect(c.continue_url).not.toContain("stripe");
  });
  it.each(["invalid","2000-01-01T00:00:00Z",null])("refuses expired or unverifiable carts (%s) on read and replay",async(expires_at)=>{
    const created:any=await call("create_cart",{client_request_id:REQUEST_ID,line_items});
    const id={cart_id:created.result.structuredContent.cart.id,cart_token:created.result.structuredContent.cart_token};
    s.cart.expires_at=expires_at;
    for(const out of [await call("get_cart",id),await call("create_cart",{client_request_id:REQUEST_ID,line_items})] as any[]){
      expect(out.result.structuredContent.messages[0].code).toBe("cart_expired");
    }
    expect(s.writes).toHaveLength(1);
  });
  it("quotes the persisted winner rather than the losing create request",async()=>{
    s.duplicateWinner={revision:2,lines:[{variant_id:VARIANT_ID,quantity:2}]};
    const out:any=await call("create_cart",{client_request_id:REQUEST_ID,line_items});
    const c=out.result.structuredContent;
    expect(c.changed).toBe(false);
    expect(c.cart.version).toBe(2);
    expect(c.cart.quote.lines).toEqual(c.cart.line_items);
    expect(c.cart.line_items[0].quantity).toBe(2);
  });
  it("rejects a checkout quote superseded by a concurrent cart update",async()=>{
    const created:any=await call("create_cart",{client_request_id:REQUEST_ID,line_items});
    const id={cart_id:created.result.structuredContent.cart.id,cart_token:created.result.structuredContent.cart_token};
    s.onQuote=()=>{s.cart.revision++};
    const out:any=await call("create_checkout",{checkout:id});
    expect(out.result.structuredContent.messages[0].code).toBe("cart_conflict");
  });
  it("rejects checkout handoffs to a different or unconfigured deployment",async()=>{
    const created:any=await call("create_cart",{client_request_id:REQUEST_ID,line_items});
    const id={cart_id:created.result.structuredContent.cart.id,cart_token:created.result.structuredContent.cart_token};
    const out:any=await call("create_checkout",{checkout:id},"https://ilwirsports.app/api/ucp/mcp");
    expect(out.result.structuredContent.messages[0].code).toBe("checkout_origin_unavailable");
    vi.stubEnv("PUBLIC_APP_ORIGIN","");
    const missing:any=await call("create_checkout",{checkout:id});
    expect(missing.result.structuredContent.messages[0].code).toBe("checkout_origin_unavailable");
  });
  it("rejects malformed guest receipt expiration",async()=>{
    const receipt="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    s.order={id:CART_ID,guest_token:receipt,guest_expires_at:"invalid",status:"paid"};
    const out:any=await call("get_order",{order_id:CART_ID,receipt_token:receipt});
    expect(out.result.structuredContent.messages[0].code).toBe("order_not_found");
  });
  it("requires a scoped receipt token and refuses order enumeration",async()=>{
    s.order={id:CART_ID,guest_token:"123",status:"paid",payment_mode:"sandbox",total_cents:3000,currency:"MYR",order_items:[]};
    const out:any=await call("get_order",{order_id:CART_ID,receipt_token:"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"});
    expect(out.result.structuredContent.messages[0].code).toBe("order_not_found");
  });
  it("rejects order-list and benefits tools without a verified buyer identity",async()=>{
    for(const name of ["search_orders","get_my_benefits"]){
      const out:any=await call(name,{});
      expect(out.result.isError).toBe(true);
      expect(out.result.structuredContent.messages[0].code).toBe("authentication_required");
    }
  });
  it("requires order ownership when no guest token is present",async()=>{
    s.order={id:CART_ID,user_id:"a0000000-0000-4000-8000-000000000000",
      status:"paid",payment_mode:"sandbox",total_cents:3000,currency:"MYR",order_items:[]};
    const other:any=await handleShopperRpc({
      jsonrpc:"2.0",id:2,method:"tools/call",
      params:{name:"get_order",arguments:{order_id:CART_ID}},
    },"b0000000-0000-4000-8000-000000000000");
    expect(other.result.structuredContent.messages[0].code).toBe("order_not_found");
    const owner:any=await handleShopperRpc({
      jsonrpc:"2.0",id:3,method:"tools/call",
      params:{name:"get_order",arguments:{order_id:CART_ID}},
    },"a0000000-0000-4000-8000-000000000000");
    expect(owner.result.structuredContent.order.id).toBe(CART_ID);
  });
  it("expires a guest receipt token even when the submitted UUID is valid",async()=>{
    const receipt="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    s.order={id:CART_ID,guest_token:receipt,guest_expires_at:"2026-01-01T00:00:00Z",
      status:"paid",payment_mode:"sandbox",total_cents:3000,currency:"MYR",order_items:[]};
    const out:any=await call("get_order",{order_id:CART_ID,receipt_token:receipt});
    expect(out.result.structuredContent.messages[0].code).toBe("order_not_found");
  });
});
