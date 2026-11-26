/**
 * UCP 2026-08-25 input/output adapter. Business state stays inside
 * customer-mcp.server and ILWIR's existing quote/HitPay services.
 * Extra idempotency/optimistic revision metadata remains explicit.
 */
import { z } from "zod";
import { SHOPPER_TOOLS, UCP_VERSION } from "./customer-mcp.server";

const UUID=z.string().uuid();
// Standard UCP IDs are opaque strings. A compound handle carries the row ID
// and bearer independently; the bare row ID is not a new-cart credential.
const CartHandle=z.string().max(73).transform(value=>value.split(".")).pipe(z.array(UUID).min(1).max(2));
function cartCredentials(value:unknown){
  const [id,token]=CartHandle.parse(value);
  return {cart_id:id,cart_token:token??id};
}
function privateHandle(id:unknown,token:unknown):string {
  const row=UUID.parse(id),bearer=UUID.parse(token);
  return row===bearer?row:row+"."+bearer;
}
const UcpItem=z.object({
  item:z.object({id:UUID}).passthrough(),
  quantity:z.number().int().min(1).max(20),
}).passthrough();
const CartEnvelope=z.object({
  line_items:z.array(UcpItem).min(1).max(20),
  context:z.object({address_country:z.string().min(2).max(80).optional()}).passthrough().optional(),
}).passthrough();
const object=(properties:Record<string,unknown>,required:string[]=[])=>({
  type:"object",properties,required,additionalProperties:true,
});
const meta={
  type:"object",properties:{
    "ucp-agent":object({profile:{type:"string",format:"uri"}},["profile"]),
    "idempotency-key":{type:"string",format:"uuid"},
    "ilwir-version":{type:"integer",minimum:1},
    "ilwir-receipt-token":{type:"string",format:"uuid"},
  },required:["ucp-agent"],
};
const standardLines={type:"array",minItems:1,maxItems:20,items:object({
  item:object({id:{type:"string"}},["id"]),
  quantity:{type:"integer",minimum:1,maximum:20},
},["item","quantity"])};
const standardCart=object({
  line_items:standardLines,
  context:object({address_country:{type:"string"}}),
},["line_items"]);
const standardInputs:Record<string,Record<string,unknown>>={
  create_cart:object({meta,cart:standardCart},["meta","cart"]),
  get_cart:object({meta,id:{type:"string"}},["meta","id"]),
  update_cart:object({meta,id:{type:"string"},cart:standardCart},["meta","id","cart"]),
  cancel_cart:object({meta,id:{type:"string"}},["meta","id"]),
  create_checkout:object({meta,checkout:object({cart_id:{type:"string"}},["cart_id"])},["meta","checkout"]),
  get_checkout:object({meta,id:{type:"string"}},["meta","id"]),
  get_order:object({meta,id:{type:"string"}},["meta","id"]),
};
export const UCP_PUBLIC_TOOLS=SHOPPER_TOOLS.map((tool)=>({
  ...tool,inputSchema:standardInputs[tool.name]??tool.inputSchema,
}));

function rows(value:unknown){
  const input=CartEnvelope.parse(value);
  return {
    line_items:input.line_items.map(l=>({variant_id:l.item.id,quantity:l.quantity})),
    shipping_country:input.context?.address_country??"Malaysia",
  };
}
function obj(raw:unknown):Record<string,any>{
  return raw&&typeof raw==="object"&&!Array.isArray(raw)?raw as Record<string,any>:{};
}
export function normalizeUcpToolArgs(name:string,raw:unknown){
  const a=obj(raw);
  if(name==="create_cart" && a.cart){
    const requestId=UUID.parse(a.meta?.["idempotency-key"]);
    return {...rows(a.cart),client_request_id:requestId};
  }
  if(name==="get_cart"||name==="cancel_cart"){
    if(a.id)return cartCredentials(a.id);
  }
  if(name==="update_cart"&&a.cart){
    return {...rows(a.cart),...cartCredentials(a.id),
      revision:z.number().int().positive().parse(a.meta?.["ilwir-version"])};
  }
  if(name==="create_checkout"&&a.checkout?.cart_id){
    return {checkout:cartCredentials(a.checkout.cart_id)};
  }
  if(name==="get_checkout"&&a.id){
    return {checkout:cartCredentials(a.id)};
  }
  if(name==="get_order"&&a.id){
    return {order_id:UUID.parse(a.id),
      ...(a.meta?.["ilwir-receipt-token"]?{receipt_token:UUID.parse(a.meta["ilwir-receipt-token"])}:{})};
  }
  return a;
}
function totals(quote:any){
  return Number.isSafeInteger(quote?.grand_total_cents)
    ? [{type:"total",amount:quote.grand_total_cents}] : [];
}
export function projectUcpToolResponse(name:string,raw:Record<string,any>,normalized:unknown={},origin:string|null=null){
  const input=obj(normalized);
  const version={version:UCP_VERSION};
  if(["create_cart","get_cart","update_cart"].includes(name)&&raw.cart){
    const c=raw.cart;
    return {
      ucp:version,id:privateHandle(c.id,raw.cart_token??input.cart_token),version:c.version,status:c.status,
      line_items:c.line_items.map((line:any)=>({
        item:{id:line.variant_id},quantity:line.quantity,
      })),
      context:{address_country:c.shipping_country},
      currency:c.quote?.currency??"MYR",
      totals:totals(c.quote),
      expires_at:c.expires_at,
      ...(origin?{continue_url:origin+"/store"}:{}),
    };
  }
  if(name==="cancel_cart"&&raw.id){
    return {ucp:version,id:privateHandle(raw.id,input.cart_token),status:"cancelled",line_items:[],totals:[]};
  }
  if(["create_checkout","get_checkout"].includes(name)&&raw.checkout){
    const c=raw.checkout;
    return {ucp:version,id:privateHandle(c.id,input.checkout?.cart_token),status:"requires_escalation",
      currency:c.quote?.currency??"MYR",totals:totals(c.quote),
      continue_url:c.continue_url,payment_handler:"hosted_hitpay",
      messages:[{type:"info",code:"buyer_handoff",content:c.note}]};
  }
  if(name==="get_order"&&raw.order){
    return {ucp:version,...raw.order};
  }
  return raw;
}
