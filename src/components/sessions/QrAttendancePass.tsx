import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { motion, AnimatePresence } from "framer-motion";
import { Loader2, ShieldCheck, CheckCircle2, Clock, Lock } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getMyAttendancePass } from "@/lib/attendance.functions";

/**
 * Cinematic QR Attendance Pass — luxury sports credential.
 * Auto-fetches pass; renders different states based on lock reason.
 */
export function QrAttendancePass({ sessionId }: { sessionId: string }) {
  const fn = useServerFn(getMyAttendancePass);
  const { data, isLoading } = useQuery({
    queryKey: ["attendance-pass", sessionId],
    queryFn: () => fn({ data: { session_id: sessionId } }),
    refetchInterval: 15_000,
  });

  if (isLoading || !data) {
    return (
      <div className="flex min-h-[280px] items-center justify-center rounded-3xl border border-border bg-gradient-onyx">
        <Loader2 className="h-5 w-5 animate-spin text-mist" />
      </div>
    );
  }

  if (data.reason === "not_joined") return null;

  if (data.attended) {
    return (
      <PassFrame tone="emerald">
        <div className="grid h-20 w-20 place-items-center rounded-full bg-emerald-core/20">
          <CheckCircle2 className="h-10 w-10 text-emerald-glow" />
        </div>
        <h3 className="mt-5 font-display text-xl font-bold text-pearl">
          Attendance confirmed
        </h3>
        <p className="mt-2 text-sm text-mist">
          Barakah maintained. XP secured.
        </p>
      </PassFrame>
    );
  }

  if (!data.unlocked) {
    return <LockedPass reason={data.reason as any} />;
  }

  return <UnlockedPass payload={data.payload!} />;
}

function UnlockedPass({ payload }: { payload: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!canvasRef.current) return;
    QRCode.toCanvas(canvasRef.current, payload, {
      width: 240,
      margin: 1,
      color: { dark: "#0a0a0a", light: "#f5f5f5" },
      errorCorrectionLevel: "H",
    }).then(() => setReady(true));
  }, [payload]);

  return (
    <PassFrame tone="emerald">
      <p className="text-[10px] font-bold uppercase tracking-[0.32em] text-emerald-glow">
        QR Attendance Pass
      </p>
      <p className="mt-1 max-w-[28ch] text-center text-xs text-mist">
        Scan upon arrival to confirm attendance, unlock XP rewards, and continue your Barakah streak.
      </p>

      <div className="relative mt-5">
        {/* Animated emerald glow border */}
        <motion.div
          aria-hidden
          className="absolute -inset-3 rounded-[2rem]"
          animate={{ opacity: [0.4, 0.8, 0.4] }}
          transition={{ duration: 3, repeat: Infinity, ease: "easeInOut" }}
          style={{
            background:
              "conic-gradient(from 0deg, oklch(0.78 0.16 160) 0%, transparent 25%, oklch(0.85 0.14 80) 50%, transparent 75%, oklch(0.78 0.16 160) 100%)",
            filter: "blur(14px)",
          }}
        />
        <motion.div
          aria-hidden
          className="absolute -inset-3 rounded-[2rem] border border-emerald-glow/40"
          animate={{ rotate: 360 }}
          transition={{ duration: 24, repeat: Infinity, ease: "linear" }}
        />
        <div className="relative rounded-3xl bg-pearl p-5 shadow-elegant">
          <canvas ref={canvasRef} className={ready ? "" : "opacity-0"} />
          {/* Scan line overlay */}
          <motion.div
            aria-hidden
            className="pointer-events-none absolute inset-x-5 top-5 h-[240px] overflow-hidden rounded-xl"
          >
            <motion.div
              className="h-[2px] w-full"
              style={{
                background:
                  "linear-gradient(90deg, transparent, oklch(0.78 0.16 160 / 0.7), transparent)",
                boxShadow: "0 0 12px oklch(0.78 0.16 160)",
              }}
              animate={{ y: [0, 240, 0] }}
              transition={{ duration: 3.6, repeat: Infinity, ease: "easeInOut" }}
            />
          </motion.div>
        </div>
      </div>

      <div className="mt-5 flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.24em] text-emerald-glow">
        <motion.span
          className="h-2 w-2 rounded-full bg-emerald-glow"
          animate={{ opacity: [1, 0.3, 1], scale: [1, 0.8, 1] }}
          transition={{ duration: 1.6, repeat: Infinity }}
        />
        Live · ready to scan
      </div>
      <p className="mt-3 flex items-center gap-1.5 text-[10px] uppercase tracking-[0.22em] text-mist">
        <ShieldCheck className="h-3 w-3" /> Secure credential — do not screenshot
      </p>
    </PassFrame>
  );
}

function LockedPass({
  reason,
}: {
  reason: "no_payment" | "pending_payment" | "pay_at_venue_pending";
}) {
  const copy = {
    no_payment: {
      title: "Choose a payment method",
      sub: "Select Upload Receipt or Pay at Venue below to lock your spot and unlock the QR pass.",
      icon: Lock,
    },
    pending_payment: {
      title: "Awaiting host approval",
      sub: "Your receipt is in. The host usually responds within an hour — your QR unlocks the moment they approve.",
      icon: Clock,
    },
    pay_at_venue_pending: {
      title: "Awaiting venue payment",
      sub: "Your QR Attendance Pass unlocks once the host confirms your payment at the venue.",
      icon: Clock,
    },
  }[reason];
  const Icon = copy.icon;

  return (
    <PassFrame tone="gold">
      <div className="grid h-20 w-20 place-items-center rounded-full bg-gold/15">
        <Icon className="h-9 w-9 text-gold" />
      </div>
      <p className="mt-5 text-[10px] font-bold uppercase tracking-[0.32em] text-gold">
        Pass locked
      </p>
      <h3 className="mt-2 font-display text-xl font-bold text-pearl">
        {copy.title}
      </h3>
      <p className="mt-2 max-w-[32ch] text-center text-sm text-mist">{copy.sub}</p>
    </PassFrame>
  );
}

function PassFrame({
  tone,
  children,
}: {
  tone: "emerald" | "gold";
  children: React.ReactNode;
}) {
  const accent = tone === "emerald" ? "oklch(0.62 0.16 160)" : "oklch(0.78 0.13 80)";
  return (
    <div className="relative overflow-hidden rounded-3xl border border-border bg-gradient-onyx p-6 shadow-elegant">
      <div
        aria-hidden
        className="absolute inset-0 opacity-60"
        style={{
          background: `radial-gradient(70% 50% at 50% -10%, ${accent}33, transparent 70%)`,
        }}
      />
      <div className="relative flex flex-col items-center text-center">{children}</div>
    </div>
  );
}
