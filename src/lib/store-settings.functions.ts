import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Public read: WhatsApp order number (single source of truth: store_deployment row).
 * No auth required because the number is a public contact link rendered on
 * checkout success + orders pages.
 */
export const getStoreWhatsappNumber = createServerFn({ method: "GET" }).handler(
  async () => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await supabaseAdmin
      .from("store_deployment")
      .select("whatsapp_order_number")
      .eq("id", true)
      .maybeSingle();
    return { whatsapp_number: data?.whatsapp_order_number ?? null };
  },
);

/** Admin-only write. RLS enforces admin via policy; we also pre-check. */
export const setStoreWhatsappNumber = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { whatsapp_number: string | null }) =>
    z
      .object({
        whatsapp_number: z
          .string()
          .trim()
          .regex(/^\+[0-9]{8,16}$/, "Use E.164 format, e.g. +60179242617")
          .nullable(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const { data: isAdmin } = await supabase.rpc("has_role", {
      _user_id: userId,
      _role: "admin",
    });
    if (!isAdmin) throw new Error("Forbidden");
    const { error } = await supabase
      .from("store_deployment")
      .update({
        whatsapp_order_number: data.whatsapp_number,
        updated_by: userId,
        updated_at: new Date().toISOString(),
      })
      .eq("id", true);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
