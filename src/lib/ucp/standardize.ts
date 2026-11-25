/**
 * UCP 2026-08-25 input/output adapter. Business state stays inside
 * customer-mcp.server and ILWIR's existing quote/HitPay services.
 * Extra idempotency/optimistic revision metadata remains explicit.
 */
import { z } from "zod";
import { SHOPPER_TOOLS, UCP_VERSION } from "./customer-mcp.server";

const UUID=z.string().uuid();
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
const metaFor=(...required:string[])=>({...meta,required:["ucp-agent",...required]});
const uuid={type:"string",format:"uuid"};
const standardLines={type:"array",minItems:1,maxItems:20,items:object({
  item:object({id:uuid},["id"]),
  quantity:{type:"integer",minimum:1,maximum:20},
},["item","quantity"])};
const standardCart=object({
  line_items:standardLines,
  context:object({address_country:{type:"string",minLength:2,maxLength:80}}),
},["line_items"]);
const standardInputs:Record<string,Record<string,unknown>>={
  create_cart:object({meta:metaFor("idempotency-key"),cart:standardCart},["meta","cart"]),
  get_cart:object({meta,id:uuid},["meta","id"]),
  update_cart:object({meta:metaFor("ilwir-version"),id:uuid,cart:standardCart},["meta","id","cart"]),
  cancel_cart:object({meta,id:uuid},["meta","id"]),
  create_checkout:object({meta,checkout:object({cart_id:uuid},["cart_id"])},["meta","checkout"]),
  get_checkout:object({meta,id:uuid},["meta","id"]),
  get_order:object({meta,id:uuid},["meta","id"]),
};
export const UCP_PUBLIC_TOOLS=SHOPPER_TOOLS.map((tool)=>{
  const input=tool.inputSchema as {properties:Record<string,unknown>;required:string[]};
  return {...tool,inputSchema:standardInputs[tool.name]??{
    ...input,properties:{...input.properties,meta},required:[...new Set([...input.required,"meta"])],
  }};
});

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
    if(a.id)return {cart_id:UUID.parse(a.id),cart_token:UUID.parse(a.id)};
  }
  if(name==="update_cart"&&a.cart){
    const id=UUID.parse(a.id);
    return {...rows(a.cart),cart_id:id,cart_token:id,
      revision:z.number().int().positive().parse(a.meta?.["ilwir-version"])};
  }
  if(name==="create_checkout"&&a.checkout?.cart_id){
    const id=UUID.parse(a.checkout.cart_id);
    return {checkout:{cart_id:id,cart_token:id}};
  }
  if(name==="get_checkout"&&a.id){
    const id=UUID.parse(a.id);return {checkout:{cart_id:id,cart_token:id}};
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
export function projectUcpToolResponse(name:string,raw:Record<string,any>){
  const version={version:UCP_VERSION};
  if(["create_cart","get_cart","update_cart"].includes(name)&&raw.cart){
    const c=raw.cart;
    return {
      ucp:version,id:c.id,version:c.version,
      line_items:c.line_items.map((line:any)=>({
        item:{id:line.variant_id},quantity:line.quantity,
      })),
      context:{address_country:c.shipping_country},
      currency:c.quote?.currency??"MYR",
      totals:totals(c.quote),
      expires_at:c.expires_at,
      continue_url:"https://ilwirsports.app/store",
    };
  }
  if(name==="cancel_cart"&&raw.id){
    return {ucp:version,id:raw.id,status:"cancelled",line_items:[],currency:"MYR",totals:[]};
  }
  if(["create_checkout","get_checkout"].includes(name)&&raw.checkout){
    const c=raw.checkout;
    return {ucp:version,id:c.id,status:"requires_escalation",
      currency:c.quote?.currency??"MYR",totals:totals(c.quote),
      continue_url:c.continue_url,payment_handler:"hosted_hitpay",
      messages:[{type:"info",code:"buyer_handoff",content:c.note}]};
  }
  if(name==="get_order"&&raw.order){
    return {ucp:version,...raw.order};
  }
  return raw;
}
