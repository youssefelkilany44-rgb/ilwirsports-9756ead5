import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  marketingConsentView,
  SET_MARKETING_CONSENT_RPC,
  type MarketingConsentRow,
} from "@/lib/email/marketing-consent";

/**
 * Marketing email opt-in for the signed-in user. Both functions use the CALLER's
 * client (requireSupabaseAuth), never the service role. RLS limits the read to the
 * caller's own row; the write goes through the SECURITY DEFINER RPC, which only
 * ever touches auth.uid()'s row.
 */

// The generated Database types do not include marketing_email_consent yet, so the
// table and RPC are reached through a narrow local shape instead of `any`.
type ConsentDb = {
  from: (table: "marketing_email_consent") => {
    select: (cols: string) => {
      eq: (
        col: "user_id",
        val: string,
      ) => {
        maybeSingle: () => Promise<{
          data: MarketingConsentRow | null;
          error: { message: string } | null;
        }>;
      };
    };
  };
  rpc: (
    fn: typeof SET_MARKETING_CONSENT_RPC,
    args: { p_opt_in: boolean },
  ) => Promise<{ error: { message: string } | null }>;
};

export const getMyMarketingConsent = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ opted_in: boolean }> => {
    const db = context.supabase as unknown as ConsentDb;
    const { data, error } = await db
      .from("marketing_email_consent")
      .select("user_id, opted_in, opted_in_at, unsubscribed_at")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (error) throw new Error("MARKETING_CONSENT_READ_FAILED");
    return marketingConsentView(data);
  });

const SetInput = z.object({ opt_in: z.boolean() }).strict();

export const setMyMarketingConsent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => SetInput.parse(input))
  .handler(async ({ context, data }): Promise<{ opted_in: boolean }> => {
    const db = context.supabase as unknown as ConsentDb;
    const { error } = await db.rpc(SET_MARKETING_CONSENT_RPC, { p_opt_in: data.opt_in });
    if (error) throw new Error("MARKETING_CONSENT_WRITE_FAILED");
    return { opted_in: data.opt_in };
  });
