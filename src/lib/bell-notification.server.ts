import { supabaseAdmin } from "@/integrations/supabase/client.server";

/**
 * In-app bell row for a user. `notifications` has no INSERT policy for clients,
 * and `create_notification` is service-role only (20260608172613), so a caller's
 * own client can never write this row: the insert was refused and nothing said
 * so. This is the one path that works, and it is best-effort: a failure is
 * logged with its tag and returns false. It never throws, because the mutation
 * it follows has already committed.
 */
export interface BellNotification {
  userId: string;
  type: string;
  title: string;
  body?: string | null;
  link?: string | null;
  logTag: string;
}

export async function createBellNotification(n: BellNotification): Promise<boolean> {
  try {
    // Optional arguments go as undefined: the generated RPC types take optional
    // strings, and the SQL defaults are NULL, so an omitted key is the same call.
    const { error } = await supabaseAdmin.rpc("create_notification", {
      _user_id: n.userId,
      _type: n.type,
      _title: n.title,
      _body: n.body ?? undefined,
      _link: n.link ?? undefined,
    });
    if (error) {
      console.error(`Non-fatal [${n.logTag}]: create_notification failed`, error.message);
      return false;
    }
    return true;
  } catch (e) {
    console.error(`Non-fatal [${n.logTag}]: create_notification threw`, e);
    return false;
  }
}
