import {describe,it,expect,vi} from "vitest";
import {readOrderRecoveryAvailability} from "@/lib/store/order-recovery-availability.server";
import {attachVerifiedOrderItemKinds} from "@/lib/store/merchant-order-line-kinds.server";
import {merchantOrderPresentationKind,resolveMerchantOrderLineKind} from "@/lib/store/merchant-order-presentation";
const order={id:"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",status:"paid"};
const checks=()=>({competition:vi.fn().mockResolvedValue({eligible:true}),license:vi.fn().mockResolvedValue({eligible:true})});
describe("R132 recovery scope and merchant line provenance",()=>{
 it("never makes eligibility reads for a customer, store manager or unpaid order",async()=>{
  for(const roles of [[],["member"],["store_manager"]]){
   const read=checks();
   expect(await readOrderRecoveryAvailability({...order,order_items:[{}],order_entitlements:[{kind:"flex_entry"}]},roles,read)).toEqual({competition:"none",license:"none"});
   expect(read.competition).not.toHaveBeenCalled();expect(read.license).not.toHaveBeenCalled();
  }
  const read=checks();
  expect(await readOrderRecoveryAvailability({...order,status:"pending",order_items:[{}],order_entitlements:[{kind:"flex_entry"}]},["admin"],read)).toEqual({competition:"none",license:"none"});
  expect(read.competition).not.toHaveBeenCalled();expect(read.license).not.toHaveBeenCalled();
 });
 it("checks actual competition effects for recognized paid bindings, including fulfilled bindings",async()=>{
  const read=checks();
  expect(await readOrderRecoveryAvailability({...order,order_entitlements:[{kind:"flex_entry"}]},["super_admin"],read)).toEqual({competition:"eligible",license:"none"});
  expect(read.competition).toHaveBeenCalledWith(order.id);expect(read.license).not.toHaveBeenCalled();
 });
 it("does not query competition for membership or parcel, but checks awaiting license items",async()=>{
  const read=checks();read.license.mockResolvedValue({eligible:false});
  expect(await readOrderRecoveryAvailability({...order,order_items:[{}],order_entitlements:[{kind:"membership"}]},["admin"],read)).toEqual({competition:"none",license:"none"});
  expect(read.competition).not.toHaveBeenCalled();expect(read.license).toHaveBeenCalledWith(order.id);
 });
 it("reports only verified, paid license eligibility after delivery and isolates read failure",async()=>{
  const read=checks();
  expect(await readOrderRecoveryAvailability({...order,status:"delivered",order_items:[{}]},["admin"],read)).toEqual({competition:"none",license:"eligible"});
  read.license.mockRejectedValueOnce(Error("offline"));
  expect(await readOrderRecoveryAvailability({...order,order_items:[{}],order_entitlements:[{kind:"league_entry"}]},["admin"],read)).toEqual({competition:"eligible",license:"unavailable"});
 });
 it("never trusts an explicitly unverified physical fallback",()=>{
  expect(resolveMerchantOrderLineKind({variant_id:"v",product_kind:"physical",product_kind_verified:false},null)).toBeNull();
 });
 it("fails closed for quote/canonical catalog conflicts and unmatched identity",async()=>{
  const quote={lines:[{variant_id:"v",product_kind:"physical"}]};
  const rows=[{business_domain:"store_product",commerce_quote:quote,order_items:[{variant_id:"v"}]}];
  const db={from:()=>({select:()=>({in:async()=>({data:[{id:"v",products:{product_kind:"digital_download"}}],error:null})})})};
  await attachVerifiedOrderItemKinds(rows,db);
  expect(rows[0].order_items[0]).toMatchObject({product_kind:null,product_kind_verified:false});
  expect(merchantOrderPresentationKind(rows[0])).toBe("unclassified");
  expect(resolveMerchantOrderLineKind({variant_id:"other",product_kind:"physical"},quote)).toBeNull();
 });
 it("accepts the persisted quote when the catalog is unavailable but never invents an item kind",async()=>{
  const rows=[{business_domain:"store_product",commerce_quote:{lines:[{variant_id:"v",product_kind:"digital_download"}]},order_items:[{variant_id:"v"}]}];
  const db={from:()=>({select:()=>({in:async()=>({data:null,error:{code:"read_error"}})})})};
  await attachVerifiedOrderItemKinds(rows,db);
  expect(rows[0].order_items[0]).toMatchObject({product_kind:"digital_download",product_kind_verified:true});
  expect(merchantOrderPresentationKind(rows[0])).toBe("digital");
 });
});
