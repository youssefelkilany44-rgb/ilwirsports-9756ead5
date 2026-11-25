import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { FcmSendResult } from "./fcm.server";

export type FcmRegistration = {
  id: string;
  user_id: string;
  token: string;
  registration_version: string;
  platform: string | null;
};
type RpcClient = {
  rpc: (name: never, args: never) => PromiseLike<{ data: unknown; error: unknown }>;
};

/** Never delete by raw token or a provider message substring. A late rejection
 * belongs to the registration version originally read by this sender. */
export async function cleanupRejectedFcmRegistration(
  registration: FcmRegistration,
  result: FcmSendResult,
  db: RpcClient = supabaseAdmin,
): Promise<boolean> {
  if (
    result.ok ||
    result.outcome !== "rejected" ||
    result.invalidToken !== true ||
    result.status !== 404 ||
    result.error !== "fcm_unregistered" ||
    !registration.id ||
    !registration.user_id ||
    !registration.registration_version ||
    !registration.token
  )
    return false;
  const receipt = await db.rpc(
    "delete_stale_fcm_registration" as never,
    {
      p_id: registration.id,
      p_user_id: registration.user_id,
      p_token: registration.token,
      p_registration_version: registration.registration_version,
    } as never,
  );
  // A missing migration/read error retains the registration. Never fall back
  // to a broader delete, and never claim the cleanup succeeded.
  if (receipt.error || typeof receipt.data !== "boolean") return false;
  return receipt.data;
}
