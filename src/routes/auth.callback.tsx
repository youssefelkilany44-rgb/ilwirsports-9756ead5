import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { FullPageLoader } from "@/components/ui/loading";

export const Route = createFileRoute("/auth/callback")({
  head: () => ({ meta: [{ title: "Signing you in — ILWIR" }] }),
  component: CallbackPage,
});

function CallbackPage() {
  const navigate = useNavigate();
  useEffect(() => {
    let cancelled = false;
    const go = async () => {
      let next = "/";
      if (typeof window !== "undefined") {
        const params = new URLSearchParams(window.location.search);
        const rawNext = params.get("next");
        // Only accept internal paths; reject protocol-relative or absolute URLs.
        if (
          rawNext &&
          rawNext.startsWith("/") &&
          !rawNext.startsWith("//") &&
          !rawNext.includes("://") &&
          !/[\s\\]/.test(rawNext)
        ) {
          next = rawNext;
        }
        const code = params.get("code");
        if (code) {
          const { error } = await supabase.auth.exchangeCodeForSession(code);
          if (error) {
            console.error("PKCE exchange failed:", error.message);
            return navigate({ to: "/login" });
          }
        }
      }
      const { data } = await supabase.auth.getSession();
      if (cancelled) return;
      if (!data.session) return navigate({ to: "/login" });
      const { data: profile } = await supabase
        .from("profiles")
        .select("onboarded")
        .eq("id", data.session.user.id)
        .maybeSingle();
      const dest = profile?.onboarded ? next : "/onboarding";
      navigate({ to: dest });
    };
    go();
    return () => {
      cancelled = true;
    };
  }, [navigate]);

  return <FullPageLoader />;
}
