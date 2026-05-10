import { createFileRoute, redirect, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { ArrowLeft } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/sessions/$sessionId/qr")({
  beforeLoad: async () => {
    if (typeof window === "undefined") return;
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw redirect({ to: "/login" });
  },
  head: () => ({ meta: [{ title: "Check-in QR — ILWIR" }] }),
  component: QrPage,
});

function QrPage() {
  const { sessionId } = Route.useParams();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [info, setInfo] = useState<{ title: string; token: string } | null>(null);

  useEffect(() => {
    (async () => {
      const { data } = await supabase
        .from("sessions")
        .select("title, qr_token")
        .eq("id", sessionId)
        .single();
      if (data) setInfo({ title: data.title, token: data.qr_token ?? "" });
    })();
  }, [sessionId]);

  useEffect(() => {
    if (!info || !canvasRef.current) return;
    const url = `${window.location.origin}/sessions/${sessionId}/checkin?token=${info.token}`;
    QRCode.toCanvas(canvasRef.current, url, {
      width: 320,
      margin: 1,
      color: { dark: "#0a0a0a", light: "#f5f5f5" },
    });
  }, [info, sessionId]);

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
        <h1 className="font-display text-base font-bold text-pearl">Check-in QR</h1>
      </header>

      <div className="px-5 pt-10 text-center">
        <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-emerald-glow">
          Scan to attend
        </p>
        <h2 className="mt-2 font-display text-2xl font-bold text-pearl">
          {info?.title ?? "—"}
        </h2>

        <div className="mx-auto mt-8 inline-block rounded-3xl bg-pearl p-6 shadow-elegant">
          <canvas ref={canvasRef} />
        </div>

        <p className="mx-auto mt-6 max-w-xs text-sm text-mist">
          Players scan this at the venue to mark themselves attended. Window opens 30
          minutes before kick-off.
        </p>
      </div>
    </div>
  );
}
