import { createFileRoute, redirect, Link } from "@tanstack/react-router";
import { ArrowLeft, ShieldQuestion } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { SessionAccessRequestsSection } from "@/components/sessions/SessionAccessRequestsSection";

export const Route = createFileRoute("/sessions_/$sessionId/requests")({
  beforeLoad: async () => {
    if (typeof window === "undefined") return;
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw redirect({ to: "/login" });
  },
  head: () => ({ meta: [{ title: "Join Requests Console — ILWIR" }] }),
  component: RequestsConsole,
});

function RequestsConsole() {
  const { sessionId } = Route.useParams();

  const { data: meta } = useQuery({
    queryKey: ["session-meta-min", sessionId],
    queryFn: async () => {
      const { data } = await supabase
        .from("sessions")
        .select("title, host_id, access")
        .eq("id", sessionId)
        .maybeSingle();
      return data;
    },
  });

  return (
    <div className="min-h-screen bg-background pb-16">
      <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-border/60 bg-background/80 px-5 py-3 backdrop-blur-md">
        <Link
          to="/sessions/$sessionId"
          params={{ sessionId }}
          className="grid h-9 w-9 place-items-center rounded-full border border-border bg-card text-mist"
          aria-label="Back to session"
        >
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <div className="flex-1 min-w-0">
          <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.3em] text-gold">
            <ShieldQuestion className="h-3 w-3" />
            Join requests console
          </p>
          <h1 className="truncate font-display text-base font-bold text-pearl">
            {meta?.title ?? "Approve or decline"}
          </h1>
        </div>
      </header>

      <SessionAccessRequestsSection sessionId={sessionId} />
    </div>
  );
}
