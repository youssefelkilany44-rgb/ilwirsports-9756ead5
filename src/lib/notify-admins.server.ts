import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { ADMIN_AUTHORITY_ROLES, dedupeAdminRecipients } from "@/lib/admin-recipients";

/**
 * 021 T027 — the named recipient contract: admin ∪ super_admin, once per user.
 * A thin wrapper over the shared seam (dedupeAdminRecipients); it adds no logic of its own,
 * so there is exactly one definition of who an admin-wide alert reaches.
 */
export async function listAdminRecipientIds(client: any = supabaseAdmin): Promise<string[]> {
  const { data, error } = await client
    .from("user_roles")
    .select("user_id, role")
    .in("role", ADMIN_AUTHORITY_ROLES);
  if (error) throw new Error(error.message);
  return dedupeAdminRecipients((data ?? []) as Array<{ user_id: string; role: string }>);
}

/**
 * Canonical "the owner should know about this" fan-out.
 *
 * Sends an in-app + push notification (respecting each admin's prefs, via
 * notifyUsers) to every user holding the `admin` role. Best-effort: it never
 * throws, so a notification failure can never break the caller (e.g. a paid
 * order must still complete even if the admin ping fails).
 *
 * Pass a stable `dedupeKey` (e.g. `admin_store_sale:<orderId>`) so webhook
 * retries don't double-notify.
 */
export async function notifyAdmins(args: {
  title: string;
  body: string;
  url: string;
  dedupeKey: string;
  event?: string;
  source?: string;
  /**
   * ALSO send a transactional email to every admin (in addition to push/in-app),
   * regardless of whether they have a registered device. Use for business-critical
   * events like a new paid order — the owner must never miss a sale because their
   * device push happened to be unregistered. Mirrors how Shopify/Woo email the
   * merchant on every order. Best-effort and per-admin idempotent.
   */
  alsoEmail?: boolean;
}): Promise<{ admins: number; delivered: boolean; emailed: number }> {
  try {
    // 021 T027 — the shared recipient seam: admin ∪ super_admin, once per user, scoped roles out.
    const { data: admins, error: rolesError } = await supabaseAdmin
      .from("user_roles")
      .select("user_id, role")
      .in("role", ADMIN_AUTHORITY_ROLES);
    if (rolesError) throw new Error(rolesError.message);
    const ids = dedupeAdminRecipients(
      ((admins ?? []) as Array<{ user_id: string; role: string }>).filter((r) => r.user_id),
    );
    if (ids.length === 0) return { admins: 0, delivered: false, emailed: 0 };
    let delivered = false;
    try {
      const { notifyUsers } = await import("@/lib/notify.server");
      const notification = await notifyUsers({
        userIds: ids,
        category: "general",
        title: args.title,
        body: args.body,
        url: args.url,
        source: args.source ?? "notify-admins",
        event: args.event,
        dedupeKey: args.dedupeKey,
        suppressEmailFallback: args.alsoEmail === true,
      });
      delivered = notification.ok === true;
    } catch (e) {
      console.warn("[notify-admins] push/history failed", (e as Error).message);
    }

    let emailed = 0;
    if (args.alsoEmail) {
      // Guaranteed email channel — independent of the push/email-XOR fallback
      // in notifyUsers. Reuses the shared event-notification template.
      const { sendTransactionalEmailServer } = await import("@/lib/email/send.server");
      const absoluteUrl = /^https?:\/\//i.test(args.url)
        ? args.url
        : `https://ilwirsports.app${args.url.startsWith("/") ? "" : "/"}${args.url}`;
      for (const uid of ids) {
        try {
          const { data } = await supabaseAdmin.auth.admin.getUserById(uid);
          const to = data?.user?.email;
          if (!to) continue;
          const res = await sendTransactionalEmailServer({
            templateName: "event-notification",
            recipientEmail: to,
            templateData: { title: args.title, body: args.body, url: absoluteUrl },
            // Per-admin + per-event idempotency so webhook retries can't double-send.
            idempotencyKey: `${args.dedupeKey}:email:${uid}`,
          });
          if (res.sent) emailed += 1;
        } catch {
          /* best-effort per admin — a single email failure never blocks the rest */
        }
      }
    }
    // This confirms queue/history acceptance, not device receipt.
    return { admins: ids.length, delivered, emailed };
  } catch (e) {
    console.warn("[notify-admins] failed", (e as Error).message);
    return { admins: 0, delivered: false, emailed: 0 };
  }
}
