import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const previewInput = z.object({ productId: z.string().uuid() }).strict();
const confirmInput = previewInput.extend({ confirmToken: z.string().min(1).max(512) });

/** Review the saved product only after its media and child writes have finished. */
export const previewProductPublicationFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((raw: unknown) => previewInput.parse(raw))
  .handler(async ({ data, context }) => {
    const { previewProductPublication } = await import("./product-authority.server");
    return previewProductPublication(data, { userId: context.userId, supabase: context.supabase });
  });

/** Return the committed receipt and explicit readback; never infer success from a saved row. */
export const confirmProductPublicationFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((raw: unknown) => confirmInput.parse(raw))
  .handler(async ({ data, context }) => {
    const { publishProduct } = await import("./product-authority.server");
    const result = await publishProduct(data, {
      userId: context.userId,
      supabase: context.supabase,
    });
    return {
      id: result.id,
      published: result.published,
      committed_published: result.committed_published,
      changed: result.changed,
      committed_changed: result.committed_changed,
      replayed: result.replayed,
      audit_id: result.audit_id,
      read_back: result.read_back,
    };
  });
