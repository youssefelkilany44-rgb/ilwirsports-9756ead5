/**
 * Phone OTP — STUB.
 *
 * Phone verification is intentionally OFF in this pass: no Twilio, no
 * WhatsApp Business, no paid provider. The user's number is collected as a
 * profile field only (profiles.phone, profiles.phone_verified_at = NULL).
 *
 * These server-fn stubs exist so the UI + call sites can be wired now, and
 * the provider can be plugged in later (Twilio Verify, MessageBird, or
 * WhatsApp Cloud API) without touching any caller. When you wire a provider:
 *   1. Replace the body of `sendPhoneOtp.handler` with the provider call.
 *   2. Replace the body of `verifyPhoneOtp.handler` with the provider check
 *      and on success update profiles.phone_verified_at = now().
 *   3. Use SMS_OTP_TEMPLATE / WHATSAPP_OTP_TEMPLATE from
 *      `@/lib/branded-otp` for the message body.
 */
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const E164 = /^\+[1-9]\d{6,14}$/;

export const sendPhoneOtp = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { phone: string; channel?: "sms" | "whatsapp" }) => {
    if (!E164.test(input.phone)) {
      throw new Error("Phone must be in E.164 format, e.g. +60123456789");
    }
    return { phone: input.phone, channel: input.channel ?? "sms" };
  })
  .handler(async ({ data }) => {
    // TODO(phone-verify): wire to WhatsApp Business / Twilio Verify here.
    // For now we intentionally do NOT call any paid provider. Return a
    // structured "stubbed" response so callers can short-circuit cleanly.
    return {
      ok: false as const,
      stubbed: true as const,
      phone: data.phone,
      channel: data.channel,
      reason: "phone_verification_disabled",
    };
  });

export const verifyPhoneOtp = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { phone: string; code: string }) => {
    if (!E164.test(input.phone)) throw new Error("Invalid phone");
    if (!/^\d{4,8}$/.test(input.code)) throw new Error("Invalid code");
    return input;
  })
  .handler(async () => {
    // TODO(phone-verify): replace with provider check + set
    // profiles.phone_verified_at = now() on success.
    return {
      ok: false as const,
      stubbed: true as const,
      reason: "phone_verification_disabled",
    };
  });
