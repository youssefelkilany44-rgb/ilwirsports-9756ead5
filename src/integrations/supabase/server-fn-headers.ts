// Global function middleware that attaches the current Supabase access
// token to every server-fn request, so `requireSupabaseAuth` can verify it.
// Client phase only — on the server the auth middleware reads the incoming
// request's Authorization header directly.
//
// Hydration race: on first paint the Supabase browser client may still be
// restoring the persisted session from storage. Without a short retry/backoff
// loop here, the very first server-fn call goes out without a Bearer token
// and `requireSupabaseAuth` throws 401 → blank screen / false auth-lapse.
// We wait up to ~600ms (4 attempts: 0, 50, 150, 400ms) for the session to
// hydrate before giving up and sending the request unauthenticated.
import { createMiddleware } from "@tanstack/react-start";
import { supabase } from "./client";

const RETRY_DELAYS_MS = [0, 50, 150, 400];

async function getAccessTokenWithRetry(): Promise<string | null> {
  for (let i = 0; i < RETRY_DELAYS_MS.length; i++) {
    if (RETRY_DELAYS_MS[i] > 0) {
      await new Promise((r) => setTimeout(r, RETRY_DELAYS_MS[i]));
    }
    try {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (token) return token;
    } catch {
      // ignore and retry
    }
  }
  return null;
}

export const attachSupabaseAuthHeader = createMiddleware({ type: "function" }).client(
  async ({ next }) => {
    if (typeof window === "undefined") return next();
    const token = await getAccessTokenWithRetry();
    if (token) {
      return next({ headers: { Authorization: `Bearer ${token}` } });
    }
    return next();
  },
);
