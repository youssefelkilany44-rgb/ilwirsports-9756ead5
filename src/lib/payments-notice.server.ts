/**
 * Server-only helper that builds the structured payment notification using
 * only DB-derived values (no client input is trusted) and posts it as a
 * `system` message in the private payment thread between the participant
 * and the host. Idempotent — safe to call on re-uploads (it skips when a
 * prior notice already exists for this thread).
 *
 * Lives in a `.server.ts` file so it can be imported both by the
 * `*.functions.ts` server-fn module and by integration tests without
 * accidentally pulling the admin Supabase client into client bundles.
 */
import { fetchProfilesByIds } from "@/lib/profile-cache.server";

export async function postPaymentNotice(
  supabase: any,
  paymentId: string,
  participantUserId: string,
): Promise<{ posted: boolean; reason?: string; reference_id?: string | null }> {
  const { data: pay } = await supabase
    .from("participant_payments")
    .select(
      "id, session_id, user_id, amount_cents, reference_id, sessions:session_id(title, venue_name, start_at, fee_cents, currency, host_id)",
    )
    .eq("id", paymentId)
    .single();
  if (!pay) return { posted: false, reason: "payment_not_found" };

  // Skip if a system notice already exists for this thread (re-uploads).
  const { data: existing } = await supabase
    .from("payment_messages")
    .select("id")
    .eq("session_id", pay.session_id)
    .eq("participant_id", pay.user_id)
    .eq("kind", "system")
    .ilike("body", "Hi%")
    .limit(1);
  if (existing && existing.length > 0) {
    return { posted: false, reason: "already_posted", reference_id: pay.reference_id };
  }

  const sess = (pay as any).sessions ?? {};
  const ids = [participantUserId, sess.host_id].filter(Boolean);
  const profMap = ids.length
    ? await fetchProfilesByIds(supabase, ids)
    : new Map<string, any>();
  const playerName =
    profMap.get(participantUserId)?.display_name ||
    profMap.get(participantUserId)?.username ||
    "Player";
  const hostName =
    profMap.get(sess.host_id)?.display_name ||
    profMap.get(sess.host_id)?.username ||
    "Admin";

  const cents = pay.amount_cents ?? sess.fee_cents ?? 0;
  const amount = (cents / 100).toFixed(2);
  const currency = sess.currency || "MYR";
  const dateStr = sess.start_at
    ? new Date(sess.start_at).toISOString().slice(0, 10)
    : "TBA";

  const body =
    `Hi ${hostName}, I've registered and completed payment for this session.\n\n` +
    `Session: ${sess.title ?? "Session"}\n` +
    `Venue: ${sess.venue_name ?? "TBA"}\n` +
    `Date: ${dateStr}\n` +
    `Player Name: ${playerName}\n` +
    `Reference ID: ${pay.reference_id ?? "—"}\n` +
    `Fee Paid: ${currency} ${amount}\n\n` +
    `My payment receipt has been uploaded successfully inside ILWIR for verification. ` +
    `Please review and confirm my payment approval when available.\n\n` +
    `JazakAllahu khair 🤝⚽`;

  await supabase.from("payment_messages").insert({
    session_id: pay.session_id,
    participant_id: pay.user_id,
    sender_id: participantUserId,
    kind: "system",
    body,
  });

  return { posted: true, reference_id: pay.reference_id };
}
