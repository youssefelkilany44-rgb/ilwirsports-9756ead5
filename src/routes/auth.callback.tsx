import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { currentSession } from "@/lib/current-user";
import { FullPageLoader } from "@/components/ui/loading";
import { safeRedirectOr } from "@/lib/redirect-allowlist";
import { resolveNextStep } from "@/lib/next-step";

export const Route = createFileRoute("/auth/callback")({
  head: () => ({ meta: [{ title: "Signing you in — ILWIR" }, { name: "robots", content: "noindex,nofollow" }] }),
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
        // Strict shared allowlist — see src/lib/redirect-allowlist.ts.
        next = safeRedirectOr(params.get("next"), "/");
        const code = params.get("code");
        if (code) {
          const { error } = await supabase.auth.exchangeCodeForSession(code);
          if (error) {
            console.error("PKCE exchange failed:", error.message);
            return navigate({ to: "/login" });
          }
        }
      }
      const session = await currentSession();
      if (cancelled) return;
      if (!session) return navigate({ to: "/login" });
      const { data: profile } = await supabase
        .from("profiles")
        .select("onboarded")
        .eq("id", session.user.id)
        .maybeSingle();
      const dest = resolveNextStep({
        redirect: next,
        onboardingComplete: Boolean(profile?.onboarded),
      });
      navigate({ to: dest });
    };
    go();
    return () => {
      cancelled = true;
    };
  }, [navigate]);

  return <FullPageLoader />;
}
