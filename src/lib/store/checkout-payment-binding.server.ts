import {supabaseAdmin} from "@/integrations/supabase/client.server";
import {readCheckoutPaymentBinding,hasCheckoutPaymentBinding,type CheckoutPaymentBinding} from "./checkout-payment-binding";
type Rpc=(name:string,args:Record<string,unknown>)=>PromiseLike<{data:unknown;error:unknown}>;
const rpc=(supabaseAdmin as unknown as {rpc:Rpc}).rpc.bind(supabaseAdmin);
export async function syncCheckoutPaymentBinding(orderId:string,actor:string|null,guestToken:string|null){
 const {data,error}=await rpc("sync_store_checkout_live_mode_v1",{p_order_id:orderId,p_actor:actor,p_guest_token:guestToken});
 if(error||!data||typeof data!=="object"||!("order_id" in data)||data.order_id!==orderId)throw Error("checkout_payment_binding_unavailable");
 const binding=readCheckoutPaymentBinding(data);
 if(!hasCheckoutPaymentBinding(binding))throw Error("checkout_payment_binding_unavailable");
 return {payment_mode:binding.expected_mode!,payment_revision:binding.payment_revision!};
}
export async function registerCheckoutReceiptUpload(orderId:string,actor:string|null,guestToken:string|null,path:string,binding:CheckoutPaymentBinding){
 if(!hasCheckoutPaymentBinding(binding))return;
 const {error}=await rpc("register_store_checkout_upload_v1",{p_order_id:orderId,p_actor:actor,p_guest_token:guestToken,p_mode:binding.expected_mode,p_revision:binding.payment_revision,p_path:path});
 if(error)throw Error("Receipt upload unavailable. Refresh payment options and retry.");
}
export function assertExpectedCheckoutMode(mode:unknown,binding:CheckoutPaymentBinding){
 if(hasCheckoutPaymentBinding(binding)&&mode!==binding.expected_mode)throw Error("checkout_payment_binding_changed");
}
