import { createFileRoute, redirect, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Html5Qrcode } from "html5-qrcode";
import { ArrowLeft, Camera, CheckCircle2, AlertCircle, Loader2 } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { scanAttendance } from "@/lib/attendance.functions";
import { XpCelebration } from "@/components/sessions/XpCelebration";

export const Route = createFileRoute("/sessions/$sessionId/scan")({
  beforeLoad: async () => {
    if (typeof window === "undefined") return;
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw redirect({ to: "/login" });
  },
  head: () => ({ meta: [{ title: "Attendance Scanner — ILWIR" }] }),
  component: ScannerPage,
});

function ScannerPage() {
  const { sessionId } = Route.useParams();
  const containerId = "ilwir-scanner";
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [last, setLast] = useState<{
    name: string;
    already: boolean;
  } | null>(null);
  const [celebrate, setCelebrate] = useState<{ name: string } | null>(null);
  const lastPayload = useRef<{ payload: string; at: number } | null>(null);

  const scan = useServerFn(scanAttendance);

  async function handleDecoded(payload: string) {
    // de-dupe: ignore identical scan within 3s
    const now = Date.now();
    if (
      lastPayload.current &&
      lastPayload.current.payload === payload &&
      now - lastPayload.current.at < 3000
    )
      return;
    lastPayload.current = { payload, at: now };
    try {
      const r: any = await scan({ data: { session_id: sessionId, payload } });
      const name = r.participant?.profiles?.display_name ?? "Player";
      setLast({ name, already: !!r.already });
      if (!r.already) setCelebrate({ name });
      if (typeof navigator !== "undefined" && "vibrate" in navigator) {
        navigator.vibrate?.(60);
      }
    } catch (e: any) {
      toast.error(e.message ?? "Scan failed");
    }
  }

  async function start() {
    setError(null);
    try {
      const inst = new Html5Qrcode(containerId);
      scannerRef.current = inst;
      await inst.start(
        { facingMode: "environment" },
        { fps: 10, qrbox: { width: 240, height: 240 } },
        (decoded) => {
          handleDecoded(decoded);
        },
        () => {},
      );
      setScanning(true);
    } catch (e: any) {
      setError(e?.message ?? "Could not start camera");
    }
  }

  async function stop() {
    try {
      await scannerRef.current?.stop();
      scannerRef.current?.clear();
    } catch {}
    setScanning(false);
  }

  useEffect(() => {
    return () => {
      stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="min-h-screen bg-onyx pb-10">
      <XpCelebration
        open={!!celebrate}
        rewards={
          celebrate
            ? [
                `${celebrate.name} earned +120 XP`,
                "Squad attendance trust +1",
                "Host streak protected",
              ]
            : []
        }
        onDone={() => setCelebrate(null)}
      />
      <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-border bg-background/80 px-5 py-3 backdrop-blur">
        <Link
          to="/sessions/$sessionId"
          params={{ sessionId }}
          className="grid h-9 w-9 place-items-center rounded-full border border-border bg-card text-mist"
        >
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <div className="flex-1">
          <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-emerald-glow">
            Attendance scanner
          </p>
          <h1 className="font-display text-base font-bold text-pearl">
            Welcome the squad
          </h1>
        </div>
      </header>

      <div className="px-5 pt-6">
        <div className="relative mx-auto aspect-square w-full max-w-sm overflow-hidden rounded-3xl border border-emerald-core/30 bg-black shadow-elegant">
          <div id={containerId} className="absolute inset-0 [&_video]:h-full [&_video]:w-full [&_video]:object-cover" />
          {!scanning && (
            <div className="absolute inset-0 grid place-items-center text-mist">
              <div className="text-center">
                <Camera className="mx-auto h-10 w-10 text-emerald-glow" />
                <p className="mt-3 text-xs uppercase tracking-[0.22em]">Camera idle</p>
              </div>
            </div>
          )}
          {/* Targeting overlay */}
          {scanning && (
            <>
              <div className="pointer-events-none absolute inset-8 rounded-2xl border-2 border-emerald-glow/70 [box-shadow:0_0_30px_oklch(0.78_0.16_160_/_0.5)_inset]" />
              <motion.div
                className="pointer-events-none absolute inset-x-8 h-[2px]"
                style={{
                  background:
                    "linear-gradient(90deg, transparent, oklch(0.78 0.16 160), transparent)",
                  boxShadow: "0 0 16px oklch(0.78 0.16 160)",
                }}
                animate={{ top: ["12%", "82%", "12%"] }}
                transition={{ duration: 2.4, repeat: Infinity, ease: "easeInOut" }}
              />
            </>
          )}
        </div>

        <div className="mt-5 flex items-center justify-center gap-3">
          {!scanning ? (
            <button
              onClick={start}
              className="flex items-center gap-2 rounded-full bg-gradient-emerald px-6 py-3 text-[11px] font-bold uppercase tracking-[0.22em] text-onyx shadow-emerald-soft"
            >
              <Camera className="h-4 w-4" /> Start scanning
            </button>
          ) : (
            <button
              onClick={stop}
              className="rounded-full border border-border bg-card px-6 py-3 text-[11px] font-bold uppercase tracking-[0.22em] text-mist"
            >
              Stop
            </button>
          )}
        </div>

        {error && (
          <div className="mt-4 flex items-start gap-2 rounded-2xl border border-destructive/40 bg-destructive/10 p-3 text-[12px] text-destructive">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <p>{error}</p>
          </div>
        )}

        <AnimatePresence>
          {last && (
            <motion.div
              key={last.name + (last.already ? "-a" : "")}
              initial={{ opacity: 0, y: 14, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -10 }}
              onAnimationComplete={() => setTimeout(() => setLast(null), 2400)}
              className="mt-5 flex items-center gap-3 rounded-2xl border border-emerald-core/40 bg-gradient-onyx p-4 shadow-emerald-soft"
            >
              <div className="grid h-12 w-12 place-items-center rounded-full bg-emerald-core/20 text-emerald-glow">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <div className="flex-1">
                <p className="text-[10px] font-bold uppercase tracking-[0.28em] text-emerald-glow">
                  {last.already ? "Already checked in" : "Attendance confirmed"}
                </p>
                <p className="font-display text-base font-bold text-pearl">
                  {last.name}
                </p>
              </div>
              {!last.already && (
                <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-gold">
                  +120 XP
                </p>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
