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
      const { data } = await supabase.auth.getSession();
      if (cancelled) return;
      if (!data.session) return navigate({ to: "/login" });
      const { data: profile } = await supabase
        .from("profiles")
        .select("onboarded")
        .eq("id", data.session.user.id)
        .maybeSingle();
      navigate({ to: profile?.onboarded ? "/" : "/onboarding" });
    };
    go();
    return () => {
      cancelled = true;
    };
  }, [navigate]);

  return <FullPageLoader />;
}
