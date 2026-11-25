import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { FcmSendResult } from "./fcm.server";

const FcmRegistrationSchema = z.object({
  id: z.string().uuid(),
  user_id: z.string().uuid(),
  token: z
    .string()
    .min(1)
    .refine((token) => token.trim().length > 0),
  registration_version: z.string().uuid(),
  platform: z.string().nullable(),
});
export type FcmRegistration = z.infer<typeof FcmRegistrationSchema>;

/** A missing candidate column or malformed row is unavailable evidence, never
 * an empty inventory. Keep provider tokens out of parser errors and logs. */
export function parseFcmRegistrations(raw: unknown): FcmRegistration[] {
  const result = z.array(FcmRegistrationSchema).safeParse(raw);
  if (!result.success) throw new Error("fcm_registration_data_unavailable");
  return result.data;
}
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
