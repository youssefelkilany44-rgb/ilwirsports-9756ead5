/**
 * Phase C — one write path for device push tokens.
 *
 * `claim_fcm_token` (migration 20261019120000) moves a token to the signed-in
 * account, so a phone shared by two accounts no longer fails with the RLS
 * "USING expression" refusal on fcm_tokens. Until that migration is live the
 * RPC is missing (PGRST202 / 42883) and we fall back to the historical upsert,
 * which still works for the common single-account device.
 *
 * Raw database text never reaches the UI: callers get a stable message.
 */
export type ClaimFcmTokenInput = {
  userId: string;
  token: string;
  platform: string;
  userAgent: string | null;
};

export const FCM_PERSIST_FAILED_MESSAGE =
  "This device couldn't be registered for notifications. Tap Retry, or sign out and back in.";

function isMissingFunction(error: { code?: string | null; message?: string | null } | null): boolean {
  if (!error) return false;
  return (
    ["PGRST202", "42883"].includes(error.code ?? "") ||
    /could not find the function|function .*claim_fcm_token/i.test(error.message ?? "")
  );
}

export async function claimFcmToken(
  supabase: any,
  input: ClaimFcmTokenInput,
): Promise<{ ok: true } | { ok: false; code: string | null; message: string }> {
  const { error } = await supabase.rpc("claim_fcm_token", {
    _token: input.token,
    _platform: input.platform,
    _user_agent: input.userAgent,
  });
  if (!error) return { ok: true };

  if (isMissingFunction(error)) {
    const { error: upErr } = await supabase.from("fcm_tokens").upsert(
      {
        user_id: input.userId,
        token: input.token,
        platform: input.platform,
        user_agent: input.userAgent,
        last_seen_at: new Date().toISOString(),
      } as never,
      { onConflict: "token" },
    );
    if (!upErr) return { ok: true };
    return { ok: false, code: upErr.code ?? null, message: FCM_PERSIST_FAILED_MESSAGE };
  }
  return { ok: false, code: error.code ?? null, message: FCM_PERSIST_FAILED_MESSAGE };
}
