import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { shippingAssignment, shippingAssignmentInput, shippingAssignmentReceipt, type ShippingAssignmentRead } from "./order-operational-shipping";
type DB={from(name:string):any;rpc(name:string,args:Record<string,unknown>):PromiseLike<{data:unknown;error:unknown}>};
const db=supabaseAdmin as unknown as DB;
export async function readOperationalShipping(orderId:string):Promise<ShippingAssignmentRead>{
 try{
  const r=await db.from("store_order_shipping_assignments_v1").select("id,order_id,rate_id,rate_region,rate_label,revision,created_at").eq("order_id",orderId).order("revision",{ascending:false}).limit(1).maybeSingle();
  if(r.error)return {state:"unavailable",assignment:null};
  if(r.data===null)return {state:"ready",assignment:null};
  const parsed=shippingAssignment.safeParse(r.data);
  if(!parsed.success||parsed.data.order_id!==orderId)return {state:"unavailable",assignment:null};
  return {state:"ready",assignment:parsed.data};
 }catch{return {state:"unavailable",assignment:null};}
}
export async function writeOperationalShipping(actor:string,raw:unknown){
 const input=shippingAssignmentInput.parse(raw);
 const r=await db.rpc("assign_order_operational_shipping_v1",{p_actor:actor,p_order:input.order_id,p_rate:input.shipping_rate_id,p_expected:input.expected_id,p_operation:input.operation_id});
 if(r.error)throw new Error("Shipping choice was not confirmed. Refresh the order and reconcile before editing again.");
 const receipt=shippingAssignmentReceipt.parse(r.data);
 if(receipt.id!==input.operation_id||receipt.order_id!==input.order_id||receipt.rate_id!==input.shipping_rate_id)throw new Error("Shipping receipt could not be verified.");
 return receipt;
}
