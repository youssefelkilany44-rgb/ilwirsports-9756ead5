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

export const lovable = {
  auth: {
    signInWithOAuth: async (provider: OAuthProvider, opts?: SignInOptions) => {
      const mapped = SUPABASE_PROVIDER[provider];
      if (!mapped) {
        return { error: new Error(`Unsupported OAuth provider: ${provider}`) };
      }

      const origin = typeof window === "undefined" ? "" : window.location.origin;
      const redirectTo = opts?.redirect_uri ?? `${origin}/auth/callback`;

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
