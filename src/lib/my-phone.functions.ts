/**
 * Spec 017 FR-017-60 — save the signed-in user's own mobile number from
 * anywhere in the app (inline join card, settings). The join_session RPC
 * refuses with PHONE_REQUIRED when `profiles.phone` is empty, so the session
 * page captures the number inline instead of showing an error.
 *
 * Writes go through the caller's user-scoped client: the `profiles update
 * self` RLS policy (id = auth.uid()) is the authority — a user can only ever
 * set their own number. Validation runs on the server too (never trust the
 * client), using the same normaliser as Settings → Phone and the AI-call
 * pipeline, plus libphonenumber's per-country check.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { normalizeToE164, describeNormalizeError } from "@/lib/phone-e164";
import { isValidE164Phone } from "@/lib/phone-input";

export type SaveMyPhoneResult =
  | { ok: true; phone: string }
  | { ok: false; code: "invalid_phone" | "save_failed" | "unauthorized"; message: string };

/** Pure validation shared by the client card (live feedback) and the server. */
export function validateMobileNumber(raw: string): { ok: true; e164: string } | { ok: false; message: string } {
  const r = normalizeToE164(raw);
  if (!r.ok) return { ok: false, message: describeNormalizeError(r) };
  if (!isValidE164Phone(r.e164)) {
    return { ok: false, message: "That doesn't look like a real mobile number. Check the digits." };
  }
  return { ok: true, e164: r.e164 };
}

export const saveMyPhone = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { phone: string }) => z.object({ phone: z.string().trim().min(6).max(24) }).parse(d))
  .handler(async ({ data, context }): Promise<SaveMyPhoneResult> => {
    const { supabase, userId } = context as any;
    if (!userId) return { ok: false, code: "unauthorized", message: "Please sign in again." };
    const v = validateMobileNumber(data.phone);
    if (!v.ok) return { ok: false, code: "invalid_phone", message: v.message };
    const { error } = await supabase.from("profiles").update({ phone: v.e164 }).eq("id", userId);
    if (error) {
      console.error(JSON.stringify({ fn: "saveMyPhone", level: "error", userId, code: error.code, message: error.message }));
      return { ok: false, code: "save_failed", message: "Couldn't save your number. Please try again." };
    }
    return { ok: true, phone: v.e164 };
  });

/** True when the signed-in user already has a number on their profile. */
export const getMyPhoneStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase } = context as any;
    const { data, error } = await supabase.rpc("get_my_phone");
    if (error) return { known: false as const, hasPhone: null };
    const row = Array.isArray(data) ? (data[0] as any) : (data as any);
    const phone = typeof row?.phone === "string" ? row.phone.trim() : "";
    return { known: true as const, hasPhone: phone.length > 0 };
  });
