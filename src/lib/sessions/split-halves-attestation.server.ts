/**
 * Spec036 A102: create a short-lived, single-use DB certificate *only*
 * after verifying the private host QR bytes on this authenticated server.
 *
 * The authenticated user cannot write or list certificates. A SECURITY
 * DEFINER SQL wrapper consumes an exact user/action/session/URL/price match
 * in the same transaction as the canonical booking operation.
 *
 * Import from server functions only. Never expose supabaseAdmin to browsers.
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { assertOwnedStaticDuitNowQr } from "@/lib/sessions/split-halves-qr.server";

type AttestationRequest = {
  actorUserId: string;
  action: "create" | "edit";
  sessionId?: string | null;
  paymentQrUrl: string | null;
  fullAmountCents: number;
  /** Canonical complete RPC input. The SQL wrapper checks JSONB equality. */
  requestArgs: Record<string, unknown>;
};

export function validSplitHalvesAttestationRequest(
  request: AttestationRequest,
): boolean {
  const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
  return uuid.test(request.actorUserId) &&
    (request.action === "create"
      ? request.sessionId == null
      : typeof request.sessionId === "string" && uuid.test(request.sessionId)) &&
    Number.isSafeInteger(request.fullAmountCents) &&
    request.fullAmountCents >= 0 &&
    request.fullAmountCents <= 100_000 &&
    request.requestArgs !== null && typeof request.requestArgs === "object" &&
    !Array.isArray(request.requestArgs) &&
    (request.fullAmountCents === 0 || !!request.paymentQrUrl);
}

export async function issueSplitHalvesAttestation(
  request: AttestationRequest,
): Promise<string> {
  if (!validSplitHalvesAttestationRequest(request)) {
    throw new Error("SPLIT_HALVES_ATTESTATION_INPUT_INVALID");
  }

  const qrHash = request.fullAmountCents > 0
    ? (await assertOwnedStaticDuitNowQr(
      request.paymentQrUrl,
      request.actorUserId,
      request.sessionId,
    )).sha256
    : null;
  // PostgreSQL owns ID generation and expiry (now() + 2min), not the client.
  const { data, error } = await supabaseAdmin
    .from("session_split_halves_attestations" as never)
    .insert({
      actor_user_id: request.actorUserId,
      action: request.action,
      session_id: request.sessionId ?? null,
      payment_qr_url: request.paymentQrUrl,
      full_amount_cents: request.fullAmountCents,
      request_args: request.requestArgs,
      verified_qr_sha256: qrHash,
    } as never)
    .select("id")
    .single() as { data: { id: string } | null; error: { message: string } | null };
  if (error || !data?.id) {
    throw new Error("SPLIT_HALVES_ATTESTATION_UNAVAILABLE");
  }
  return data.id;
}
