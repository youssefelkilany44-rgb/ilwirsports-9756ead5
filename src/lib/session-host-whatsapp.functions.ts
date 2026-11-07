/**
 * Spec 034 — host contact for a saved, valid profile phone.
 * The current session host may open an editable WhatsApp draft for an active,
 * unblocked player. No new opt-in switch is required when a number is saved
 * through onboarding, the join flow or profile settings. An explicit player
 * opt-out always wins. No phone is included in listings; each access is audited.
 * This is not platform transactional-message consent and never sends a message.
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

async function getSavedPhone(userId: string): Promise<string | null> {
  const { data, error } = await db.from("profiles")
    .select("phone").eq("id", userId).maybeSingle();
  if (error || !data?.phone) return null;
  const normalized = normalizeToE164(String(data.phone));
  return normalized.ok ? normalized.e164 : null;
}

/** The logged-in player may inspect only their OWN saved-phone contact preference (no phone returned). */
export const getMyHostWhatsAppConsent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((value: unknown) => sessionInput.parse(value))
  .handler(async ({ data, context }) => {
    const userId = (context as any).userId as string;
    const [participant, phone, session] = await Promise.all([
      findPlayer(data.session_id, userId),
      getSavedPhone(userId),
      db.from("sessions").select("host_id").eq("id", data.session_id).maybeSingle(),
    ]);
    const { data: row, error } = await db.from("session_host_whatsapp_consents")
      .select("opted_in").eq("session_id", data.session_id)
      .eq("user_id", userId).maybeSingle();
    if (error || session.error || !session.data) return { available: false, eligible: false, opted_in: false, phone_saved: !!phone };
    return {
      available: true,
      eligible: validParticipant(participant),
      // No row = normal host contact for a saved phone. Explicit off always wins.
      opted_in: Boolean(phone) && row?.opted_in !== false,
      phone_saved: !!phone,
    };
  });

/** Saved phone is enabled by default; explicit opt-out is persisted and reversible. */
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
      if (!await getSavedPhone(userId)) throw new Error("Save a valid phone number in your profile for WhatsApp contact.");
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
    // Existing explicit opt-outs are respected, but a missing consent row
    // does not stop the host using a phone saved for session coordination.
    const { data: preference, error: preferenceError } = await db.from("session_host_whatsapp_consents")
      .select("opted_in").eq("session_id", data.session_id)
      .eq("user_id", data.participant_user_id).maybeSingle();
    if (preferenceError) return { ok: false as const, reason: "unavailable" as const };
    if (preference?.opted_in === false) {
      return { ok: false as const, reason: "contact_disabled" as const };
    }
    const phone = await getSavedPhone(data.participant_user_id);
    if (!phone) return { ok: false as const, reason: "phone_missing" as const };
    const { error: auditError } = await db.from("session_host_whatsapp_contact_audit").insert({
      session_id: data.session_id,
      actor_host_id: hostId,
      target_user_id: data.participant_user_id,
      action: "whatsapp_contact_opened",
    });
    if (auditError) return { ok: false as const, reason: "unavailable" as const };
    return { ok: true as const, phone_e164: phone };
  });
