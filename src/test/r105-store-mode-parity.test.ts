// @vitest-environment node
import {describe,it,expect} from "vitest";
import {railsForQuotedOrderMode,assertQuotedStoreManualPaymentMode,allowsRealStoreOrderEffect,paidOrderEventMode} from "@/lib/store/order-effect-mode";
const rails=["hitpay","whatsapp","duitnow"] as const;
describe("R105 Store payment mode parity",()=>{
 it("retains each server-authorized rail for both payment environments",()=>{
  expect(railsForQuotedOrderMode("sandbox",rails)).toEqual(rails);
  expect(railsForQuotedOrderMode("live",rails)).toEqual(rails);
  expect(railsForQuotedOrderMode("sandbox",["whatsapp"])).toEqual(["whatsapp"]);
  expect(railsForQuotedOrderMode("unknown",rails)).toEqual([]);
 });
 it("accepts a verified sandbox order for a manual claim but never for real effects",()=>{
  expect(()=>assertQuotedStoreManualPaymentMode("sandbox")).not.toThrow();
  expect(()=>assertQuotedStoreManualPaymentMode("live")).not.toThrow();
  expect(()=>assertQuotedStoreManualPaymentMode(null)).toThrow();
  expect(allowsRealStoreOrderEffect("sandbox")).toBe(false);
  expect(paidOrderEventMode("sandbox")).toBe("preview");
 });
});
