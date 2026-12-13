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
    // fcm_topic_subscriptions has INSERT/SELECT/DELETE policies but no UPDATE
    // policy, so ON CONFLICT DO UPDATE is refused on every re-subscribe.
    // DO NOTHING keeps the existing (identical) row and needs no UPDATE grant.
    const { error: subErr } = await supabase
      .from("fcm_topic_subscriptions")
      .upsert({ user_id: userId, token: data.token, topic: data.topic } as never, {
        onConflict: "token,topic",
        ignoreDuplicates: true,
      });
    if (subErr) return { ok: false as const, error: "subscription_not_saved" };
    return { ok: true as const };
  });

export const unsubscribeFcmTopic = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z.object({ token: z.string().min(20).max(4096), topic: TopicSchema }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    // F-#48: the Firebase call below acts on whatever token it is handed, and only the local delete
    // is scoped to this user. Without this check any signed-in account can silence another player's
    // push notifications by supplying their token, and the delete that follows matches nothing, so
    // the act leaves no trace on our side. Same ownership test subscribeFcmTopic already applies.
    //
    // Two sources because a token can legitimately be missing from one of them: the registration row
    // is removed on sign-out, while the topic subscription row can outlive it. Either one belonging
    // to this user is proof enough to let them unsubscribe it.
    const { data: ownedToken, error: ownedTokenErr } = await supabase
      .from("fcm_tokens")
      .select("user_id")
      .eq("token", data.token)
      .eq("user_id", userId)
      .maybeSingle();
    if (ownedTokenErr) throw new Error(ownedTokenErr.message);
    if (!ownedToken) {
      const { data: ownedSub, error: ownedSubErr } = await supabase
        .from("fcm_topic_subscriptions")
        .select("user_id")
        .eq("token", data.token)
        .eq("user_id", userId)
        .maybeSingle();
      if (ownedSubErr) throw new Error(ownedSubErr.message);
      if (!ownedSub) return { ok: false as const, error: "token_not_owned" };
    }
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
