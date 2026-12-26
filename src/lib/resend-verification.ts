import { supabase } from "@/integrations/supabase/client";
import { authOrigin } from "@/lib/auth-origin";

// Client-side rate limit. Backend rate limiting isn't available on this
// stack — these are best-effort guards stored per-email in localStorage so
// the same limit applies across login, forgot-password, and reset-password.
export const RESEND_COOLDOWN_SECONDS = 60;
export const RESEND_MAX_PER_WINDOW = 5;
export const RESEND_WINDOW_MS = 60 * 60 * 1000; // 1 hour

type ResendLog = { last: number; times: number[] };

function key(email: string) {
  return `ilwir:resend:${email.toLowerCase()}`;
}

export function readResendLog(email: string): ResendLog {
  if (typeof window === "undefined") return { last: 0, times: [] };
  try {
    const raw = localStorage.getItem(key(email));
    if (!raw) return { last: 0, times: [] };
    const parsed = JSON.parse(raw) as ResendLog;
    return {
      last: parsed.last ?? 0,
      times: (parsed.times ?? []).filter((t) => Date.now() - t < RESEND_WINDOW_MS),
    };
  } catch {
    return { last: 0, times: [] };
  }
}

function writeResendLog(email: string, log: ResendLog) {
  try {
    localStorage.setItem(key(email), JSON.stringify(log));
  } catch {
    /* ignore */
  }
}

/** Record that an auth email (reset link, verification, code) was just sent. */
export function recordResendSend(email: string, now = Date.now()): void {
  const log = readResendLog(email);
  writeResendLog(email, {
    last: now,
    times: [...log.times.filter((t) => now - t < RESEND_WINDOW_MS), now],
  });
}

export function getCooldownSeconds(email: string): number {
  const log = readResendLog(email);
  return Math.max(0, Math.ceil((log.last + RESEND_COOLDOWN_SECONDS * 1000 - Date.now()) / 1000));
}

export type ResendResult =
  | { ok: true }
  | { ok: false; reason: "cooldown"; waitSeconds: number }
  | { ok: false; reason: "quota" }
  | { ok: false; reason: "error"; message: string };

export async function resendVerificationEmail(email: string): Promise<ResendResult> {
  const log = readResendLog(email);
  const sinceLast = Date.now() - log.last;
  if (sinceLast < RESEND_COOLDOWN_SECONDS * 1000) {
    return {
      ok: false,
      reason: "cooldown",
      waitSeconds: Math.ceil((RESEND_COOLDOWN_SECONDS * 1000 - sinceLast) / 1000),
    };
  }
  if (log.times.length >= RESEND_MAX_PER_WINDOW) {
    return { ok: false, reason: "quota" };
  }
  const { error } = await supabase.auth.resend({
    type: "signup",
    email,
    options: { emailRedirectTo: `${authOrigin()}/auth/callback` },
  });
  if (error) return { ok: false, reason: "error", message: error.message };
  recordResendSend(email);
  return { ok: true };
}
