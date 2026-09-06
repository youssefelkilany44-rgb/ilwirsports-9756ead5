import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { QuoteRequest } from "@/lib/commerce-quote.server";

export const CommerceQuoteRequestSchema = z.object({
  items: z.array(z.object({ variant_id: z.string().uuid(), quantity: z.number().int().min(1).max(100) })).min(1).max(100),
  shipping_country: z.string().trim().min(2).max(80).optional(),
  reward_code: z.string().trim().min(2).max(40).nullable().optional(),
});

export const getCommerceQuote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: QuoteRequest) => CommerceQuoteRequestSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { resolveCommerceQuote } = await import("@/lib/commerce-quote.server");
    const { supabase, userId } = context;
    return resolveCommerceQuote(supabase, data, userId);
  });

export const getGuestCommerceQuote = createServerFn({ method: "POST" })
  .inputValidator((input: QuoteRequest) => CommerceQuoteRequestSchema.parse(input))
  .handler(async ({ data }) => {
    const { getPublicStoreClient } = await import("@/lib/store-public-client.server");
    const client = getPublicStoreClient();
    const { resolveCommerceQuote } = await import("@/lib/commerce-quote.server");
    return resolveCommerceQuote(client, data, null);
  });
