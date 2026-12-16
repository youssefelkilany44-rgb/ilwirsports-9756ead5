// Global function middleware that attaches the current Supabase access
// token to every server-fn request, so `requireSupabaseAuth` can verify it.
// Client phase only — on the server the auth middleware reads the incoming
// request's Authorization header directly.
//
// Hydration race: on first paint the Supabase browser client may still be
// restoring the persisted session from storage. Without a short retry/backoff
// loop here, the very first server-fn call goes out without a Bearer token
// and `requireSupabaseAuth` throws 401 → blank screen / false auth-lapse.
// We wait up to ~250ms (3 attempts: 0, 50, 200ms) for the session to
// hydrate before giving up and sending the request unauthenticated.
import { createMiddleware } from "@tanstack/react-start";
import { supabase } from "./client";
import { withTimeout } from "@/lib/timeout";

const RETRY_DELAYS_MS = [0, 50, 200];

// One-shot telemetry: log only the FIRST server-fn call that had to wait
// for the Supabase session to hydrate. Subsequent calls reuse the warm
// session and don't need to be reported.
let firstDelayLogged = false;

// Supabase persists the session under `sb-<ref>-auth-token`. If that key is not
// there, there is nothing to hydrate: the retry loop below would only sleep
// (~250ms per call) waiting for a session that cannot appear. That wait ran on
// every server fn for every signed-out visitor, including public reads.
function hasPersistedSession(): boolean {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.endsWith("-auth-token")) return true;
    }
  } catch {
    // storage blocked (private mode): fall through to the normal retry loop
    return true;
  }
  return false;
}

export async function getAccessTokenWithRetry(): Promise<string | null> {
  const start = typeof performance !== "undefined" ? performance.now() : Date.now();
  let attempts = 0;
  const persisted = hasPersistedSession();
  for (let i = 0; i < RETRY_DELAYS_MS.length; i++) {
    if (RETRY_DELAYS_MS[i] > 0) {
      await new Promise((r) => setTimeout(r, RETRY_DELAYS_MS[i]));
    }
    attempts++;
    try {
      const { data } = await withTimeout(supabase.auth.getSession(), 250, "server-fn auth header");
      const token = data.session?.access_token;
      if (token) {
        // Stop retrying immediately once a valid session is available.
        if (attempts > 1 && !firstDelayLogged) {
          firstDelayLogged = true;
          const waited =
            (typeof performance !== "undefined" ? performance.now() : Date.now()) - start;
          console.info("[server-fn] first call delayed waiting for Supabase session hydration", {
            attempts,
            waitedMs: Math.round(waited),
          });
          try {
            window.dispatchEvent(
              new CustomEvent("ilwir:server-fn-hydration-delay", {
                detail: { attempts, waitedMs: Math.round(waited) },
              }),
            );
          } catch {
            // ignore
          }
        }
        return token;
      }
    } catch {
      // ignore and retry
    }
    // The first attempt has already asked for the session. With nothing
    // persisted, the remaining attempts are pure sleep for a session that
    // cannot exist. Signed-in users keep the full retry protection.
    if (!persisted) return null;
  }
  return null;
}

/** Test-only: reset the one-shot telemetry flag. */
export function __resetHydrationTelemetryForTests() {
  firstDelayLogged = false;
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
