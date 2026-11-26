/** R5-01/02: classify from persisted source bindings, not labels, notes or current catalog. */
export const ORDER_FAMILIES=["product_order","free_claim","flex_league","team_league","competition","membership","mixed","review"] as const;
export type OrderFamily=(typeof ORDER_FAMILIES)[number];
export type OrderFamilyEvidence={
 order_items?:readonly {id?:string}[]|null;
 order_entitlements?:readonly {id?:string;kind?:string|null}[]|{id?:string;kind?:string|null}|null;
 free_claims?:readonly {id?:string}[]|null;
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
