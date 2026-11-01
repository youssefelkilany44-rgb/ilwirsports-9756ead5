import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const RetryOrderLicenseCodeInput = z.object({
  order_id: z.string().uuid(),
  reason: z.string().trim().min(8).max(500),
  confirm_token: z.string().trim().min(16).max(512).optional(),
}).strict();

export const retryOrderLicenseCodeFulfilment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: z.input<typeof RetryOrderLicenseCodeInput>) => RetryOrderLicenseCodeInput.parse(input))
  .handler(async ({ data, context }) => {
    const { retryLicenseCodeFulfilmentForAdmin } = await import("@/lib/license-code-recovery.server");
    return retryLicenseCodeFulfilmentForAdmin(data, context.userId);
  });
