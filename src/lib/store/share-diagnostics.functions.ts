import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { shareInputSchema } from "./share-contract";
export const inspectStoreShareFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => shareInputSchema.parse(input))
  .handler(async ({ data, context }) =>
    (await import("./share-diagnostics.server")).inspectStoreShare(context.userId, data),
  );
