/**
 * Real end-to-end push test.
 *
 * Fires a genuine FCM push to every device the caller has registered in
 * `fcm_tokens`, so the entire chain — server credentials → FCM v1 →
 * service worker `onBackgroundMessage` → notification tray — can be
 * verified in one tap from Settings → Notifications.
 *
 * Unlike a browser-local `new Notification()`, this proves out-of-app
 * delivery: close the tab / lock the phone and the push still arrives.
 */
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type TestPushResult = {
  ok: boolean;
  tokens: number;
  pushed: number;
  failed: number;
  reason?: string;
  steps: { step: string; ok: boolean; detail?: string }[];
};

export const sendTestPushToSelf = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<TestPushResult> => {
    const { userId } = context;
    try {
      const [{ notifyUser }, { fcmConfigStatus }] = await Promise.all([
        import("@/lib/notify.server"),
        import("@/lib/fcm.server"),
      ]);

      const status = fcmConfigStatus();
      if (!status.serviceAccount || !status.projectId) {
        return {
          ok: false,
          tokens: 0,
          pushed: 0,
          failed: 0,
          reason: `fcm_not_configured: serviceAccount=${status.serviceAccount} projectId=${status.projectId}`,
          steps: [{ step: "config", ok: false, detail: JSON.stringify(status) }],
        };
      }

      const r = await notifyUser(userId, {
        category: "general",
        title: "ILWIR test notification",
        body: "No Ego. Just ILWIR — this push confirms delivery on this device.",
        url: "/settings/notifications",
        source: "settings.test_push",
        // Unique per invocation so dedupe never suppresses the test.
        dedupeKey: `push_test:${userId}:${Date.now()}`,
      });

      return {
        ok: r.ok && r.pushed > 0,
        tokens: r.tokens,
        pushed: r.pushed,
        failed: r.failed,
        reason:
          r.pushed === 0
            ? r.tokens === 0
              ? "no_devices_registered"
              : "fcm_send_failed"
            : undefined,
        steps: r.steps,
      };
    } catch (e) {
      const msg = (e as Error)?.message ?? String(e);
      return {
        ok: false,
        tokens: 0,
        pushed: 0,
        failed: 0,
        reason: msg,
        steps: [{ step: "exception", ok: false, detail: msg }],
      };
    }
  });
