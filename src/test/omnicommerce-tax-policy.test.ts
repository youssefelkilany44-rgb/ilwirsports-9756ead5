import { describe,expect,it } from "vitest";
import { resolveStoreTaxPolicy,validateTaxQuote } from "@/lib/store/tax-policy";
import { COMMERCE_QUOTE_VERSION,PERSONALIZED_COMMERCE_QUOTE_VERSION } from "@/lib/commerce-quote";
describe("versioned current tax policy",()=>{
 it("preserves the approved current separate tax charge for both quote versions",()=>{
   expect(resolveStoreTaxPolicy().tax_cents).toBe(0);
   for(const quote_version of [COMMERCE_QUOTE_VERSION,PERSONALIZED_COMMERCE_QUOTE_VERSION])
      expect(validateTaxQuote({quote_version,tax_cents:0}).version).toBe(1);
 });
 it("refuses an unapproved rate, policy version, or inconsistent quote",()=>{
   expect(()=>resolveStoreTaxPolicy({...resolveStoreTaxPolicy(),tax_cents:100})).toThrow("TAX_POLICY_NOT_APPROVED");
   expect(()=>resolveStoreTaxPolicy({...resolveStoreTaxPolicy(),version:2})).toThrow("TAX_POLICY_NOT_APPROVED");
   expect(()=>validateTaxQuote({quote_version:COMMERCE_QUOTE_VERSION,tax_cents:1})).toThrow("TAX_POLICY_QUOTE_MISMATCH");
   expect(()=>validateTaxQuote({quote_version:"unknown",tax_cents:0})).toThrow("TAX_POLICY_QUOTE_MISMATCH");
 });
});
