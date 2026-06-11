/**
 * Admin self-test for the full notification pipeline.
 *
 * Drives `notifyUsers` against the caller's own user id so an admin can
 * verify, on a real device, that:
 *   - prefs are read,
 *   - notification_history row is created,
 *   - FCM tokens are resolved,
 *   - sendFcmMessage actually delivers.
 *
 * The result includes per-step breadcrumbs and the live `fcmConfigStatus()`
 * snapshot so misconfigurations (missing service account, missing project id)
 * are obvious without leaving the page.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const sendTestNotificationToSelf = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { title?: string; body?: string; url?: string } | undefined) =>
    z
      .object({
        title: z.string().min(1).max(120).optional(),
        body: z.string().min(1).max(400).optional(),
        url: z.string().max(500).optional(),
      })
      .partial()
      .parse(d ?? {}),
  )
  .handler(async ({ data, context }) => {
    const { userId, supabase } = context as { userId: string; supabase: any };

    // Admin-only — verify via the existing role gate.
    const { data: isAdmin } = await supabase.rpc("has_role", {
      _user_id: userId,
      _role: "admin",
    });
    if (!isAdmin) {
      return {
        ok: false,
        error: "forbidden",
        config: null,
        result: null,
      } as const;
    }

    const { notifyUsers } = await import("@/lib/notify.server");
    const { fcmConfigStatus } = await import("@/lib/fcm.server");
    const config = fcmConfigStatus();

    const result = await notifyUsers({
      userIds: [userId],
      category: "general",
      title: data.title ?? "ILWIR pipeline test",
      body: data.body ?? "If you can see this notification, the full pipeline is working.",
      url: data.url ?? "/admin/notifications/monitoring",
      source: "admin.test",
    });

    return { ok: result.ok, error: null, config, result } as const;
  });
