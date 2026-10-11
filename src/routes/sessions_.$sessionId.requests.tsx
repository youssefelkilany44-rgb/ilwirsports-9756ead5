import { createFileRoute, redirect, Link } from "@tanstack/react-router";
import { ArrowLeft, ShieldQuestion } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { requireAuthClient, getClientUserId } from "@/lib/require-auth-client";
import { SessionAccessRequestsSection } from "@/components/sessions/SessionAccessRequestsSection";
import { BackButton } from "@/components/navigation/BackButton";
import { HostSurfaceGuideSlot } from "@/components/host/HostSurfaceGuideSlot";

export const Route = createFileRoute("/sessions_/$sessionId/requests")({
  // Gated on the browser session (localStorage): render on the client, or a
  // direct load / deep link redirects a signed-in host to /login (2026-10-12).
  ssr: false,
  beforeLoad: async ({ params }) => {
    await requireAuthClient();
    const uid = getClientUserId();
    if (!uid) throw redirect({ to: "/login" });
    const { data: session } = await supabase
      .from("sessions")
      .select("host_id")
      .eq("id", params.sessionId)
      .maybeSingle();
    if (!session || session.host_id !== uid) {
      throw redirect({ to: "/sessions/$sessionId", params: { sessionId: params.sessionId } });
    }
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
        <BackButton fallbackTo={`/sessions/${sessionId}/host`} />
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

      <HostSurfaceGuideSlot routePattern="/sessions/$sessionId/requests" />
      <SessionAccessRequestsSection sessionId={sessionId} />
    </div>
  );
}
