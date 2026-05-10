import { createFileRoute, redirect, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, CheckCircle2, ArrowLeft } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { checkInWithQr } from "@/lib/sessions.functions";

export const Route = createFileRoute("/sessions/$sessionId/checkin")({
  beforeLoad: async () => {
    if (typeof window === "undefined") return;
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw redirect({ to: "/login" });
  },
  validateSearch: (s: Record<string, unknown>) => ({
    token: typeof s.token === "string" ? s.token : "",
  }),
  head: () => ({ meta: [{ title: "Check in — ILWIR" }] }),
  component: CheckinPage,
});

function CheckinPage() {
  const { sessionId } = Route.useParams();
  const { token } = Route.useSearch();
  const checkin = useServerFn(checkInWithQr);
  const [state, setState] = useState<"loading" | "ok" | "error">("loading");
  const [msg, setMsg] = useState("");

  useEffect(() => {
    (async () => {
      if (!token) {
        setState("error");
        setMsg("Missing QR token");
        return;
      }
      try {
        await checkin({ data: { id: sessionId, token } });
        setState("ok");
      } catch (e: any) {
        setState("error");
        setMsg(e.message ?? "Check-in failed");
      }
    })();
  }, [sessionId, token, checkin]);

  return (
    <div className="min-h-screen bg-background">
      <header className="flex items-center gap-3 border-b border-border bg-background/80 px-5 py-3 backdrop-blur">
        <Link
          to="/sessions/$sessionId"
          params={{ sessionId }}
          className="grid h-9 w-9 place-items-center rounded-full border border-border bg-card text-mist"
        >
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <h1 className="font-display text-base font-bold text-pearl">Check in</h1>
      </header>

      <div className="px-5 pt-20 text-center">
        {state === "loading" && (
          <div className="flex flex-col items-center gap-3 text-mist">
            <Loader2 className="h-8 w-8 animate-spin" />
            <p className="text-sm">Verifying your QR…</p>
          </div>
        )}
        {state === "ok" && (
          <div className="flex flex-col items-center gap-3">
            <div className="grid h-20 w-20 place-items-center rounded-full bg-emerald-core/15">
              <CheckCircle2 className="h-10 w-10 text-emerald-glow" />
            </div>
            <h2 className="font-display text-2xl font-bold text-pearl">You're in</h2>
            <p className="text-sm text-mist">Marked attended. Have a great game.</p>
            <Link
              to="/sessions/$sessionId"
              params={{ sessionId }}
              className="mt-4 rounded-full bg-gradient-emerald px-5 py-3 text-[11px] font-bold uppercase tracking-[0.22em] text-primary-foreground shadow-emerald-soft"
            >
              Back to session
            </Link>
          </div>
        )}
        {state === "error" && (
          <div className="flex flex-col items-center gap-3">
            <h2 className="font-display text-xl font-bold text-pearl">Check-in failed</h2>
            <p className="text-sm text-destructive">{msg}</p>
            <Link
              to="/sessions/$sessionId"
              params={{ sessionId }}
              className="mt-4 rounded-full border border-border bg-card px-5 py-3 text-[11px] font-bold uppercase tracking-[0.22em] text-mist"
            >
              Back to session
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
