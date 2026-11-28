import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { freeRewardReceiptReadSchema } from "./free-reward-receipt";
import type { FreeRewardReceiptRpcClient } from "./free-reward-receipt.server";
import {
  freeRewardReadSchema,
  freeRewardCommandSchema,
  freeRewardScopeResolveSchema,
} from "./free-reward-policy";

export const getFreeProductRewardPolicy = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((raw: unknown) => freeRewardReadSchema.parse(raw))
  .handler(async ({ data, context }) =>
    (await import("./free-reward-policy.server")).getFreeRewardPolicy(context.userId, data),
  );

export const resolveFreeProductRewardScope = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((raw: unknown) => freeRewardScopeResolveSchema.parse(raw))
  .handler(async ({ data, context }) =>
    (await import("./free-reward-policy.server")).resolveFreeRewardScope(context.userId, data),
  );

export const manageFreeProductRewardPolicy = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((raw: unknown) => freeRewardCommandSchema.parse(raw))
  .handler(async ({ data, context }) =>
    (await import("./free-reward-policy.server")).manageFreeRewardPolicy(context.userId, data),
  );

export const getMyFreeProductReward = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    return (await import("./free-reward-quote.server")).readFreeRewardQuote(
      supabaseAdmin as unknown as import("./free-reward-quote.server").FreeRewardQuoteClient,
      context.userId,
    );
  });

/** Read an issued receipt as the signed-in JWT; optional order is context only. */
export const getMyFreeProductRewardReceipt = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((raw: unknown) => freeRewardReceiptReadSchema.parse(raw === undefined ? {} : raw))
  .handler(async ({ data, context }) =>
    (await import("./free-reward-receipt.server")).readMyFreeRewardReceipt(
      context.supabase as unknown as FreeRewardReceiptRpcClient,
      data,
      async () => {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { readFreeRewardQuote } = await import("./free-reward-quote.server");
        return (await readFreeRewardQuote(supabaseAdmin as any, context.userId)).status === "none";
      },
    ),
  );
