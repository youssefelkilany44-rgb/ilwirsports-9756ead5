import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { currentSession } from "@/lib/current-user";
import { FullPageLoader } from "@/components/ui/loading";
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
          return navigate({ to: "/login", search: Object.fromEntries(search) as any });
        }
        // Strict shared allowlist — see src/lib/redirect-allowlist.ts.
        next = safeRedirectOr(params.get("next"), "/");
        const code = params.get("code");
        if (code) {
          const { error } = await supabase.auth.exchangeCodeForSession(code);
          if (error) {
            console.error("PKCE exchange failed:", error.message);
            return navigate({
              to: "/login",
              search: {
                oauth_error: "exchange_failed",
                oauth_error_description: error.message,
              } as any,
            });
          }
        }
      }
      const session = await currentSession();
      if (cancelled) return;
      if (!session) return navigate({ to: "/login", search: { oauth_error: "no_session" } as any });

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
