import { supabaseAdmin } from "@/integrations/supabase/client.server";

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
}): Promise<{ admins: number; delivered: boolean }> {
  try {
    const { notifyUsers } = await import("@/lib/notify.server");
    const { data: admins } = await supabaseAdmin
      .from("user_roles")
      .select("user_id")
      .eq("role", "admin");
    const ids = Array.from(
      new Set(
        ((admins ?? []) as Array<{ user_id: string }>).map((r) => r.user_id).filter(Boolean),
      ),
    );
    if (ids.length === 0) return { admins: 0, delivered: false };
    await notifyUsers({
      userIds: ids,
      category: "general",
      title: args.title,
      body: args.body,
      url: args.url,
      source: args.source ?? "notify-admins",
      event: args.event,
      dedupeKey: args.dedupeKey,
    });
    return { admins: ids.length, delivered: true };
  } catch (e) {
    console.warn("[notify-admins] failed", (e as Error).message);
    return { admins: 0, delivered: false };
  }
}
