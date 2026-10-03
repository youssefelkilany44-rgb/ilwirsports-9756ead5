/**
 * ILWIR SPORTS — Cinematic launch splash.
 *
 * Scripted, one-shot sequence (no infinite loops, gated by reduced-motion):
 *   0.0s   black hold
 *   0.2s   emerald core pulse blooms from center
 *   0.6s   crescent shield emblem materializes
 *   1.0s   gold metallic light sweep across the emblem
 *   1.5s   emerald energy ring expands outward
 *   2.0s   luxury particle field activates
 *   2.3s   "ILWIR SPORTS" wordmark fades in
 *   2.8s   "NO EGO. JUST ILWIR." tagline appears
 *   3.4s   emblem performs subtle premium scale breath
 *   4.0s   smooth fade to the app
 *
 * Auth boot may resolve before 4.0s; in that case we still hold the splash
 * to MIN_MS to preserve the cinematic feel, then fade out. If auth takes
 * longer than MAX_MS we hide anyway to never block the app.
 *
 * THE OVERLAY MUST NEVER SWALLOW INPUT. It is decorative: it renders from the
 * root layout over EVERY route, so anything it intercepts is a dead tap
 * somewhere else in the app. Three guarantees keep that true:
 *   1. `pointer-events-none` — taps fall through to the real UI underneath, so
 *      the app is usable from the first frame instead of the fifth second.
 *   2. Any real intent (pointer, key, wheel, touch) skips straight to the fade.
 *      Someone who came to do something outranks the cinematic.
 *   3. A tab that is hidden at mount never starts the sequence at all.
 *      Background tabs (opened from a share sheet, or restored on browser
 *      launch) throttle timers and pause rAF, so the splash would otherwise sit
 *      there frozen and opaque until the tab is focused.
 */
import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { authBoot } from "@/lib/auth-boot";
import {
  isStandaloneDisplayMode,
  markIntroSplashPlayed,
  readIntroSplashPlayed,
  shouldPlayIntroSplash,
} from "@/lib/intro-splash-scope";
// The splash renders from the root layout on EVERY route, so its asset ships on
// first paint app-wide. RT-06: the 512px PWA icon (429KB) was the LCP element
// on home + store. The cinematic renders at most 176 CSS px (352 @2x), so the
// display-size WebP (~10KB, 192px — comfortably above the largest render) is
// the visual first-paint asset, with the optimized PNG as fallback. The PWA
// 512 icon stays in the manifest for installation; it is never the LCP image.
const appIcon = "/icon-192.display.webp";
const appIconFallback = "/icon-192.display.png";

const SESSION_KEY = "ilwir:intro-shown";
// Total scripted duration — never exit before the cinematic completes.
// FR-I01: the whole visible sequence is capped at ~1.2s.
const MIN_MS = 1100;
// Hard ceiling — never block forever even if auth boot stalls.
const MAX_MS = 1200;

const EASE_OUT = [0.22, 1, 0.36, 1] as const;
/** Any of these means the visitor is already trying to use the app. */
const SKIP_EVENTS = ["pointerdown", "keydown", "wheel", "touchstart"] as const;

export function IntroSplash() {
  const [show, setShow] = useState(false);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (sessionStorage.getItem(SESSION_KEY)) return;
    // Nobody is watching a cinematic in a background tab, and a hidden tab
    // throttles setTimeout and pauses rAF — the sequence would freeze mid-way
    // and still be sitting there when the tab is finally focused.
    if (document.visibilityState === "hidden") {
      sessionStorage.setItem(SESSION_KEY, "1");
      return;
    }
    // FR-I01: the cinematic is a PWA install moment — app root, standalone
    // display mode, first launch of this install only. Every other surface
    // (/store, /sessions, search destinations, browser tabs) goes straight
    // to the app.
    const alreadyPlayed = readIntroSplashPlayed();
    if (
      !shouldPlayIntroSplash(window.location.pathname, {
        standalone: isStandaloneDisplayMode(),
        alreadyPlayed,
      })
    ) {
      sessionStorage.setItem(SESSION_KEY, "1");
      return;
    }
    setShow(true);
    sessionStorage.setItem(SESSION_KEY, "1");
    if (!alreadyPlayed) markIntroSplashPlayed();

    const start = Date.now();
    let cancelled = false;
    const hide = () => {
      if (cancelled) return;
      const elapsed = Date.now() - start;
      const wait = Math.max(0, MIN_MS - elapsed);
      setTimeout(() => !cancelled && setShow(false), wait);
    };
    // Someone who has already reached for the screen wants the app, not the
    // intro. Cut to the fade immediately rather than holding out MIN_MS.
    const skip = () => {
      if (cancelled) return;
      cancelled = true;
      setShow(false);
    };

    const hard = setTimeout(hide, MAX_MS);
    void authBoot.ready().then(hide);

    const opts = { passive: true, once: true } as const;
    for (const evt of SKIP_EVENTS) window.addEventListener(evt, skip, opts);

    return () => {
      cancelled = true;
      clearTimeout(hard);
      for (const evt of SKIP_EVENTS) window.removeEventListener(evt, skip);
    };
  }, []);

  // Pre-compute particle field — deterministic across re-renders.
  const particles = useMemo(
    () =>
      Array.from({ length: 18 }).map((_, i) => {
        const angle = (i / 18) * Math.PI * 2;
        const radius = 110 + ((i * 37) % 110);
        return {
          id: i,
          x: Math.cos(angle) * radius,
          y: Math.sin(angle) * radius,
          delay: 2.0 + (i % 6) * 0.05,
          size: 2 + ((i * 13) % 4),
        };
      }),
    [],
  );

  // Reduced motion: collapse to a clean static frame, still respect MIN_MS.
  if (reducedMotion) {
    return (
      <AnimatePresence>
        {show && (
          <motion.div
            initial={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.4 } }}
            className="pointer-events-none fixed inset-0 z-[200] flex flex-col items-center justify-center overflow-hidden bg-background"
            aria-label="ILWIR SPORTS"
          >
            <img
              src={appIcon}
              onError={(e) => {
                const el = e.currentTarget;
                if (el.src !== appIconFallback) el.src = appIconFallback;
              }}
              alt="ILWIR SPORTS"
              width={144}
              height={144}
              className="h-36 w-36 rounded-3xl object-contain"
            />
            <p className="mt-6 font-display text-lg font-bold tracking-[0.35em] text-pearl">
              ILWIR SPORTS
            </p>
            <p className="mt-2 text-[10px] font-semibold uppercase tracking-[0.5em] text-[oklch(0.78_0.12_82)]">
              No Ego · Just ILWIR
            </p>
          </motion.div>
        )}
      </AnimatePresence>
    );
  }

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, scale: 1.04, transition: { duration: 0.55, ease: EASE_OUT } }}
          className="pointer-events-none fixed inset-0 z-[200] overflow-hidden overscroll-none bg-background contain-[paint]"
          aria-label="ILWIR SPORTS"
        >
          {/* Stadium volumetric atmosphere — bottom uplight + emerald wash. */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                "radial-gradient(120% 70% at 50% 110%, oklch(0.38 0.12 160 / 0.45), transparent 60%), radial-gradient(80% 60% at 50% -10%, oklch(0.18 0.04 160 / 0.55), transparent 70%)",
            }}
          />

          {/* 0.2s emerald core pulse */}
          <motion.div
            aria-hidden
            initial={{ opacity: 0, scale: 0.4 }}
            animate={{ opacity: [0, 0.85, 0.5], scale: [0.4, 1.6, 1.9] }}
            transition={{ delay: 0.2, duration: 1.8, ease: "easeOut", times: [0, 0.45, 1] }}
            className="absolute left-1/2 top-1/2 h-[420px] w-[420px] -translate-x-1/2 -translate-y-1/2 rounded-full"
            style={{
              background:
                "radial-gradient(closest-side, oklch(0.62 0.18 160 / 0.55), oklch(0.42 0.14 160 / 0.18) 55%, transparent 75%)",
              filter: "blur(8px)",
            }}
          />

          {/* 1.5s expanding emerald energy ring */}
          <motion.div
            aria-hidden
            initial={{ opacity: 0, scale: 0.3 }}
            animate={{ opacity: [0, 0.9, 0], scale: [0.3, 1.6, 2.3] }}
            transition={{ delay: 1.5, duration: 1.4, ease: "easeOut", times: [0, 0.35, 1] }}
            className="absolute left-1/2 top-1/2 h-72 w-72 -translate-x-1/2 -translate-y-1/2 rounded-full border-2"
            style={{
              borderColor: "oklch(0.78 0.14 82 / 0.55)",
              boxShadow:
                "0 0 60px oklch(0.62 0.18 160 / 0.45), inset 0 0 30px oklch(0.78 0.14 82 / 0.25)",
            }}
          />

          {/* 2.0s luxury particle field */}
          <div aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 h-0 w-0">
            {particles.map((p) => (
              <motion.span
                key={p.id}
                initial={{ opacity: 0, x: 0, y: 0, scale: 0 }}
                animate={{
                  opacity: [0, 1, 0],
                  x: p.x,
                  y: p.y,
                  scale: [0, 1, 0.6],
                }}
                transition={{ delay: p.delay, duration: 1.6, ease: "easeOut" }}
                className="absolute rounded-full"
                style={{
                  width: p.size,
                  height: p.size,
                  background: "oklch(0.86 0.12 84)",
                  boxShadow: "0 0 8px oklch(0.86 0.12 84 / 0.9)",
                }}
              />
            ))}
          </div>

          {/* Centered emblem + wordmark stack */}
          <div className="relative z-10 flex h-full w-full flex-col items-center justify-center px-6">
            {/* 0.6s emblem materialize + 3.4s scale breath */}
            <motion.div
              initial={{ opacity: 0, scale: 0.72 }}
              animate={{
                opacity: [0, 1, 1, 1, 1],
                scale: [0.72, 1, 1, 1.04, 1],
              }}
              transition={{
                delay: 0.6,
                duration: 3.0,
                ease: EASE_OUT,
                times: [0, 0.2, 0.6, 0.85, 1],
              }}
              className="relative"
            >
              {/* Soft emerald aura behind emblem */}
              <div
                aria-hidden
                className="absolute inset-0 -z-10 rounded-[36px]"
                style={{
                  background:
                    "radial-gradient(closest-side, oklch(0.62 0.18 160 / 0.45), transparent 75%)",
                  filter: "blur(24px)",
                  transform: "scale(1.4)",
                }}
              />
              <img
                src={appIcon}
                onError={(e) => {
                  const el = e.currentTarget;
                  if (el.src !== appIconFallback) el.src = appIconFallback;
                }}
                alt="ILWIR SPORTS"
                width={168}
                height={168}
                className="h-40 w-40 rounded-3xl object-contain drop-shadow-[0_30px_60px_oklch(0.05_0.02_160/0.8)] sm:h-44 sm:w-44"
              />

              {/* 1.0s gold metallic sweep across emblem */}
              <motion.div
                aria-hidden
                initial={{ opacity: 0, x: "-120%" }}
                animate={{ opacity: [0, 1, 0], x: ["-120%", "120%", "120%"] }}
                transition={{ delay: 1.0, duration: 1.1, ease: "easeInOut", times: [0, 0.7, 1] }}
                className="pointer-events-none absolute inset-0 overflow-hidden rounded-3xl"
              >
                <div
                  className="h-full w-1/2"
                  style={{
                    background:
                      "linear-gradient(105deg, transparent 30%, oklch(0.95 0.13 88 / 0.55) 50%, transparent 70%)",
                    filter: "blur(2px)",
                  }}
                />
              </motion.div>
            </motion.div>

            {/* 2.3s wordmark — decorative; the page owns the only H1. */}
            <motion.p
              aria-hidden="true"
              initial={{ opacity: 0, y: 14, letterSpacing: "0.5em" }}
              animate={{ opacity: 1, y: 0, letterSpacing: "0.32em" }}
              transition={{ delay: 2.3, duration: 0.7, ease: EASE_OUT }}
              className="mt-8 font-display text-[22px] font-bold uppercase text-pearl sm:text-2xl"
              style={{
                textShadow:
                  "0 2px 24px oklch(0.05 0.02 160 / 0.8), 0 0 18px oklch(0.78 0.14 82 / 0.18)",
              }}
            >
              ILWIR SPORTS
            </motion.p>

            {/* 2.8s tagline */}
            <motion.p
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 2.8, duration: 0.55, ease: EASE_OUT }}
              className="mt-3 text-[10px] font-semibold uppercase tracking-[0.55em]"
              style={{ color: "oklch(0.86 0.12 84)" }}
            >
              No Ego · Just ILWIR
            </motion.p>

            {/* Subtle gold underline accent */}
            <motion.div
              aria-hidden
              initial={{ scaleX: 0, opacity: 0 }}
              animate={{ scaleX: 1, opacity: 1 }}
              transition={{ delay: 3.0, duration: 0.8, ease: "easeOut" }}
              className="mt-5 h-px w-40 origin-center"
              style={{
                background:
                  "linear-gradient(90deg, transparent, oklch(0.78 0.14 82 / 0.85), transparent)",
              }}
            />
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
