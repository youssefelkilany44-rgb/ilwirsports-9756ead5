import { z } from "zod";
import { COMMERCE_QUOTE_VERSION, PERSONALIZED_COMMERCE_QUOTE_VERSION } from "@/lib/commerce-quote";

/** V1 represents existing charging behavior, not a determination of tax liability.
 * A new charging policy must introduce a compatible quote/finalization version.
 */
export const taxPolicyV1Schema = z.object({
  version: z.literal(1),
  policy_id: z.literal("legacy_no_separate_tax_v1"),
  mode: z.literal("no_separate_charge"),
  tax_cents: z.literal(0),
}).strict();
export const CURRENT_STORE_TAX_POLICY = Object.freeze(taxPolicyV1Schema.parse({
  version:1,policy_id:"legacy_no_separate_tax_v1",mode:"no_separate_charge",tax_cents:0,
}));
export function resolveStoreTaxPolicy(candidate:unknown=CURRENT_STORE_TAX_POLICY) {
  const result=taxPolicyV1Schema.safeParse(candidate);
  if(!result.success)throw new Error("TAX_POLICY_NOT_APPROVED");
  return result.data;
}
export function validateTaxQuote(quote:{quote_version:number|string;tax_cents:number}) {
  const policy=resolveStoreTaxPolicy();
  if(![COMMERCE_QUOTE_VERSION,PERSONALIZED_COMMERCE_QUOTE_VERSION].some(v=>v===quote.quote_version) || quote.tax_cents!==policy.tax_cents)
    throw new Error("TAX_POLICY_QUOTE_MISMATCH");
  return policy;
}
