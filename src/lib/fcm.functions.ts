import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { fcmConfigStatus } from "./fcm.server";

const PlatformSchema = z.enum(["android-apk", "android-pwa", "ios-pwa", "desktop", "web"]);

export const registerFcmToken = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        token: z.string().min(20).max(4096),
        platform: PlatformSchema,
        userAgent: z.string().max(500).optional().nullable(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { error } = await supabase
      .from("fcm_tokens")
      .upsert(
        {
          user_id: userId,
          token: data.token,
          platform: data.platform,
          user_agent: data.userAgent ?? null,
          last_seen_at: new Date().toISOString(),
        } as never,
        { onConflict: "token" },
      );
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

export const unregisterFcmToken = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ token: z.string().min(10) }).parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { error } = await supabase
      .from("fcm_tokens")
      .delete()
      .eq("token", data.token)
      .eq("user_id", userId);
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

export const getFcmStatus = createServerFn({ method: "GET" }).handler(async () => {
  return fcmConfigStatus();
});
