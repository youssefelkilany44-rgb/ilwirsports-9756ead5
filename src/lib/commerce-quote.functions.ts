import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { QuoteRequest } from "@/lib/commerce-quote.server";
import { CommerceLineRequestSchema } from "@/lib/commerce-line-request";

export const CommerceQuoteRequestSchema = z.object({
  items: z.array(CommerceLineRequestSchema).min(1).max(100),
  shipping_country: z.string().trim().min(2).max(80).optional(),
  checkout_currency: z.string().trim().regex(/^[A-Za-z]{3}$/).nullable().optional(),
  reward_code: z.string().trim().min(2).max(40).nullable().optional(),
  selected_gift_variant_id: z.string().uuid().nullable().optional(),
});

/**
 * ONE MONETARY AUTHORITY.
 *
 * Both quote entry points read through the service client, and so does
 * createQuotedOrder. That is not a shortcut around RLS — it is the only way the
 * number a customer is shown can be the number they are charged.
 *
 * createQuotedOrder RE-RESOLVES the quote with supabaseAdmin and rejects the
 * order unless the hash matches what the customer was quoted. If the preview
 * were computed from a narrower view of the catalogue than the order path, the
 * two would disagree and checkout would fail with "Your price changed" for a
 * reason the customer cannot act on. Worse, the guest preview was reading the
 * catalogue with the anon key, and anon has returned zero product rows in
 * production since migration 20260815072840 — so a guest quote could only ever
 * raise QUOTE_ITEMS_UNAVAILABLE.
 *
 * The engine does not trust RLS for correctness in any case: resolveCommerceQuote
 * re-validates is_active, status, archived_at, draft_of, catalog_visible,
 * early-access and stock on every line itself, and both `userId` values below
 * come from verified auth (or are null), never from the request body.
 */
export const getCommerceQuote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: QuoteRequest) => CommerceQuoteRequestSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { resolveCommerceQuote } = await import("@/lib/commerce-quote.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { userId } = context;
    return resolveCommerceQuote(supabaseAdmin, data, userId);
  });

export const getGuestCommerceQuote = createServerFn({ method: "POST" })
  .inputValidator((input: QuoteRequest) => CommerceQuoteRequestSchema.parse(input))
  .handler(async ({ data }) => {
    const { resolveCommerceQuote } = await import("@/lib/commerce-quote.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // null userId: a guest has no membership, no welcome claim and no reward
    // unlocks, so no user-scoped read happens on this path at all.
    return resolveCommerceQuote(supabaseAdmin, data, null);
  });
