import {checkoutPaymentBindingSchema} from "./checkout-payment-binding";
import { z } from "zod";
import { CommerceLineRequestSchema } from "@/lib/commerce-line-request";

export const ShippingSchema = z.object({
  creation_request_id: z.string().uuid(),
  expected_quote_hash: z.string().regex(/^[a-f0-9]{64}$/),
  shipping_name: z.string().trim().min(2).max(120),
  shipping_phone: z.string().trim().min(6).max(30),
  shipping_address: z.string().trim().max(500).optional().nullable(),
  shipping_city: z.string().trim().max(120).optional().nullable(),
  shipping_postcode: z.string().trim().max(20).optional().nullable(),
  shipping_country: z.string().trim().max(80).optional().nullable(),
  checkout_currency: z.string().trim().regex(/^[A-Za-z]{3}$/).optional().nullable(),
  notes: z.string().max(500).optional().nullable(),
  reward_code: z.string().trim().min(2).max(40).optional().nullable(),
  selected_gift_variant_id: z.string().uuid().nullable().optional(),
});

export type MemberCheckoutCreationRequest=z.infer<typeof ShippingSchema>;

export const GuestCheckoutLineSchema = CommerceLineRequestSchema.extend({ quantity: z.number().int().min(1).max(20) });

export const GuestOrderSchema = z.object({
  creation_request_id:z.string().uuid(),
  creation_secret:z.string().regex(/^[a-f0-9]{64}$/),
  expected_quote_hash: z.string().regex(/^[a-f0-9]{64}$/),
  email: z.string().trim().toLowerCase().email().max(200),
  shipping_name: z.string().trim().min(2).max(120),
  shipping_phone: z.string().trim().min(6).max(30),
  shipping_address: z.string().trim().max(500),
  shipping_city: z.string().trim().max(120),
  shipping_postcode: z.string().trim().max(20),
  shipping_country: z.string().trim().min(2).max(80).default("Malaysia"),
  checkout_currency: z.string().trim().regex(/^[A-Za-z]{3}$/).optional().nullable(),
  notes: z.string().max(500).optional().nullable(),
  reward_code: z.string().trim().min(2).max(40).optional().nullable(),
  selected_gift_variant_id: z.string().uuid().nullable().optional(),
  items: z.array(GuestCheckoutLineSchema).min(1).max(20),
});

export type GuestCheckoutCreationRequest=z.infer<typeof GuestOrderSchema>;

// Old bundles cannot prove the exact original request. Reject before touching
// a cart, order, receipt RPC or provider; refreshing is not a legacy bypass.
export const CHECKOUT_CLIENT_UPDATE_REQUIRED="CHECKOUT_CLIENT_UPDATE_REQUIRED: Refresh checkout to recover your original order. Do not start a new checkout.";
function record(value:unknown):value is Record<string,unknown>{
 return value!==null&&typeof value==="object"&&!Array.isArray(value);
}
function requireCreationIdentity(value:unknown,guest:boolean){
 if(record(value)&&(!("creation_request_id" in value)||(guest&&!("creation_secret" in value))))throw Error(CHECKOUT_CLIENT_UPDATE_REQUIRED);
}
function requireExactBody(value:unknown,guest:boolean){
 if(record(value)){
   if(!("checkout_request" in value))throw Error(CHECKOUT_CLIENT_UPDATE_REQUIRED);
   requireCreationIdentity(value.checkout_request,guest);
 }
}
const memberReplaySchema=z.object({order_id:z.string().uuid(),checkout_request:ShippingSchema.strict()}).strict();
const guestReplaySchema=z.object({order_id:z.string().uuid(),checkout_request:GuestOrderSchema.strict()}).strict();
const guestPaymentSchema=guestReplaySchema.extend({guest_token:z.string().uuid(),...checkoutPaymentBindingSchema}).strict();
const memberPaymentSchema=memberReplaySchema.extend(checkoutPaymentBindingSchema).strict();
export function parseMemberCheckoutPayment(value:unknown){requireExactBody(value,false);return memberPaymentSchema.parse(value);}
export function parseMemberCheckoutCreation(value:unknown){requireCreationIdentity(value,false);return ShippingSchema.parse(value);}
export function parseGuestCheckoutCreation(value:unknown){requireCreationIdentity(value,true);return GuestOrderSchema.parse(value);}
export function parseMemberCheckoutReplay(value:unknown){requireExactBody(value,false);return memberReplaySchema.parse(value);}
export function parseGuestCheckoutReplay(value:unknown){requireExactBody(value,true);return guestReplaySchema.parse(value);}
export function parseGuestCheckoutPayment(value:unknown){requireExactBody(value,true);return guestPaymentSchema.parse(value);}
