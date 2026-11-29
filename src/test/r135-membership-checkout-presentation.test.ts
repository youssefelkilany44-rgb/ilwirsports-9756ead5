import {describe,it,expect} from "vitest";
import {readFileSync} from "node:fs";
import {membershipPaymentPresentation,membershipPlanButtonLabel,membershipPreviewLabel} from "@/lib/membership-checkout-presentation";
describe("membership payment and plan presentation",()=>{
 const base={available:false,checking:false,paused:false,error:false};
 it("distinguishes verified pause, transport failure and loading",()=>{
  expect(membershipPaymentPresentation({...base,paused:true})).toBe("paused");
  expect(membershipPaymentPresentation({...base,error:true})).toBe("unavailable");
  expect(membershipPaymentPresentation({...base,checking:true,available:true})).toBe("checking");
  expect(membershipPaymentPresentation({...base,available:true,error:true})).toBe("unavailable");
  expect(membershipPaymentPresentation({...base,available:true,paused:true})).toBe("paused");
  expect(membershipPaymentPresentation(base)).toBe("unavailable");
  expect(membershipPaymentPresentation({...base,available:true})).toBe("ready");
 });
 it("never turns the verified current plan into a paused or unavailable purchase",()=>{
  for(const payment of ["ready","checking","paused","unavailable"] as const)
    expect(membershipPlanButtonLabel({isCurrent:true,payment,redirecting:false,actionLabel:"Join"})).toBe("Current plan");
 });
 it("only presents a purchase action when authority is ready",()=>{
  const x={isCurrent:false,redirecting:false,actionLabel:"Join Pro"};
  expect(membershipPlanButtonLabel({...x,payment:"ready"})).toBe("Join Pro");
  expect(membershipPlanButtonLabel({...x,payment:"checking"})).toBe("Checking payment options...");
  expect(membershipPlanButtonLabel({...x,payment:"paused"})).toBe("Checkout is paused");
  expect(membershipPlanButtonLabel({...x,payment:"unavailable"})).toBe("Checkout unavailable");
 });
 it("keeps an in-flight provider redirect visible instead of presenting another buy action",()=>{
  expect(membershipPlanButtonLabel({isCurrent:false,payment:"checking",redirecting:true,actionLabel:"Join"})).toBe("Redirecting...");
 });
 it("explicitly labels previews instead of claiming every tier is owned",()=>{
  expect(membershipPreviewLabel(false,"Elite")).toBe("Preview · Elite");
  expect(membershipPreviewLabel(true,"Pro")).toBe("Your plan · Pro");
 });
 it("uses these helpers on the real membership route while retaining checkout and recovery guards",()=>{
  const s=readFileSync("src/routes/membership.tsx","utf8");
  expect(s).toContain("membershipPlanButtonLabel({isCurrent,payment:paymentPresentation");
  expect(s).toContain("membershipPreviewLabel(isCurrent,d.label)");
  expect(s).toContain('paymentPresentation!=="ready"');
  expect(s).toContain("void paymentMethods.refetch()");
  expect(s).toContain('railAllowed(paymentMethods, "memberships", "hitpay")');
  expect(s).toContain("recoveryUnavailable || !hitpayAvailable");
 });
});
