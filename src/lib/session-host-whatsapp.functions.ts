/**
 * Spec 034 R034-08 — player-controlled, per-session host WhatsApp consent.
 *
 * Not the existing platform review-link opt-in. Only the verified owner of
 * a phone number can opt in; only the CURRENT host of that session may open
 * a manual WhatsApp chat, and only for an active, unblocked participant.
 * No number is included in listSessionPayments or any roster response.
 * No automated outbound messages and no official payment state change.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { normalizeToE164 } from "@/lib/phone-e164";

const sessionInput = z.object({ session_id: z.string().uuid() });
const setInput = sessionInput.extend({ opted_in: z.boolean() });
const contactInput = sessionInput.extend({ participant_user_id: z.string().uuid() });
const db = supabaseAdmin as any;

export const HOST_WHATSAPP_NOT_AVAILABLE =
  "Direct WhatsApp contact is not available yet. Please use the private session chat.";

function validParticipant(row: any): boolean {
  return Boolean(row && ["joined", "attended"].includes(row.status) &&
    (!row.moderation_status || row.moderation_status === "active"));
}

async function findPlayer(sessionId: string, userId: string) {
  const { data, error } = await db.from("session_participants")
    .select("status, moderation_status, joined_at")
    .eq("session_id", sessionId).eq("user_id", userId).maybeSingle();
  if (error) throw new Error(HOST_WHATSAPP_NOT_AVAILABLE);
  return data;
}

async function getVerifiedPhone(userId: string): Promise<string | null> {
  const { data, error } = await db.from("profiles")
    .select("phone, phone_verified_at").eq("id", userId).maybeSingle();
  if (error || !data?.phone_verified_at || !data.phone) return null;
  const normalized = normalizeToE164(String(data.phone));
  return normalized.ok ? normalized.e164 : null;
}

/** The logged-in player may inspect only their OWN consent (no phone returned). */
export const getMyHostWhatsAppConsent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((value: unknown) => sessionInput.parse(value))
  .handler(async ({ data, context }) => {
    const userId = (context as any).userId as string;
    const [participant, phone, session] = await Promise.all([
      findPlayer(data.session_id, userId),
      getVerifiedPhone(userId),
      db.from("sessions").select("host_id").eq("id", data.session_id).maybeSingle(),
    ]);
    const { data: row, error } = await db.from("session_host_whatsapp_consents")
      .select("opted_in, host_user_id, opted_in_at").eq("session_id", data.session_id)
      .eq("user_id", userId).maybeSingle();
    if (error || session.error || !session.data) return { available: false, eligible: false, opted_in: false, phone_verified: !!phone };
    return {
      available: true,
      eligible: validParticipant(participant),
      opted_in: row?.opted_in === true && row?.host_user_id === session.data?.host_id && (!participant?.joined_at || !row?.opted_in_at || new Date(row.opted_in_at) >= new Date(participant.joined_at)),
      phone_verified: !!phone,
    };
  });

/** Off by default. Revoking is allowed after leaving a session, too. */
export const setMyHostWhatsAppConsent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((value: unknown) => setInput.parse(value))
  .handler(async ({ data, context }) => {
    const userId = (context as any).userId as string;
    const { data: session, error: sessionError } = await db.from("sessions")
      .select("host_id").eq("id", data.session_id).maybeSingle();
    if (sessionError || !session?.host_id) throw new Error("This session has no active host.");
    if (data.opted_in) {
      const participant = await findPlayer(data.session_id, userId);
      if (!validParticipant(participant)) throw new Error("Join the session before enabling host contact.");
      if (!await getVerifiedPhone(userId)) throw new Error("Verify your phone number before enabling WhatsApp contact.");
    }
    const now = new Date().toISOString();
    const { error } = await db.from("session_host_whatsapp_consents").upsert({
      session_id: data.session_id,
      user_id: userId,
      host_user_id: session.host_id,
      opted_in: data.opted_in,
      opted_in_at: data.opted_in ? now : null,
      revoked_at: data.opted_in ? null : now,
      updated_at: now,
    }, { onConflict: "session_id,user_id" });
    if (error) throw new Error(HOST_WHATSAPP_NOT_AVAILABLE);
    return { ok: true as const, opted_in: data.opted_in };
  });

/**
 * Host-only, on-click contact resolution. Never batch into payment lists or
 * cache in React Query. Must audit the access before returning phone digits.
 */
export const getHostPlayerWhatsAppContact = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((value: unknown) => contactInput.parse(value))
  .handler(async ({ data, context }) => {
    const hostId = (context as any).userId as string;
    const { data: session, error: sessionError } = await db.from("sessions")
      .select("id, host_id, status").eq("id", data.session_id).maybeSingle();
    if (sessionError || !session || session.host_id !== hostId) {
      throw new Error("Only the session host can contact players.");
    }
    if (session.status === "cancelled" || session.status === "completed") {
      return { ok: false as const, reason: "session_ended" as const };
    }
    const participant = await findPlayer(data.session_id, data.participant_user_id);
    if (!validParticipant(participant)) {
      return { ok: false as const, reason: "not_participating" as const };
    }
    const { data: consent, error: consentError } = await db.from("session_host_whatsapp_consents")
      .select("opted_in, host_user_id, opted_in_at").eq("session_id", data.session_id)
      .eq("user_id", data.participant_user_id).maybeSingle();
    if (consentError) return { ok: false as const, reason: "unavailable" as const };
    if (consent?.opted_in !== true || consent.host_user_id !== hostId ||
        (participant?.joined_at && consent?.opted_in_at && new Date(consent.opted_in_at) < new Date(participant.joined_at))) {
      return { ok: false as const, reason: "not_opted_in" as const };
    }
    const phone = await getVerifiedPhone(data.participant_user_id);
    if (!phone) return { ok: false as const, reason: "phone_unverified" as const };
    const { error: auditError } = await db.from("session_host_whatsapp_contact_audit").insert({
      session_id: data.session_id,
      actor_host_id: hostId,
      target_user_id: data.participant_user_id,
      action: "whatsapp_contact_opened",
    });
    if (auditError) return { ok: false as const, reason: "unavailable" as const };
    return { ok: true as const, phone_e164: phone };
  });
