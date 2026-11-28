import {describe,it,expect,vi} from "vitest";
vi.mock("@/integrations/supabase/client.server",()=>({supabaseAdmin:{}}));
import {parseVerifiedHitPayInstrument,selectVerifiedInstrument} from "@/lib/store/payment-instrument.server";
import {paymentInstrumentPresentation} from "@/lib/store/payment-instrument";
const charge={id:"charge-1",status:"succeeded",amount:"35.00",currency:"MYR",payment_type:"card"};
const delivery={headerVerified:true,headerObject:"payment_request",saltName:"HITPAY_SANDBOX_WEBHOOK_SALT",orderId:"order-1",reference:"request-1",payload:{status:"completed",id:"request-1",reference_number:"order-1",amount:"35.00",currency:"MYR",payment_type:"card",payments:JSON.stringify([charge])}};
describe("verified instrument metadata",()=>{
 it("requires the actual completed charge and an explicit signing environment",()=>{
  expect(parseVerifiedHitPayInstrument(delivery)).toEqual({orderId:"order-1",reference:"request-1",mode:"sandbox",charge:"charge-1",method:"card",amount:3500,currency:"MYR"});
  expect(parseVerifiedHitPayInstrument({...delivery,saltName:"HITPAY_LIVE_SALT#2"})?.mode).toBe("live");
  for(const bad of [{headerVerified:false},{headerObject:"charge"},{saltName:"HITPAY_SALT"},{orderId:"other"},{reference:"other"}])expect(parseVerifiedHitPayInstrument({...delivery,...bad})).toBeNull();
 });
 it("rejects offered methods, ambiguous charges, conflicts, and bad money",()=>{
  for(const payload of [{payments:"[]"},{payments:"bad"},{status:"pending"},{payment_type:"fpx"},{amount:"34.00"},{currency:"USD"},{payments:JSON.stringify([charge,charge])},{payments:JSON.stringify([{...charge,status:"failed"}])},{payment_type:"__proto__",payments:JSON.stringify([{...charge,payment_type:"__proto__"}])}])expect(parseVerifiedHitPayInstrument({...delivery,payload:{...delivery.payload,...payload}})).toBeNull();
  expect(parseVerifiedHitPayInstrument({...delivery,payload:{...delivery.payload,payment_type:"",payments:JSON.stringify([{...charge,payment_type:""}]),payment_methods:"card"}})).toBeNull();
 });
 it("only displays uniquely bound evidence; manual instruments remain unverified",()=>{
  const p={id:"p1",provider:"hitpay",provider_ref:"request-1",amount_cents:3500,currency:"MYR",status:"succeeded"};
  const e={payment_id:"p1",payment_mode:"sandbox",provider_reference:"request-1",amount_cents:3500,currency:"MYR",method_code:"card"};
  expect(selectVerifiedInstrument(p,"sandbox",[e])).toBe("card");
  expect(selectVerifiedInstrument(p,"live",[e])).toBeNull();
  expect(selectVerifiedInstrument({...p,status:"pending"},"sandbox",[e])).toBeNull();
  expect(selectVerifiedInstrument({...p,provider_ref:"other"},"sandbox",[e])).toBeNull();
  expect(selectVerifiedInstrument(p,"sandbox",[e,{...e,method_code:"fpx"}])).toBeNull();
  expect(selectVerifiedInstrument(p,"sandbox",[{...e,amount_cents:1}])).toBeNull();
  expect(paymentInstrumentPresentation("hitpay",null).instrument).toBe("Instrument not verified");
  expect(paymentInstrumentPresentation("duitnow",null).instrument).toContain("not verified");
 });
});