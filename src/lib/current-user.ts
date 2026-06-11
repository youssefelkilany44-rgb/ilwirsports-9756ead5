/**
 * Race-free reads of the current Supabase user/session.
 *
 * Always prefer these over `supabase.auth.getSession()` /
 * `supabase.auth.getUser()` outside the auth-integration layer — they
 * await `authBoot.ready()` (≤900ms hard timeout) and then read the
 * canonical, single-source-of-truth state. This eliminates the cold-start
 * race where a freshly-mounted module calls `getSession()` before
 * Supabase has restored its session from `localStorage`.
 */
import type { Session } from "@supabase/supabase-js";
import { authBoot } from "@/lib/auth-boot";

export async function currentUserId(): Promise<string | null> {
  await authBoot.ready();
  return authBoot.getState().user?.id ?? null;
}

export async function currentSession(): Promise<Session | null> {
  await authBoot.ready();
  return authBoot.getState().session;
}
