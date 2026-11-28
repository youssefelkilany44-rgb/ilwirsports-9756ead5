import {describe,it,expect,vi} from "vitest";
import {presentAdminRefund} from "@/lib/refund/admin-refund-presentation";
import {assertRefundAdmin} from "@/lib/refund/refund-order";
const receipt={status:"refunded",providerRef:"fixture-reference",amount:3500,alreadyApplied:false};
const live={payment_mode:"live",total_cents:3500};
describe("R131 refund presentation and authority",()=>{
 it.each(["processing","UNVERIFIED","failed","unknown"])( "does not mark %s as success or emit analytics",status=>{
  const r=presentAdminRefund({...receipt,status},live);
  expect(r.tone).not.toBe("success");
  expect(r.analyticsAmountCents).toBeNull();
 });
 it("requires the exact amount, provider reference and replay flag",()=>{
  for(const malformed of [{...receipt,providerRef:null},{...receipt,providerRef:" "},{...receipt,amount:0},{...receipt,amount:3500.5},{...receipt,amount:"3500"},{...receipt,alreadyApplied:undefined},null]){
   expect(presentAdminRefund(malformed,live)).toMatchObject({tone:"warning",analyticsAmountCents:null});
  }
 });
 it("emits the confirmed cents only for a new full live refund",()=>{
  expect(presentAdminRefund(receipt,live)).toMatchObject({tone:"success",analyticsAmountCents:3500});
  expect(presentAdminRefund({...receipt,alreadyApplied:true},live)).toMatchObject({tone:"success",analyticsAmountCents:null});
  expect(presentAdminRefund({...receipt,amount:1000},live)).toMatchObject({tone:"success",analyticsAmountCents:null});
  expect(presentAdminRefund(receipt,{...live,payment_mode:"sandbox"})).toMatchObject({tone:"success",analyticsAmountCents:null});
  expect(presentAdminRefund(receipt,{...live,payment_mode:null})).toMatchObject({tone:"warning",analyticsAmountCents:null});
 });
 it.each([null,undefined,"false",1,{},[],{allowed:false}])("rejects malformed role response %j",async data=>{
  const db={rpc:vi.fn().mockResolvedValue({data,error:null})};
  await expect(assertRefundAdmin(db,"actor")).rejects.toThrow("AUTH_CHECK_FAILED");
  expect(db.rpc).toHaveBeenCalledTimes(1);
 });
 it("denies missing actor without consulting RPC",async()=>{
  const db={rpc:vi.fn()};
  await expect(assertRefundAdmin(db,"")).rejects.toThrow("FORBIDDEN_NOT_ADMIN");
  expect(db.rpc).not.toHaveBeenCalled();
 });
});
