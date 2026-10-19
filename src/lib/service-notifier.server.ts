import type { NotifyAdminLike } from "@/lib/notify-best-effort";

/**
 * The only RPC the service-role notifier may run. create_notification is service-role
 * only (20260608172613), so a caller's own client cannot write a bell row for another
 * user; this adapter is how those rows get written.
 */
export const SERVICE_NOTIFY_RPC = "create_notification";

/**
 * Service-role adapter for notifyCustomerBestEffort. Any function other than
 * create_notification is refused before the service-role client is loaded, so this
 * cannot serve as a general service-role channel. The client loads on first use, so
 * importing this module never touches it.
 */
export const serviceNotifier: NotifyAdminLike = {
  rpc: async (fn, args) => {
    if (fn !== SERVICE_NOTIFY_RPC) {
      return { data: null, error: { message: `serviceNotifier refuses ${fn}` } };
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    return (supabaseAdmin as any).rpc(fn, args);
  },
};
