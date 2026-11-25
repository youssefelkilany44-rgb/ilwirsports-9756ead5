import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const PlatformSchema = z.enum([
  "android-apk",
  "ios-app",
  "android-pwa",
  "ios-pwa",
  "desktop",
  "web",
]);
const TopicSchema = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[a-zA-Z0-9\-_.~%]+$/);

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
    const { claimFcmToken } = await import("./fcm-claim");
    const r = await claimFcmToken(supabase, {
      userId,
      token: data.token,
      platform: data.platform,
      userAgent: data.userAgent ?? null,
    });
    if (!r.ok) throw new Error(r.message);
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

export const subscribeFcmTopic = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z.object({ token: z.string().min(20).max(4096), topic: TopicSchema }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const result = await context.supabase.rpc(
      "set_fcm_topic_membership" as never,
      { p_token: data.token, p_topic: data.topic, p_subscribe: true } as never,
    );
    if (result.error || result.data !== true)
      throw new Error("Topic membership could not be saved for this registered device.");
    return { ok: true as const };
  });

export const unsubscribeFcmTopic = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z.object({ token: z.string().min(20).max(4096), topic: TopicSchema }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const result = await context.supabase.rpc(
      "set_fcm_topic_membership" as never,
      { p_token: data.token, p_topic: data.topic, p_subscribe: false } as never,
    );
    if (result.error || result.data !== true)
      throw new Error("Topic membership could not be removed for this registered device.");
    return { ok: true as const };
  });

export const getFcmStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const { fcmConfigStatus } = await import("./fcm.server");
    return fcmConfigStatus();
  });
