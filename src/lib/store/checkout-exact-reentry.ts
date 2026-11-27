import type {CommerceLineRequest} from "@/lib/commerce-line-request";
import type {MemberCheckoutCreationRequest,GuestCheckoutCreationRequest} from "@/lib/store/checkout-request-contract";
import type {StoredCheckoutCreation} from "@/lib/store/checkout-creation-identity";
export type CheckoutReentryFields={digital:boolean;email:string;name:string;phone:string;address:string;city:string;postcode:string;country:string;notes:string;reward:string;gift:string};
export function memberReentryRequest(saved:StoredCheckoutCreation,f:CheckoutReentryFields):MemberCheckoutCreationRequest {
 return {creation_request_id:saved.creation_request_id,expected_quote_hash:saved.quote_hash,
   shipping_name:f.name,shipping_phone:f.phone,notes:f.notes,reward_code:f.reward.trim()||null,
   selected_gift_variant_id:f.gift.trim()||null,
   ...(f.digital?{}:{shipping_address:f.address,shipping_city:f.city,shipping_postcode:f.postcode,shipping_country:f.country})};
}
/** This builder is shared by initial storefront submit and exact reload
 * replay. Preserve the original sentinel, item order, customization and
 * explicit nulls; server schemas perform the same normalization on both. */
export function guestOriginalInput(quoteHash:string,f:CheckoutReentryFields,items:CommerceLineRequest[]) {
 return {expected_quote_hash:quoteHash,email:f.email,shipping_name:f.name,shipping_phone:f.phone,
   notes:f.notes||null,reward_code:f.reward.trim()||null,selected_gift_variant_id:f.gift.trim()||null,items,
   ...(f.digital?{shipping_address:"Digital \u2014 no shipping",shipping_city:"\u2014",shipping_postcode:"00000",shipping_country:f.country||"MY"}:
   {shipping_address:f.address,shipping_city:f.city,shipping_postcode:f.postcode,shipping_country:f.country})};
}
export function guestReentryRequest(saved:StoredCheckoutCreation,f:CheckoutReentryFields,items:CommerceLineRequest[]):GuestCheckoutCreationRequest {
 if(!saved.creation_secret||!items.length)throw Error("Restore the original guest basket before retrying");
 return {creation_request_id:saved.creation_request_id,creation_secret:saved.creation_secret,...guestOriginalInput(saved.quote_hash,f,items)};
}
/** Original request stays memory-only; clone/freeze before any await. */
export function freezeCheckoutRequest<T>(value:T):T {
 if(Array.isArray(value))return Object.freeze(value.map(x=>freezeCheckoutRequest(x))) as T;
 if(value!==null&&typeof value==="object")return Object.freeze(Object.fromEntries(Object.entries(value).map(([k,v])=>[k,freezeCheckoutRequest(v)]))) as T;
 return value;
}
export function matchesOriginalCheckoutRequest(saved:StoredCheckoutCreation,request:{creation_request_id:string;creation_secret?:string;expected_quote_hash:string}|null):boolean {
 return !!request&&request.creation_request_id===saved.creation_request_id&&request.creation_secret===saved.creation_secret&&request.expected_quote_hash===saved.quote_hash;
}
