import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { FullPageLoader } from "@/components/ui/loading";
import { reportClientError } from "@/lib/error-reporter";
import { waitForOAuthSession } from "@/lib/oauth-callback-session";
import { safeRedirectOr } from "@/lib/redirect-allowlist";
import { resolveNextStep } from "@/lib/next-step";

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
        const code = params.get("code");
        if (code) {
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
      const session = await waitForOAuthSession(supabase.auth);
      if (cancelled) return;
      if (!session) {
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
      navigate({
        to: dest,
        search: (current: never) => current,
        params: (current: never) => current,
      });
    };
    go();
    return () => {
      cancelled = true;
    };
  }, [navigate]);

  return <FullPageLoader />;
}
