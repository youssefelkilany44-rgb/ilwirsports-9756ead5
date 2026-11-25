import {describe,it,expect} from "vitest";
import {classifyOrderFamily} from "@/lib/store/order-family";
import {selectMerchantOrderPage} from "@/lib/store/merchant-order-page";
import {productRailDiagnostics,productRailBlockers,type ProductRailView} from "@/lib/store/product-rail-policy";
import {DEFAULT_PAYMENT_DOMAIN_RULES} from "@/lib/hitpay-settings.types";
const base = {
  id: "order",
  created_at: "2026-01-01T00:00:00Z",
  status: "paid",
  payment_mode: "live",
  total_cents: 1000,
  order_items: [{ id: "line" }],
};
describe("R5 order source evidence",()=>{
 it("recognises object relationship as well as array",()=>{expect(classifyOrderFamily({order_entitlements:{kind:"flex_entry"}}).order_family).toBe("flex_league");expect(classifyOrderFamily({order_entitlements:[{kind:"league_entry"}]}).order_family).toBe("team_league");});
 it("requires claim binding and zero value",()=>{expect(classifyOrderFamily({...base,total_cents:0,payment_mode:"free",free_claims:[{id:"c"}]}).order_family).toBe("free_claim");expect(classifyOrderFamily({...base,total_cents:0,payment_mode:"free"}).order_family).toBe("review");expect(classifyOrderFamily({...base,free_claims:[{id:"c"}]}).order_family).toBe("review");});
 it("does not infer membership from labels",()=>{expect(classifyOrderFamily({order_items:[],total_cents:1200}).order_family).toBe("review");});
 it("mixed baskets never become merchandise-only",()=>{expect(classifyOrderFamily({...base,order_entitlements:[{kind:"tournament_entry"}]}).order_family).toBe("mixed");});
 it("filters complete order sets before pagination",()=>{const rows=[base,{...base,id:"free",payment_mode:"free",total_cents:0,free_claims:[{id:"c"}]},{...base,id:"flex",order_items:[],order_entitlements:[{id:"e",kind:"flex_entry"}]},{...base,id:"review",order_items:[]}];const q={category:"store_product",paymentMode:"all",action:"all",offset:0,limit:1} as const;expect(selectMerchantOrderPage(rows,q).total).toBe(2);expect(selectMerchantOrderPage(rows,{...q,category:"free_claim"}).ids).toEqual(["free"]);expect(selectMerchantOrderPage(rows,{...q,category:"review"}).ids).toEqual(["review"]);});
});
describe("R5 product rail intersections",()=>{
 const yes={hitpay:true,whatsapp:true,duitnow:true},no={hitpay:false,whatsapp:false,duitnow:false};
 const input={paid:true,boost:false,saved:yes,enabled:yes,configured:yes,domainRules:DEFAULT_PAYMENT_DOMAIN_RULES};
 it("global disables effective only, not saved preference",()=>{const r=productRailDiagnostics({...input,enabled:no});expect(r.every(x=>x.saved&&!x.effective&&x.reason==="global_disabled")).toBe(true);});
 it("free claims bypass payment",()=>{expect(productRailDiagnostics({...input,paid:false}).every(x=>x.reason==="free_claim"&&!x.effective)).toBe(true);});
 it("boost restrictions and readiness intersect",()=>{const r=productRailDiagnostics({...input,boost:true,configured:{...yes,hitpay:false}});expect(r.every(x=>!x.effective)).toBe(true);});
 it("blocks active paid products with no effective method",()=>{const view={active:true,paid:true,boost:false,saved:yes,rails:productRailDiagnostics({...input,enabled:no})} as ProductRailView;expect(productRailBlockers(view)).toHaveLength(1);expect(productRailBlockers({...view,active:false})).toHaveLength(0);});
});