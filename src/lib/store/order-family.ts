/** R5-01/02: classify from persisted source bindings, not labels, notes or current catalog. */
export const ORDER_FAMILIES=["product_order","free_claim","flex_league","team_league","competition","membership","mixed","review"] as const;
export type OrderFamily=(typeof ORDER_FAMILIES)[number];
export type OrderFamilyEvidence={
 order_items?:readonly {id?:string;order_id?:string;variant_id?:string|null;quantity?:number;unit_price_cents?:number}[]|null;
 order_entitlements?:readonly {id?:string;kind?:string|null}[]|{id?:string;kind?:string|null}|null;
 free_claims?:readonly {id?:string;order_id?:string;variant_id?:string}[]|null;
 payment_mode?:string|null;
 total_cents?:number|null;
};
export function classifyOrderFamily(row:OrderFamilyEvidence):{order_family:OrderFamily;classification_reason:string}{
 const items=row.order_items??[],ent=Array.isArray(row.order_entitlements)?row.order_entitlements:row.order_entitlements?[row.order_entitlements as {id?:string;kind?:string|null}]:[],claims=row.free_claims??[];
 const result=(order_family:OrderFamily,classification_reason:string)=>({order_family,classification_reason});
 if(ent.length&&(items.length||claims.length))return result("mixed","Product/claim and competition or membership binding coexist; review line-level obligations.");
 if(ent.length){
  const kinds=new Set(ent.map(e=>e.kind));
  if(kinds.size!==1)return result("review","Multiple or conflicting entitlement kinds.");
  switch(ent[0].kind){
   case "flex_entry":return result("flex_league","Immutable Flex entry binding.");
   case "league_entry":return result("team_league","Immutable team league entry binding.");
   case "tournament_entry":return result("competition","Immutable tournament entry binding.");
   case "membership":return result("membership","Recorded membership entitlement binding.");
   default:return result("review","Entitlement kind absent or unsupported; reconcile source.");
  }
 }
 if(claims.length){
  if(row.payment_mode==="free"&&row.total_cents===0&&items.some(i=>typeof i.id==="string"&&i.id.trim().length>0)&&claims.every(c=>typeof c.id==="string"&&c.id.trim().length>0))return result("free_claim","Committed free claim, zero order value and product line.");
  return result("review","Free claim binding conflicts with recorded order value, mode or lines.");
 }
 if(row.payment_mode==="free"||row.total_cents===0)return result("review","Zero-value or free-stamped order without a committed free claim binding.");
 if(items.length)return result("product_order","Persisted product order lines without a non-product entitlement binding.");
 return result("review","No authoritative product, free claim or entitlement binding; reconcile historical source.");
}

/** Live DB projections must prove the canonical claim_free_product line binding. The
 * legacy summary classifier above is retained for the historical pure contract,
 * never used alone as a persisted claim verifier. No grant or settlement authority. */
export function classifyPersistedOrderFamily(row:OrderFamilyEvidence & {id:string}):ReturnType<typeof classifyOrderFamily>{
 const review={order_family:"review",classification_reason:"Free claim evidence does not match the canonical persisted order and variant line."} as const;
 if(!Array.isArray(row.order_items)||!Array.isArray(row.free_claims)||!Array.isArray(row.order_entitlements))return review;
 const summary=classifyOrderFamily(row);
 if(summary.order_family!=="free_claim")return summary;
 // Every known claim RPC writes exactly one zero-priced unit and its claim in one transaction.
 const claims=row.free_claims,items=row.order_items;
 if(claims.length!==1||items.length!==1)return review;
 const claim=claims[0],line=items[0];
 const nonblank=(value:unknown):value is string=>typeof value==="string"&&value.trim().length>0;
 if(!nonblank(row.id)||!nonblank(claim.id)||!nonblank(line.id)||claim.order_id!==row.id||line.order_id!==row.id||!nonblank(claim.variant_id)||claim.variant_id!==line.variant_id||line.quantity!==1||line.unit_price_cents!==0)return review;
 return {order_family:"free_claim",classification_reason:"Committed claim and exact zero-priced product variant line match the recorded order."};
}
