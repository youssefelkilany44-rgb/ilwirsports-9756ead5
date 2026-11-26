import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import {
  productMediaSlotIdSchema,
  productMediaSlotRequest,
  productMediaSlotReceiptInput,
} from "./product-media-slots";
export const readProductMediaSlotsFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => productMediaSlotIdSchema.parse(d))
  .handler(async ({ context, data }) =>
    (await import("./product-media-slots.server")).getProductMediaSlots(
      context.userId,
      data.productId,
    ),
  );
export const previewProductMediaSlotFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => productMediaSlotRequest.parse(d))
  .handler(async ({ context, data }) =>
    (await import("./product-media-slots.server")).previewProductMediaSlot(context.userId, data),
  );
export const confirmProductMediaSlotFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({ request: productMediaSlotRequest, token: z.string().max(512) })
      .strict()
      .parse(d),
  )
  .handler(async ({ context, data }) =>
    (await import("./product-media-slots.server")).confirmProductMediaSlot(
      context.userId,
      data.request,
      data.token,
    ),
  );

export const getProductMediaSlotReceiptFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => productMediaSlotReceiptInput.parse(d))
  .handler(async ({ context, data }) =>
    (await import("./product-media-slots.server")).getProductMediaSlotReceipt(context.userId, data),
  );
