import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const reportContent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (d: { target_type: string; target_id: string; reason: string; details?: string }) =>
      z
        .object({
          target_type: z.enum([
            "user",
            "club",
            "session",
            "tournament",
            "product",
            "message",
            "gallery_item",
          ]),
          target_id: z.string().uuid(),
          reason: z.string().min(2).max(120),
          details: z.string().max(2000).optional(),
        })
        .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const { error } = await supabase.from("reports").insert({
      reporter_id: userId,
      target_type: data.target_type as any,
      target_id: data.target_id,
      reason: data.reason,
      details: data.details ?? null,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });
