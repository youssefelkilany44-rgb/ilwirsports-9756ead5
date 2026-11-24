/** R5-03/R5-08: stricter commercial feed policy, not public catalogue policy. */
export function commercialProductExclusion(p:{billing_model?:unknown;price_cents?:unknown;currency?:unknown}):string|null{
 if(p.billing_model==="free"||p.price_cents===0)return "free product excluded from commercial feed";
 if(p.billing_model!==undefined&&p.billing_model!==null&&p.billing_model!=="one_time")return "unsupported commercial billing model";
 if(typeof p.currency!=="string"||! /^[A-Z]{3}$/.test(p.currency))return "unverified currency";
 return null;
}
export function commercialOfferPrice(variant:unknown,packagePrice:unknown,base:unknown):number|null{
 const value=variant??packagePrice??base;
 return typeof value==="number"&&Number.isSafeInteger(value)&&value>0?value:null;
}
export function commercialAvailability(preorder:boolean,available:unknown,availabilityDate?:string):"preorder"|"in_stock"|"out_of_stock"|null{
 if(preorder)return availabilityDate&&Number.isFinite(Date.parse(availabilityDate))?"preorder":null;
 if(typeof available!=="number"||!Number.isSafeInteger(available)||available<0)return null;
 return available>0?"in_stock":"out_of_stock";
}
