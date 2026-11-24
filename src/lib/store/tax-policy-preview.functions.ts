import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { CommerceQuoteRequestSchema } from "@/lib/commerce-quote.functions";

export const previewStoreTaxPolicy = createServerFn({method:"POST"})
  .middleware([requireSupabaseAuth])
  .inputValidator((input:unknown)=>CommerceQuoteRequestSchema.parse(input))
  .handler(async ({data,context})=>{
    const {previewCurrentTax}=await import("./tax-policy-preview.server");
    return previewCurrentTax(context.userId,data);
  });
