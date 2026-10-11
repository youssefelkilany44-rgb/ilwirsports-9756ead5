import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { FullPageLoader } from "@/components/ui/loading";
import { reportClientError } from "@/lib/error-reporter";
import { waitForOAuthSession } from "@/lib/oauth-callback-session";
import { safeRedirectOr } from "@/lib/redirect-allowlist";
import { resolveNextStep } from "@/lib/next-step";
import { readCallbackTokens, scrubCallbackUrl } from "@/lib/oauth-callback-tokens";

export const Route = createFileRoute("/auth/callback")({
  head: () => ({
    meta: [{ title: "Signing you in — ILWIR" }, { name: "robots", content: "noindex,nofollow" }],
  }),
  component: CallbackPage,
});

function CallbackPage() {
  const navigate = useNavigate();
  useEffect(() => {
    let cancelled = false;
    const go = async () => {
      let next: string | null = null;
      // Captured BEFORE replaceState scrubs the tokens out of the URL below.
      // Re-reading window.location afterwards always saw a clean URL, so a
      // real broker-token callback got the short 1.5s budget.
      let hadCallbackPayload = false;
      if (typeof window !== "undefined") {
        const params = new URLSearchParams(window.location.search);
        // Surface OAuth provider errors (e.g. Apple user cancelled, access_denied)
        // back to /login as an inline error instead of a silent bounce.
        const oauthError = params.get("error") || params.get("error_code");
        const oauthDesc = params.get("error_description");
        if (oauthError) {
          const search = new URLSearchParams();
          search.set("oauth_error", oauthError);
          if (oauthDesc) search.set("oauth_error_description", oauthDesc);
          return navigate({
            to: "/login",
            search: Object.fromEntries(search),
          });
        }
        // Strict shared allowlist — see src/lib/redirect-allowlist.ts.
        // When NO explicit `next` param exists, pass null (not "/") so
        // resolveNextStep can correctly prioritize onboarding for new users.
        // safeRedirectOr only substitutes the fallback when `next` is present
        // but invalid — a missing param must not masquerade as an explicit "/".
        const rawNext = params.get("next");
        next = rawNext !== null ? safeRedirectOr(rawNext, "/") : null;
        // Phase D v4 A-01: the Lovable OAuth broker returns the Supabase
        // tokens in the URL (fragment or query) without expires_in/token_type,
        // which supabase-js's auto-detection rejects. Install them ourselves.
        const brokerTokens = readCallbackTokens(window.location.href);
        hadCallbackPayload = Boolean(brokerTokens) || params.has("code");
        if (brokerTokens) {
          try {
            window.history.replaceState(window.history.state, "", scrubCallbackUrl(window.location.href));
          } catch {
            /* ignore */
          }
          // setSession THROWS (not returns) on a malformed JWT ("Invalid UTF-8
          // sequence" from decodeJWT) — catch it so the page never hangs.
          let error: { message: string } | null = null;
          try {
            ({ error } = await supabase.auth.setSession(brokerTokens));
          } catch (e) {
            error = { message: String((e as Error)?.message ?? e).slice(0, 160) };
          }
          if (error) {
            void reportClientError({
              source: "oauth-callback",
              message: "broker token setSession failed",
              context: { provider_error: error.message },
            });
            return navigate({
              to: "/login",
              search: { oauth_error: "session_failed", oauth_error_description: error.message },
            });
          }
        }
        const code = params.get("code");
        if (code && !brokerTokens) {
          const { error } = await supabase.auth.exchangeCodeForSession(code);
          if (error) {
            void reportClientError({
              source: "oauth-callback",
              message: "PKCE exchange failed",
              context: { provider_error: error.message },
            });
            return navigate({
              to: "/login",
              search: {
                oauth_error: "exchange_failed",
                oauth_error_description: error.message,
              },
            });
          }
        }
      }
      // A fresh mobile OAuth redirect can take longer than the app shell's
      // normal auth-boot budget. Wait here for Supabase's initial session or
      // SIGNED_IN event before deciding that Google did not establish one.
      //
      // A BARE callback (no broker tokens, no `?code`, and no provider error —
      // the error case already returned above) has nothing to wait for, so
      // holding the full budget just made the page look stuck (D-056: was
      // ~8-12s, target ≤5s). Only a callback that actually carried something
      // gets the long wait.
      const session = await waitForOAuthSession(
        supabase.auth,
        hadCallbackPayload ? 8_000 : 1_500,
      );
      if (cancelled) return;
      if (!session) {
        void reportClientError({
          source: "oauth-callback",
          message: "no session after OAuth redirect",
          context: {
            had_hash: typeof window !== "undefined" && window.location.hash.length > 1,
            query_keys: typeof window !== "undefined" ? Array.from(new URLSearchParams(window.location.search).keys()).join(",") : "",
          },
        });
        return navigate({
          to: "/login",
          search: { oauth_error: "no_session" },
        });
      }

      const { data: profile } = await supabase
        .from("profiles")
        .select("onboarded")
        .eq("id", session.user.id)
        .maybeSingle();
      const dest = resolveNextStep({
        redirect: next,
        onboardingComplete: Boolean(profile?.onboarded),
      });
      // href (not to+search:true): drops the callback's scrubbed ?next= and
      // keeps any query inside dest; replace removes /auth/callback from history.
      navigate({ href: dest, replace: true });
    };
    // Any unexpected throw must end on /login, never an endless spinner.
    go().catch((e) => {
      if (cancelled) return;
      void reportClientError({
        source: "oauth-callback",
        message: "callback crashed",
        context: { err: String((e as Error)?.message ?? e).slice(0, 120) },
      });
      navigate({ to: "/login", search: { oauth_error: "callback_crashed" } });
    });
    return () => {
      cancelled = true;
    };
  }, [navigate]);

  return <FullPageLoader />;
}
