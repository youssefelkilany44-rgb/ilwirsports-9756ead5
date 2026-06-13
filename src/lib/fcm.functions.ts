import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const PlatformSchema = z.enum(["android-apk", "android-pwa", "ios-pwa", "desktop", "web"]);
const TopicSchema = z.string().min(1).max(64).regex(/^[a-zA-Z0-9\-_.~%]+$/);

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

export const subscribeFcmTopic = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z.object({ token: z.string().min(20).max(4096), topic: TopicSchema }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    // Verify the token belongs to this user
    const { data: row, error: tokErr } = await supabase
      .from("fcm_tokens")
      .select("user_id")
      .eq("token", data.token)
      .eq("user_id", userId)
      .maybeSingle();
    if (tokErr) throw new Error(tokErr.message);
    if (!row) return { ok: false as const, error: "token_not_owned" };

    const { subscribeTokensToTopic } = await import("./fcm.server");
    const result = await subscribeTokensToTopic(data.topic, [data.token]);
    if (!result.ok) {
      return { ok: false as const, error: result.error || "iid_failed" };
    }
    await supabase
      .from("fcm_topic_subscriptions")
      .upsert(
        { user_id: userId, token: data.token, topic: data.topic } as never,
        { onConflict: "token,topic" },
      );
    return { ok: true as const };
  });

export const unsubscribeFcmTopic = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z.object({ token: z.string().min(20).max(4096), topic: TopicSchema }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { unsubscribeTokensFromTopic } = await import("./fcm.server");
    const result = await unsubscribeTokensFromTopic(data.topic, [data.token]);
    if (!result.ok) {
      return { ok: false as const, error: result.error || "iid_failed" };
    }
    await supabase
      .from("fcm_topic_subscriptions")
      .delete()
      .eq("user_id", userId)
      .eq("token", data.token)
      .eq("topic", data.topic);
    return { ok: true as const };
  });

export const getFcmStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const { fcmConfigStatus } = await import("./fcm.server");
    return fcmConfigStatus();
  });
