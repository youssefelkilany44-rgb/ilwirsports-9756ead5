import {z} from "zod";
export const checkoutPaymentBindingSchema={expected_mode:z.enum(["sandbox","live"]).optional(),payment_revision:z.number().int().min(0).max(1).optional()};
export type CheckoutPaymentBinding={expected_mode?:"sandbox"|"live";payment_revision?:number};
export function readCheckoutPaymentBinding(value:unknown):CheckoutPaymentBinding {
 const r=value as {payment_mode?:unknown;payment_revision?:unknown}|null;
 if(r?.payment_mode===undefined&&r?.payment_revision===undefined)return {};
 if((r?.payment_mode!=="sandbox"&&r?.payment_mode!=="live")||(r.payment_revision!==0&&r.payment_revision!==1))throw Error("checkout_payment_binding_invalid");
 return {expected_mode:r.payment_mode,payment_revision:r.payment_revision};
}
export function hasCheckoutPaymentBinding(b:CheckoutPaymentBinding):boolean {
 if(b.expected_mode===undefined&&b.payment_revision===undefined)return false;
 if((b.expected_mode!=="sandbox"&&b.expected_mode!=="live")||(b.payment_revision!==0&&b.payment_revision!==1))throw Error("checkout_payment_binding_invalid");
 return true;
}
