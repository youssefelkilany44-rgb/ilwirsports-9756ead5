import { createFileRoute, redirect, Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { getClientUserId } from "@/lib/require-auth-client";
import { requireAuthClient } from "@/lib/require-auth-client";
import { LuxuryQrPass } from "@/components/sessions/LuxuryQrPass";

export const Route = createFileRoute("/sessions/$sessionId/qr")({
  beforeLoad: async () => requireAuthClient(),
  head: () => ({ meta: [{ title: "Check-in QR — ILWIR" }] }),
  component: QrPage,
});

function QrPage() {
  const { sessionId } = Route.useParams();
  const [info, setInfo] = useState<{
    title: string;
    token: string;
    venue: string | null;
    start: string | null;
    holder: string;
    referenceId: string | null;
  } | null>(null);

  useEffect(() => {
    (async () => {
      const [s, u, tokenRes] = await Promise.all([
        supabase
          .from("sessions")
          .select("title, venue_name, start_at")
          .eq("id", sessionId)
          .single(),
        Promise.resolve({ data: { user: { id: getClientUserId() } } } as Awaited<ReturnType<typeof supabase.auth.getUser>>),
        supabase.rpc("get_session_qr_token", { _session_id: sessionId }),
      ]);
      const userId = u.data.user?.id;
      let holder = "Player";
      let referenceId: string | null = null;
      if (userId) {
        const [{ data: p }, { data: part }] = await Promise.all([
          supabase
            .from("profiles")
            .select("display_name, username")
            .eq("id", userId)
            .maybeSingle(),
          supabase
            .from("session_participants")
            .select("reference_id")
            .eq("session_id", sessionId)
            .eq("user_id", userId)
            .maybeSingle(),
        ]);
        holder = p?.display_name || p?.username || holder;
        referenceId = (part as any)?.reference_id ?? null;
      }
      if (s.data) {
        setInfo({
          title: s.data.title,
          token: (tokenRes.data as string | null) ?? "",
          venue: s.data.venue_name,
          start: s.data.start_at,
          holder,
          referenceId,
        });
      }
    })();
  }, [sessionId]);

  const url = info
    ? `${window.location.origin}/sessions/${sessionId}/checkin?token=${info.token}`
    : "";

  const subtitle =
    info?.venue && info?.start
      ? `${info.venue} · ${new Date(info.start).toLocaleString([], {
          weekday: "short",
          hour: "2-digit",
          minute: "2-digit",
        })}`
      : info?.venue ?? undefined;

  return (
    <div className="min-h-screen bg-background pb-10">
      <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-border bg-background/80 px-5 py-3 backdrop-blur">
        <Link
          to="/sessions/$sessionId"
          params={{ sessionId }}
          className="grid h-9 w-9 place-items-center rounded-full border border-border bg-card text-mist"
        >
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <h1 className="font-display text-base font-bold text-pearl">
          Check-in QR
        </h1>
      </header>

      <div className="px-5 pt-8">
        <p className="text-center text-[10px] font-bold uppercase tracking-[0.3em] text-emerald-glow">
          Scan to attend
        </p>

        <div className="mt-6">
          {info ? (
            <LuxuryQrPass
              url={url}
              title={info.title}
              subtitle={subtitle}
              holder={info.holder}
              referenceId={info.referenceId}
            />
          ) : (
            <div className="mx-auto h-80 w-full max-w-[360px] animate-pulse rounded-[32px] bg-card" />
          )}
        </div>

        <p className="mx-auto mt-6 max-w-xs text-center text-sm text-mist">
          Show this at the venue. Window opens 30 minutes before kick-off.
        </p>
      </div>
    </div>
  );
}
