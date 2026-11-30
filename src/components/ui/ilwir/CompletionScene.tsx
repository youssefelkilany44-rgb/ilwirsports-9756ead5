import { motion, AnimatePresence } from "framer-motion";
import { createPortal } from "react-dom";
import type { LucideIcon } from "lucide-react";
import { Check } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { ease, dur } from "@/lib/motion";
import { milestoneHaptic } from "@/lib/haptics";
import { useReducedMotion } from "@/components/xp/reveal-diagnostics";

export type CompletionTone = "emerald" | "gold" | "mixed" | "violet";

const TONES: Record<
  CompletionTone,
  { primary: string; secondary: string; ring: string; label: string }
> = {
  emerald: {
    primary: "oklch(0.62 0.16 160)",
    secondary: "oklch(0.78 0.13 80)",
    ring: "oklch(0.78 0.16 160)",
    label: "emerald",
  },
  gold: {
    primary: "oklch(0.78 0.13 80)",
    secondary: "oklch(0.55 0.14 160)",
    ring: "oklch(0.85 0.14 80)",
    label: "gold",
  },
  mixed: {
    primary: "oklch(0.62 0.16 160)",
    secondary: "oklch(0.85 0.14 80)",
    ring: "oklch(0.78 0.16 160)",
    label: "mixed",
  },
  violet: {
    primary: "oklch(0.6 0.18 290)",
    secondary: "oklch(0.85 0.14 80)",
    ring: "oklch(0.75 0.18 290)",
    label: "violet",
  },
};

export interface CompletionSceneProps {
  open: boolean;
  tone?: CompletionTone;
  /** Eyebrow chip — context label (e.g. "Session created", "Joined") */
  eyebrow?: string;
  title: string;
  subtitle?: string;
  icon?: LucideIcon;
  /** Auto-dismiss after N ms; if onDone provided it fires at end. */
  autoCloseMs?: number;
  onDone?: () => void;
  /**
   * True while the work being celebrated is still in flight (e.g. the create
   * request has not returned a real id yet). Holds the auto-close timer and the
   * success chime/haptic until the parent flips it false, so a slow network can
   * never dismiss the scene into a route that does not exist yet.
   */
  pending?: boolean;
  /** Status line shown only while `pending` is true. */
  pendingLabel?: string;
  /** Pause decorative loops while an outcome is unconfirmed or needs manual review. */
  calm?: boolean;
  children?: ReactNode;
}

/**
 * Cinematic full-screen completion scene shared across CTAs.
 * Each tone keeps its own personality (emerald = sessions/clubs,
 * gold = checkout/orders, mixed = onboarding/tournaments) while
 * keeping motion + spacing consistent with the ILWIR system.
 */
export function CompletionScene({
  open,
  tone = "emerald",
  eyebrow,
  title,
  subtitle,
  icon: Icon = Check,
  autoCloseMs,
  onDone,
  pending = false,
  pendingLabel,
  calm = false,
  children,
}: CompletionSceneProps) {
  const t = TONES[tone];
  const reduced = useReducedMotion() || calm;

  // Track whether the one-shot feedback (chime + haptic) has fired for the
  // current open cycle so React Strict Mode double-invokes — and any parent
  // re-renders that change effect dependencies — never replay the cue.
  const feedbackFiredRef = useRef(false);
  useEffect(() => {
    if (!open) {
      feedbackFiredRef.current = false;
    }
  }, [open]);

  // Keep latest onDone in a ref so parent re-renders (e.g. auth state updates
  // on /login) never cancel and restart the autoCloseMs countdown.
  const onDoneRef = useRef(onDone);
  useEffect(() => {
    onDoneRef.current = onDone;
  }, [onDone]);

  useEffect(() => {
    // While pending there is no countdown at all: the timer only starts once the
    // parent confirms the real result, so autoCloseMs always measures from success.
    if (!open || !autoCloseMs || pending) return;
    const id = setTimeout(() => onDoneRef.current?.(), autoCloseMs);
    return () => clearTimeout(id);
  }, [open, autoCloseMs, pending]);

  // The scene is portaled to <body>: transformed route ancestors must not
  // turn a fixed viewport overlay into a tall, scrollable nested element.
  // Prevent the underlying wizard/tab-bar from scrolling beneath it.
  useEffect(() => {
    if (!open || typeof document === "undefined") return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      // Never leave body permanently locked if another overlay overlapped us.
      document.body.style.overflow = previous === "hidden" ? "" : previous;
    };
  }, [open]);

  // Sporty success chime + haptic — fire exactly once per open cycle.
  // Suppressed when the user prefers reduced motion or has muted ILWIR.
  useEffect(() => {
    if (!open) return;
    // No success cue before there is a success — fires when pending clears instead.
    if (pending || calm) return;
    if (typeof window === "undefined") return;
    if (feedbackFiredRef.current) return;
    feedbackFiredRef.current = true;

    // Honor OS preference OR ILWIR debug override.
    const reduced =
      (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false) ||
      (typeof localStorage !== "undefined" &&
        localStorage.getItem("ilwir.reduce-motion.override") === "1");
    const muted =
      typeof localStorage !== "undefined" && localStorage.getItem("ilwir.muted") === "1";

    // Subtle haptic-style buzz pattern — one shot, mirrors the chime cadence.
    if (!reduced) {
      milestoneHaptic([14, 50, 22, 60, 28]);
    }

    if (reduced || muted) return;

    try {
      const Ctx = (window as any).AudioContext || (window as any).webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      const now = ctx.currentTime;
      const notes = [523.25, 659.25, 783.99]; // C5 E5 G5 — uplifting major chord
      notes.forEach((freq, i) => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = "sine";
        o.frequency.setValueAtTime(freq, now + i * 0.08);
        g.gain.setValueAtTime(0.0001, now + i * 0.08);
        g.gain.exponentialRampToValueAtTime(0.18, now + i * 0.08 + 0.04);
        g.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.08 + 0.55);
        o.connect(g);
        g.connect(ctx.destination);
        o.start(now + i * 0.08);
        o.stop(now + i * 0.08 + 0.6);
      });
      setTimeout(() => ctx.close().catch(() => {}), 1200);
    } catch {
      /* ignore audio failures (autoplay restrictions etc.) */
    }
  }, [open, pending, calm]);

  const particles = Array.from({ length: 18 }, (_, i) => ({
    id: i,
    left: (i * 23 + 7) % 100,
    delay: (i * 0.31) % 4,
    duration: 8 + (i % 5) * 1.6,
    size: 1.2 + (i % 4) * 0.6,
    accent: i % 3 === 0,
    drift: (i % 2 === 0 ? 1 : -1) * (12 + (i % 5) * 8),
  }));

  const scene = (
    <AnimatePresence>
      {open && (
        <motion.div
          key="completion-scene"
          className="fixed inset-0 z-[120] overflow-x-hidden overflow-y-auto overscroll-contain bg-onyx"
          initial={reduced ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: reduced ? 1 : 0 }}
          transition={{ duration: reduced ? 0 : dur.base, ease: ease.spring }}
          aria-live="polite"
          role="status"
        >
          {/* Atmosphere — clipped inside a fixed viewport wrapper so oversized
              conic/glow layers (inset-[-40%]) never add dead scroll space */}
          <div aria-hidden className="pointer-events-none fixed inset-0 overflow-hidden">
          <div
            aria-hidden
            className="absolute inset-0"
            style={{
              background:
                "linear-gradient(180deg, oklch(0.16 0.015 160) 0%, oklch(0.10 0.01 160) 55%, oklch(0.07 0.005 160) 100%)",
            }}
          />
          <motion.div
            aria-hidden
            className="absolute inset-x-0 top-0 h-[60vh]"
            animate={reduced ? { opacity: 0.75 } : { opacity: [0.55, 0.95, 0.55] }}
            transition={
              reduced ? { duration: 0.2 } : { duration: 6, repeat: Infinity, ease: "easeInOut" }
            }
            style={{
              background: `radial-gradient(60% 70% at 50% 0%, ${t.primary}80, transparent 70%)`,
            }}
          />
          <motion.div
            aria-hidden
            className="absolute inset-0"
            animate={
              reduced ? { opacity: 0.4 } : { opacity: [0.3, 0.55, 0.3], scale: [1, 1.05, 1] }
            }
            transition={
              reduced
                ? { duration: 0.2 }
                : { duration: 9, repeat: Infinity, ease: "easeInOut", delay: 1 }
            }
            style={{
              background: `radial-gradient(55% 50% at 85% 95%, ${t.secondary}55, transparent 72%)`,
            }}
          />
          {!reduced && (
            <motion.div
              aria-hidden
              className="absolute inset-[-40%] opacity-[0.06]"
              animate={{ rotate: 360 }}
              transition={{ duration: 90, repeat: Infinity, ease: "linear" }}
              style={{
                background: `conic-gradient(from 0deg, transparent, ${t.secondary}80, transparent 30%, ${t.primary}80, transparent 65%)`,
              }}
            />
          )}
          <div
            aria-hidden
            className="absolute inset-0"
            style={{
              background:
                "radial-gradient(80% 70% at 50% 50%, transparent 45%, oklch(0.05 0 0 / 0.75) 100%)",
            }}
          />
          <div
            aria-hidden
            className="absolute inset-0 opacity-[0.05] mix-blend-overlay"
            style={{
              backgroundImage:
                "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/></filter><rect width='100%' height='100%' filter='url(%23n)' opacity='0.7'/></svg>\")",
            }}
          />

          {/* Particles — skipped entirely under reduced motion */}
          {!reduced &&
            particles.map((p) => (
              <motion.span
                key={p.id}
                aria-hidden
                className="absolute rounded-full"
                style={{
                  left: `${p.left}%`,
                  bottom: -10,
                  width: p.size,
                  height: p.size,
                  background: p.accent ? t.secondary : t.primary,
                  boxShadow: `0 0 10px ${p.accent ? t.secondary : t.primary}`,
                }}
                animate={{
                  y: [0, -360, -440],
                  opacity: [0, 0.85, 0],
                  x: [0, p.drift, 0],
                }}
                transition={{
                  duration: p.duration,
                  repeat: Infinity,
                  delay: p.delay,
                  ease: "easeOut",
                }}
              />
            ))}

          {/* Cinematic stadium burst flash (one-shot) + gold sweep */}
          {!reduced && <><div aria-hidden className="stadium-burst" />
          <div aria-hidden className="absolute inset-0 overflow-hidden pointer-events-none">
            <div
              className="absolute -inset-x-1/3 top-1/2 h-32 -translate-y-1/2 shimmer-bar"
              style={{ opacity: 0.35 }}
            />
          </div></>}
          </div>

          {/* Content */}
          <div
            className="relative z-10 flex min-h-full flex-col items-center justify-start px-4 text-center sm:px-8 sm:justify-center"
            style={{ paddingTop: "calc(env(safe-area-inset-top) + 2rem)", paddingBottom: "calc(env(safe-area-inset-bottom) + 2rem)" }}
          >
            {/* Icon medallion — spring/scale on default, opacity-only under reduced motion */}
            <motion.div
              initial={reduced ? false : { scale: 0.5, opacity: 0, rotate: -8 }}
              animate={reduced ? { opacity: 1 } : { scale: 1, opacity: 1, rotate: 0 }}
              transition={
                reduced
                  ? { duration: 0.18 }
                  : { type: "spring", stiffness: 260, damping: 18, mass: 0.7 }
              }
              className="relative grid h-24 w-24 place-items-center rounded-full"
              style={{
                background: `radial-gradient(circle at 30% 25%, ${t.ring}30, transparent 70%), linear-gradient(135deg, ${t.primary}, ${t.secondary})`,
                boxShadow: `0 0 60px ${t.ring}66, 0 0 120px ${t.primary}40, inset 0 0 0 1px ${t.ring}55`,
              }}
            >
              {/* Ripple rings — skipped under reduced motion */}
              {!reduced &&
                [0, 1, 2].map((i) => (
                  <motion.span
                    key={i}
                    aria-hidden
                    className="absolute inset-0 rounded-full"
                    style={{ border: `1px solid ${t.ring}55` }}
                    initial={{ scale: 1, opacity: 0.6 }}
                    animate={{ scale: 1.9, opacity: 0 }}
                    transition={{
                      duration: 1.8,
                      repeat: Infinity,
                      delay: i * 0.5,
                      ease: "easeOut",
                    }}
                  />
                ))}
              <Icon className="h-10 w-10 text-onyx" strokeWidth={2.6} />
            </motion.div>

            {eyebrow && (
              <motion.p
                initial={reduced ? false : { opacity: 0, y: 8 }}
                animate={reduced ? { opacity: 1 } : { opacity: 1, y: 0 }}
                transition={
                  reduced
                    ? { duration: 0.18 }
                    : { delay: 0.18, duration: dur.base, ease: ease.spring }
                }
                className="mt-7 text-[10px] font-bold uppercase tracking-[0.36em]"
                style={{ color: t.ring }}
              >
                {eyebrow}
              </motion.p>
            )}

            <motion.h2
              initial={reduced ? false : { opacity: 0, y: 14 }}
              animate={reduced ? { opacity: 1 } : { opacity: 1, y: 0 }}
              transition={
                reduced ? { duration: 0.2 } : { delay: 0.24, duration: dur.slow, ease: ease.spring }
              }
              className="mt-3 max-w-[18ch] font-display text-3xl font-black leading-tight text-pearl"
              style={{ textShadow: `0 0 30px ${t.primary}55` }}
            >
              {title}
            </motion.h2>

            {subtitle && (
              <motion.p
                initial={reduced ? false : { opacity: 0, y: 10 }}
                animate={reduced ? { opacity: 1 } : { opacity: 1, y: 0 }}
                transition={
                  reduced
                    ? { duration: 0.2 }
                    : { delay: 0.34, duration: dur.slow, ease: ease.spring }
                }
                className="mt-3 max-w-[28ch] text-sm leading-relaxed text-mist"
              >
                {subtitle}
              </motion.p>
            )}

            {pending && pendingLabel && (
              <motion.p
                data-testid="completion-pending"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.2 }}
                className="mt-5 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 py-2 text-xs font-semibold text-mist"
              >
                <motion.span
                  aria-hidden
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ background: t.ring }}
                  animate={reduced ? { opacity: 1 } : { opacity: [0.35, 1, 0.35] }}
                  transition={reduced ? { duration: 0.2 } : { duration: 1.4, repeat: Infinity }}
                />
                {pendingLabel}
              </motion.p>
            )}

            {children && (
              <motion.div
                initial={reduced ? false : { opacity: 0, y: 14 }}
                animate={reduced ? { opacity: 1 } : { opacity: 1, y: 0 }}
                transition={
                  reduced
                    ? { duration: 0.22 }
                    : { delay: 0.46, duration: dur.slow, ease: ease.spring }
                }
                className="mt-6 w-full max-w-sm sm:mt-8"
              >
                {children}
              </motion.div>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
  return typeof document !== "undefined" ? createPortal(scene, document.body) : scene;
}
