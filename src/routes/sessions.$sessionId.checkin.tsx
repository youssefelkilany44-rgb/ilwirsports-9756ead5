import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { motion, AnimatePresence } from "framer-motion";
import { CheckCircle2, AlertTriangle } from "lucide-react";
import { requireAuthClient } from "@/lib/require-auth-client";
import { checkInWithQr } from "@/lib/sessions.functions";
import { BackButton } from "@/components/navigation/BackButton";
import { HostSurfaceGuideSlot } from "@/components/host/HostSurfaceGuideSlot";
import { Shimmer } from "@/components/ui/Shimmer";
import { milestoneHaptic, haptic } from "@/lib/haptics";
import { transitions } from "@/lib/motion";
import { useMotionPreference } from "@/hooks/use-motion-preference";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

export const Route = createFileRoute("/sessions/$sessionId/checkin")({
  beforeLoad: async () => requireAuthClient(),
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
  const { reduced } = useMotionPreference();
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
        // CHANGE 2: celebration ONLY fires after the server confirms
        // attended — never optimistically before this awaited call.
        await checkin({ data: { id: sessionId, token } });
        setState("ok");
        // One stronger, milestone-grade pulse — paired with the visible
        // check-mark scale-in below. Never fires on error.
        milestoneHaptic();
      } catch (e: any) {
        setState("error");
        setMsg(e.message ?? "Check-in failed");
        // Paired with the visible error card mounting below. Distinct
        // short-double pattern so it never gets confused with the success
        // milestone pulse. Forced past cooldown so the buzz always
        // co-occurs with the state flip.
        haptic([18, 60, 18], { force: true });
      }
    })();
  }, [sessionId, token, checkin]);

  return (
    <div className="min-h-screen bg-background">
      <header className="flex items-center gap-3 border-b border-border bg-background/80 px-5 py-3 backdrop-blur">
        <BackButton fallbackTo="/sessions" />
        <h1 className="font-display text-base font-bold text-pearl">Check in</h1>
      </header>

      <HostSurfaceGuideSlot routePattern="/sessions/$sessionId/checkin" />

      <div className="px-5 pt-14">
        {/* CHANGE 3: layout-mirroring skeleton — no spinner flash */}
        {state === "loading" && (
          <div role="status" aria-label="Verifying your QR" className="mx-auto max-w-sm">
            <div className="relative overflow-hidden rounded-3xl border border-border bg-gradient-onyx p-6 text-center shadow-elegant">
              <Shimmer tint={16} />
              <div className="relative">
                <div className="mx-auto h-20 w-20 rounded-full bg-muted/50" />
                <div className="mx-auto mt-5 h-5 w-40 rounded-full bg-muted/60" />
                <div className="mx-auto mt-2 h-3 w-56 rounded-full bg-muted/50" />
                <div className="mx-auto mt-6 h-11 w-full rounded-full bg-muted/60" />
              </div>
            </div>
            <p className="mt-4 text-center text-xs text-mist/70">Verifying your QR…</p>
          </div>
        )}

        <AnimatePresence>
          {state === "ok" && (
            <motion.div
              key="celebration"
              className="relative mx-auto max-w-sm text-center"
              initial={reduced ? { opacity: 0 } : { opacity: 0, y: 8 }}
              animate={reduced ? { opacity: 1 } : { opacity: 1, y: 0 }}
              transition={reduced ? { duration: 0.15 } : { duration: 0.42 }}
              aria-live="polite"
              role="status"
            >
              {/* Emerald+gold wash */}
              {!reduced && (
                <motion.div
                  aria-hidden
                  className="pointer-events-none absolute left-1/2 top-8 -z-10 h-[320px] w-[320px] -translate-x-1/2 rounded-full blur-3xl"
                  style={{
                    background:
                      "radial-gradient(circle, rgba(16,185,129,0.35) 0%, rgba(212,175,55,0.18) 45%, transparent 70%)",
                  }}
                  initial={{ scale: 0.4, opacity: 0 }}
                  animate={{ scale: [0.4, 1.3, 1.05], opacity: [0, 0.9, 0.55] }}
                  transition={{ duration: 1.2, ease: "easeOut" }}
                />
              )}

              {/* Spring-scaled checkmark — the single celebration beat */}
              <motion.div
                className="mx-auto grid h-24 w-24 place-items-center rounded-full bg-emerald-core/20 ring-2 ring-emerald-glow/60"
                initial={reduced ? { opacity: 0 } : { scale: 0, opacity: 0 }}
                animate={reduced ? { opacity: 1 } : { scale: 1, opacity: 1 }}
                transition={reduced ? { duration: 0.15 } : { ...transitions.spring, duration: 0.7 }}
              >
                <CheckCircle2 className="h-12 w-12 text-emerald-glow" />
              </motion.div>

              <motion.h2
                className="mt-5 font-display text-2xl font-bold tracking-tight text-pearl"
                initial={reduced ? { opacity: 0 } : { y: 8, opacity: 0 }}
                animate={reduced ? { opacity: 1 } : { y: 0, opacity: 1 }}
                transition={{ delay: reduced ? 0 : 0.2, duration: reduced ? 0.15 : 0.35 }}
              >
                Checked in
              </motion.h2>
              <motion.p
                className="mt-1.5 text-sm text-mist"
                initial={reduced ? { opacity: 0 } : { y: 8, opacity: 0 }}
                animate={reduced ? { opacity: 1 } : { y: 0, opacity: 1 }}
                transition={{ delay: reduced ? 0 : 0.28, duration: reduced ? 0.15 : 0.35 }}
              >
                Marked attended. Have a great game.
              </motion.p>

              {/* Subtle reliability line — no fake XP number; server does
                  not currently return an XP delta from check-in. */}
              <motion.div
                className="mx-auto mt-4 inline-flex items-center gap-1.5 rounded-full border border-emerald-core/30 bg-emerald-core/10 px-3 py-1.5 text-[11px] font-semibold text-emerald-glow"
                initial={reduced ? { opacity: 0 } : { y: 6, opacity: 0 }}
                animate={reduced ? { opacity: 1 } : { y: 0, opacity: 1 }}
                transition={{ delay: reduced ? 0 : 0.36, duration: reduced ? 0.15 : 0.35 }}
              >
                <DiamondIcon className="h-3.5 w-3.5" />
                Attendance recorded · Reliability boosted
              </motion.div>

              <motion.div
                initial={reduced ? { opacity: 0 } : { y: 8, opacity: 0 }}
                animate={reduced ? { opacity: 1 } : { y: 0, opacity: 1 }}
                transition={{ delay: reduced ? 0 : 0.5, duration: reduced ? 0.15 : 0.35 }}
              >
                <Link
                  to="/sessions/$sessionId"
                  params={{ sessionId }}
                  className="mt-6 inline-flex rounded-full bg-gradient-emerald px-6 py-3 text-[11px] font-bold uppercase tracking-[0.22em] text-primary-foreground shadow-emerald-soft transition active:scale-[0.97]"
                >
                  Back to session
                </Link>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {state === "error" &&
          (() => {
            const already = /already|attend/i.test(msg);
            const invalid = /invalid|token|expired|window/i.test(msg);
            const headline = already
              ? "Already checked in"
              : invalid
                ? "This QR won't work"
                : "Check-in failed";
            const help = already
              ? "You're already marked attended for this session — no action needed."
              : invalid
                ? "This code is invalid or the check-in window has closed. Ask the host to show a fresh QR."
                : msg || "Something went wrong. Try again in a moment.";
            const tone = already ? "emerald" : "rose";
            return (
              <motion.div
                key="checkin-error"
                className="relative mx-auto max-w-sm text-center"
                initial={reduced ? { opacity: 0 } : { opacity: 0, y: 8 }}
                animate={reduced ? { opacity: 1 } : { opacity: 1, y: 0 }}
                transition={reduced ? { duration: 0.15 } : { duration: 0.42 }}
                aria-live="assertive"
                role="alert"
              >
                {!reduced && (
                  <motion.div
                    aria-hidden
                    className="pointer-events-none absolute left-1/2 top-8 -z-10 h-[280px] w-[280px] -translate-x-1/2 rounded-full blur-3xl"
                    style={{
                      background:
                        tone === "emerald"
                          ? "radial-gradient(circle, rgba(16,185,129,0.28) 0%, rgba(212,175,55,0.12) 45%, transparent 70%)"
                          : "radial-gradient(circle, rgba(244,63,94,0.28) 0%, rgba(212,175,55,0.10) 45%, transparent 70%)",
                    }}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 0.6 }}
                    transition={{ duration: 0.5 }}
                  />
                )}
                <motion.div
                  className={`mx-auto grid h-20 w-20 place-items-center rounded-full ring-2 ${tone === "emerald" ? "bg-emerald-core/20 ring-emerald-glow/60" : "bg-rose-500/15 ring-rose-400/60"}`}
                  initial={reduced ? { opacity: 0 } : { scale: 0.6, opacity: 0 }}
                  animate={reduced ? { opacity: 1 } : { scale: 1, opacity: 1 }}
                  transition={
                    reduced ? { duration: 0.15 } : { ...transitions.spring, duration: 0.65 }
                  }
                >
                  {tone === "emerald" ? (
                    <CheckCircle2 className="h-10 w-10 text-emerald-glow" />
                  ) : (
                    <AlertTriangle className="h-10 w-10 text-rose-300" />
                  )}
                </motion.div>
                <motion.h2
                  className="mt-5 font-display text-2xl font-bold tracking-tight text-pearl"
                  initial={reduced ? { opacity: 0 } : { y: 6, opacity: 0 }}
                  animate={reduced ? { opacity: 1 } : { y: 0, opacity: 1 }}
                  transition={{ delay: reduced ? 0 : 0.15, duration: reduced ? 0.15 : 0.3 }}
                >
                  {headline}
                </motion.h2>
                <motion.p
                  className="mt-2 text-sm leading-relaxed text-mist"
                  initial={reduced ? { opacity: 0 } : { y: 6, opacity: 0 }}
                  animate={reduced ? { opacity: 1 } : { y: 0, opacity: 1 }}
                  transition={{ delay: reduced ? 0 : 0.22, duration: reduced ? 0.15 : 0.3 }}
                >
                  {help}
                </motion.p>
                <motion.div
                  initial={reduced ? { opacity: 0 } : { y: 6, opacity: 0 }}
                  animate={reduced ? { opacity: 1 } : { y: 0, opacity: 1 }}
                  transition={{ delay: reduced ? 0 : 0.32, duration: reduced ? 0.15 : 0.3 }}
                >
                  <Link
                    to="/sessions/$sessionId"
                    params={{ sessionId }}
                    className="mt-6 inline-flex rounded-full border border-border bg-card px-5 py-3 text-[11px] font-bold uppercase tracking-[0.22em] text-mist transition active:scale-[0.97]"
                  >
                    Back to session
                  </Link>
                </motion.div>
              </motion.div>
            );
          })()}
      </div>
    </div>
  );
}
