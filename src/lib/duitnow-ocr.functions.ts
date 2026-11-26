/** Receipt OCR remains available to current authorized callers. The obsolete
 * file_path upload/submission endpoints are held for client transition; current
 * Store and competition callers use the order-bound authorities in orders.functions. */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

export const analyzeDuitNowReceipt = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ payment_id: z.string().uuid() }).strict().parse(input))
  .handler(async ({ data, context }) => {
    const { userId } = context as { userId: string };

    const { data: payment, error: paymentError } = await supabaseAdmin
      .from("payments")
      .select("id, user_id")
      .eq("id", data.payment_id)
      .maybeSingle();
    if (paymentError || !payment) throw new Error("[payment_not_found] Payment not found — refresh and retry");

    if (payment.user_id !== userId) {
      const { hasAdminAuthority } = await import("@/lib/require-admin.server");
      const { data: roles } = await supabaseAdmin.from("user_roles").select("role").eq("user_id", userId);
      const isAdmin = hasAdminAuthority((roles ?? []).map((r: any) => String(r.role)));
      if (!isAdmin) throw new Error("[payment_not_found] Payment not found — refresh and retry");
    }

    const { runDuitNowReceiptOcr } = await import("@/lib/duitnow-ocr.server");
    return runDuitNowReceiptOcr(payment.id, userId);
  });

const CreateDuitNowUploadSchema = z
  .object({
    order_id: z.string().uuid(),
    ext: z.string().regex(/^(png|jpe?g|webp|heic|heif)$/i).default("jpg"),
    guest_token: z.string().uuid().optional(),
  })
  .strict();

export const createDuitNowProofUploadUrl = createServerFn({ method: "POST" })
  .inputValidator((input: z.input<typeof CreateDuitNowUploadSchema>) => {
    const parsed = CreateDuitNowUploadSchema.safeParse(input);
    if (!parsed.success) {
      throw new Error(`[invalid_input] ${parsed.error.issues[0]?.message ?? "Invalid upload request"} — upload a PNG, JPG, WEBP, or HEIC receipt`);
    }
    return parsed.data;
  })
  .handler(async () => {
    throw Error("CHECKOUT_CLIENT_UPDATE_REQUIRED: Refresh checkout before uploading a receipt.");
  });

const SubmitDuitNowProofSchema = z
  .object({
    order_id: z.string().uuid(),
    file_path: z.string().trim().min(3).max(500),
    guest_token: z.string().uuid().optional(),
  })
  .strict();

export const submitDuitNowProof = createServerFn({ method: "POST" })
  .inputValidator((input: z.input<typeof SubmitDuitNowProofSchema>) => {
    const parsed = SubmitDuitNowProofSchema.safeParse(input);
    if (!parsed.success) {
      throw new Error(`[invalid_input] ${parsed.error.issues[0]?.message ?? "Invalid DuitNow proof payload"} — check order_id and file_path`);
    }
    return parsed.data;
  })
  .handler(async () => {
    throw Error("CHECKOUT_CLIENT_UPDATE_REQUIRED: Refresh checkout and check Orders before resubmitting a receipt.");
  });
