import { assertStaff, STORE_WRITE_ROLES } from "@/lib/staff-guard.server";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { resolveCommerceQuote, type QuoteRequest } from "@/lib/commerce-quote.server";
import { CommerceQuoteRequestSchema } from "@/lib/commerce-quote.functions";
import { validateTaxQuote } from "./tax-policy";

export async function previewCurrentTax(actorId:string,raw:QuoteRequest) {
  await assertStaff(actorId,STORE_WRITE_ROLES);
  const data=CommerceQuoteRequestSchema.parse(raw);
  const quote=await resolveCommerceQuote(supabaseAdmin,data,null,undefined,{suppressOfferAlerts:true});
  return {policy:validateTaxQuote(quote),quote_version:quote.quote_version,currency:quote.currency,
    tax_cents:quote.tax_cents,grand_total_cents:quote.grand_total_cents,
    quote_hash:quote.quote_hash,customer_context:"guest" as const};
}
