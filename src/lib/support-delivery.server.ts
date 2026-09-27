import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fcmConfigStatus, sendFcmMessage } from "@/lib/fcm.server";
import { sendTransactionalEmailServer } from "@/lib/email/send.server";

export type SupportJob = {
  id: string;
  user_id: string;
  notification_id: string;
  history_id: string;
  channel: "push" | "email";
  lease_id: string;
  attempts: number;
  accepted_token_ids: string[];
};

export function supportQuietNow(prefs: Record<string, unknown>, now = new Date()): boolean {
  const start = prefs.notif_quiet_start;
  const end = prefs.notif_quiet_end;
  if (typeof start !== "string" || typeof end !== "string" || start === end) return false;
  const formatLocal = (timeZone: string) =>
    new Intl.DateTimeFormat("en-GB", {
      timeZone,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    }).format(now);
  const timeZone =
    typeof prefs.reminder_timezone === "string" ? prefs.reminder_timezone : "Asia/Kuala_Lumpur";
  let local: string;
  try {
    local = formatLocal(timeZone);
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    local = formatLocal("Asia/Kuala_Lumpur");
  }
  return start < end ? local >= start && local < end : local >= start || local < end;
}

/** Drained by the existing cron endpoint. No message bodies or tokens in logs. */
export async function dispatchSupportDeliveries(): Promise<number> {
  const db: SupabaseClient = supabaseAdmin;
  const { data: jobs, error } = await db.rpc("claim_support_deliveries");
  if (error) throw new Error(`support_claim_failed:${error.code ?? "database"}`);
  let accepted = 0;
  for (const job of (jobs ?? []) as SupportJob[]) {
    async function save(patch: Record<string, unknown>) {
      const result = await db
        .from("support_delivery_jobs")
        .update(patch)
        .eq("id", job.id)
        .eq("lease_id", job.lease_id)
        .eq("status", "sending")
        .gt("lease_until", new Date().toISOString())
        .select("id")
        .maybeSingle();
      if (result.error || !result.data) throw new Error("support_lease_or_write_failed");
    }
    try {
      const { data: prefs, error: prefsError } = await db
        .from("profiles_private")
        .select(
          "notif_messages, notif_support_email, notif_quiet_start, notif_quiet_end, reminder_timezone",
        )
        .eq("id", job.user_id)
        .maybeSingle();
      if (prefsError) throw new Error("support_preferences_unavailable");
      if (
        (job.channel === "email" ? prefs?.notif_support_email : prefs?.notif_messages) === false
      ) {
        await save({ status: "suppressed", last_error: "recipient_preference" });
        continue;
      }
      if (supportQuietNow(prefs ?? {})) {
        await save({
          status: "queued",
          attempts: job.attempts - 1,
          next_attempt_at: new Date(Date.now() + 15 * 60_000).toISOString(),
          last_error: "quiet_hours",
        });
        continue;
      }
      const { data: notice, error: noticeError } = await db
        .from("notifications")
        .select("title, body, link")
        .eq("id", job.notification_id)
        .eq("user_id", job.user_id)
        .single();
      if (noticeError || !notice) throw new Error("support_notification_unavailable");
      if (job.channel === "email") {
        const { data, error: userError } = await supabaseAdmin.auth.admin.getUserById(job.user_id);
        if (userError || !data.user?.email) throw new Error("support_email_unavailable");
        let timer: ReturnType<typeof setTimeout> | undefined;
        const result = await Promise.race([
          sendTransactionalEmailServer({
            templateName: "event-notification",
            recipientEmail: data.user.email,
            idempotencyKey: `support:${job.id}`,
            templateData: { title: notice.title, body: notice.body, url: notice.link },
          }),
          new Promise<never>((_, reject) => {
            timer = setTimeout(() => reject(new Error("support_email_timeout")), 20000);
          }),
        ]).finally(() => clearTimeout(timer));
        if (!result.sent) {
          if (result.reason === "suppressed") {
            await save({ status: "suppressed", last_error: "provider_suppressed" });
            continue;
          }
          throw new Error("support_email_send_failed");
        }
      } else {
        const config = fcmConfigStatus();
        if (!config.serviceAccount || !config.projectId)
          throw new Error("support_fcm_not_configured");
        const { data: tokens, error: tokenError } = await db
          .from("fcm_tokens")
          .select("id, token")
          .eq("user_id", job.user_id);
        if (tokenError) throw new Error("support_tokens_unavailable");
        if (!tokens?.length) {
          await save({ status: "suppressed", last_error: "no_device" });
          continue;
        }
        const done = new Set(job.accepted_token_ids);
        for (const token of tokens) {
          if (done.has(token.id)) continue;
          await save({ lease_until: new Date(Date.now() + 5 * 60_000).toISOString() });
          const destination = new URL(notice.link, "https://ilwirsports.app");
          if (
            destination.origin !== "https://ilwirsports.app" ||
            !/^\/(admin\/support\/|settings\/support\/contact)/.test(destination.pathname)
          ) {
            throw new Error("support_destination_invalid");
          }
          const result = await sendFcmMessage({
            token: token.token,
            title: notice.title,
            body: notice.body,
            url: destination.href,
            notificationId: job.history_id,
            category: "messages",
          });
          if (!result.ok) {
            if (/UNREGISTERED|registration-token-not-registered/i.test(result.error ?? "")) {
              const deleted = await db
                .from("fcm_tokens")
                .delete()
                .eq("id", token.id)
                .eq("user_id", job.user_id);
              if (deleted.error) throw new Error("support_token_cleanup_failed");
              continue;
            }
            throw new Error("support_fcm_send_failed");
          }
          done.add(token.id);
          await save({ accepted_token_ids: [...done] });
        }
        if (!done.size) {
          await save({ status: "suppressed", last_error: "no_valid_device" });
          continue;
        }
      }
      await save({ status: "accepted", last_error: null });
      accepted++;
    } catch (failure) {
      // Stable codes only. A crash after provider acceptance can redeliver FCM;
      // email has a provider idempotency key. Neither is device-receipt proof.
      await save({
        status: job.attempts >= 5 ? "failed" : "queued",
        next_attempt_at: new Date(Date.now() + 60_000 * 2 ** job.attempts).toISOString(),
        last_error:
          failure instanceof Error && /^support_/.test(failure.message)
            ? failure.message
            : "support_dispatch_failed",
      });
    }
  }
  return accepted;
}
