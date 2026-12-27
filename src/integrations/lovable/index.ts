/**
 * OAuth entry point for Google and Apple sign-in.
 *
 * This file replaces the Lovable OAuth broker wrapper that used to live here.
 * The broker ran the provider handshake on Lovable's domain and redirected back
 * to /auth/callback with Supabase access and refresh tokens; it never issued
 * tokens of its own. Supabase's own OAuth runs the same handshake against this
 * project and returns through /auth/callback with a `code`, which the callback
 * already exchanges via exchangeCodeForSession.
 *
 * The exported shape is deliberately unchanged, so every call site keeps
 * passing `redirect_uri: <origin>/auth/callback` and keeps reading
 * `result.error`.
 *
 * Requires on the Supabase project: the Google provider enabled with a client
 * id and secret, the Apple provider enabled with a Services ID, Team ID, Key ID
 * and .p8, and both callback origins in the redirect allowlist.
 *
 * Apple: sign-in will not work until an Apple Developer account supplies those
 * credentials. We cannot produce them.
 */
import { supabase } from "../supabase/client";
import { stashDeepLink } from "@/lib/deferred-deeplink";
import { sanitizeLoginRedirect } from "@/lib/redirect-allowlist";

type OAuthProvider = "google" | "apple" | "microsoft" | "lovable";

type SignInOptions = {
  redirect_uri?: string;
  extraParams?: Record<string, string>;
};

/** The providers this app actually offers, in Supabase's naming. */
const SUPABASE_PROVIDER: Partial<Record<OAuthProvider, "google" | "apple">> = {
  google: "google",
  apple: "apple",
};

/**
 * Keep the OAuth `redirect_to` URL exact (`<origin>/auth/callback`, no query).
 * Supabase matches it against the redirect allowlist, which lists the callback
 * without a query string; a `?next=` tail can miss the allowlist and drop the
 * whole flow. The intended destination is returned separately and stashed in
 * the deferred deep-link slot that /auth/callback already reads.
 */
export function stripOAuthCallbackNext(
  rawRedirect: string,
  origin: string,
): { redirectTo: string; next: string | null } {
  try {
    const callback = new URL(rawRedirect, origin || "https://ilwirsports.app");
    const next = callback.searchParams.get("next");
    if (!next) return { redirectTo: rawRedirect, next: null };
    callback.searchParams.delete("next");
    return { redirectTo: callback.toString(), next };
  } catch {
    return { redirectTo: rawRedirect, next: null };
  }
}

export const lovable = {
  auth: {
    signInWithOAuth: async (provider: OAuthProvider, opts?: SignInOptions) => {
      const mapped = SUPABASE_PROVIDER[provider];
      if (!mapped) {
        return { error: new Error(`Unsupported OAuth provider: ${provider}`) };
      }

      const origin = typeof window === "undefined" ? "" : window.location.origin;
      const rawRedirect = opts?.redirect_uri ?? `${origin}/auth/callback`;
      const { redirectTo, next } = stripOAuthCallbackNext(
        rawRedirect,
        origin || "https://ilwirsports.app",
      );
      if (next) {
        const safeNext = sanitizeLoginRedirect(next);
        if (safeNext && safeNext !== "/") {
          try {
            stashDeepLink({ kind: "generic", href: safeNext });
          } catch { /* storage denied: callback still falls back to "/" */ }
        }
      }

      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: mapped,
        options: {
          redirectTo,
          ...(opts?.extraParams ? { queryParams: opts.extraParams } : {}),
        },
      });

      if (error) return { error };
      return { redirected: true as const, url: data?.url ?? null };
    },
  },
};
