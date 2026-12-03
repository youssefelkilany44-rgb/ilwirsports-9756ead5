/**
 * ILWIR SPORTS — Fast, unified luxury launch splash (0ms → 850ms).
 *
 * Scripted, one-shot GPU choreography (zero infinite loops, gated by reduced-motion):
 *   0.00s  obsidian + subtle cobalt/emerald/gold volumetric atmosphere + large crest materialize
 *   0.14s  brushed gold metallic light sweep across the crest
 *   0.18s  "ILWIR SPORTS" wordmark + Five Pillars micro-strip fade in
 *   0.25s  subtle radial aura breath & luxury gold accent line
 *   0.85s  smooth fade out into the app (hard ceiling 950ms)
 *
 * THE OVERLAY MUST NEVER SWALLOW INPUT OR DELAY DEEP LINKS:
 *   1. `pointer-events-none` — taps fall through immediately.
 *   2. Any real intent (pointer, key, wheel, touch) skips straight to the fade.
 *   3. `shouldPlayIntroSplash` restricts playback strictly to first cold root launch
 *      in standalone PWA mode — never blocking `/sessions/:id`, `/store`, `/checkout`,
 *      or push notification deep links.
 */
import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { authBoot } from "@/lib/auth-boot";
import {
  isStandaloneDisplayMode,
  markIntroSplashPlayed,
  readIntroSplashPlayed,
  shouldPlayIntroSplash,
} from "@/lib/intro-splash-scope";

// Compact 320px WebP for crisp large crest rendering, with RT-06 192px display
// WebP/PNG fallbacks (never the 512px PWA manifest icon).
const appIconIntro = "/icon-intro.webp";
const appIcon = "/icon-192.display.webp";
const appIconFallback = "/icon-192.display.png";

const SESSION_KEY = "ilwir:intro-shown";
// Unified fast choreography: visible reveal finishes by 850ms, hard cap 950ms.
const MIN_MS = 850;
const MAX_MS = 950;

const EASE_OUT = [0.22, 1, 0.36, 1] as const;
/** Any of these means the visitor is already trying to use the app. */
const SKIP_EVENTS = ["pointerdown", "keydown", "wheel", "touchstart"] as const;

export function IntroSplash() {
  const [show, setShow] = useState(false);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (sessionStorage.getItem(SESSION_KEY)) return;
    if (document.visibilityState === "hidden") {
      sessionStorage.setItem(SESSION_KEY, "1");
      return;
    }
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

  const handleImgError = (el: HTMLImageElement) => {
    if (el.src.endsWith(appIconIntro)) {
      el.src = appIcon;
    } else if (el.src.endsWith(appIcon)) {
      el.src = appIconFallback;
    }
  };

  if (reducedMotion) {
    return (
      <AnimatePresence>
        {show && (
          <motion.div
            initial={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.25 } }}
            className="pointer-events-none fixed inset-0 z-[200] flex flex-col items-center justify-center overflow-hidden bg-[#070A0F]"
            aria-label="ILWIR SPORTS"
          >
            <img
              src={appIconIntro}
              onError={(e) => handleImgError(e.currentTarget)}
              alt="ILWIR SPORTS"
              width={208}
              height={208}
              className="h-48 w-48 object-contain sm:h-52 sm:w-52"
            />
            <p className="mt-5 font-display text-lg font-bold tracking-[0.34em] text-pearl">
              ILWIR SPORTS
            </p>
            <p className="mt-2 text-[10px] font-semibold uppercase tracking-[0.26em] text-[oklch(0.84_0.12_84)]">
              Iman · Leadership · Workrate · Ikhlas · Respect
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
          exit={{ opacity: 0, scale: 1.03, transition: { duration: 0.32, ease: EASE_OUT } }}
          className="pointer-events-none fixed inset-0 z-[200] overflow-hidden overscroll-none bg-[#070A0F] contain-[paint]"
          aria-label="ILWIR SPORTS"
        >
          {/* Deep midnight obsidian + subtle sapphire/cobalt + emerald + gold atmosphere */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                "radial-gradient(95% 65% at 50% 42%, oklch(0.32 0.09 252 / 0.36), transparent 64%), radial-gradient(110% 60% at 50% 108%, oklch(0.36 0.12 160 / 0.34), transparent 58%), radial-gradient(60% 45% at 50% 35%, oklch(0.76 0.13 84 / 0.12), transparent 70%)",
            }}
          />

          {/* 0.05s emerald-gold core pulse */}
          <motion.div
            aria-hidden
            initial={{ opacity: 0, scale: 0.6 }}
            animate={{ opacity: [0, 0.85, 0.55], scale: [0.6, 1.25, 1.45] }}
            transition={{ delay: 0.05, duration: 0.75, ease: "easeOut", times: [0, 0.45, 1] }}
            className="absolute left-1/2 top-1/2 h-[360px] w-[360px] -translate-x-1/2 -translate-y-1/2 rounded-full"
            style={{
              background:
                "radial-gradient(closest-side, oklch(0.62 0.16 160 / 0.42), oklch(0.45 0.12 252 / 0.16) 52%, transparent 76%)",
              filter: "blur(10px)",
            }}
          />

          {/* Centered large transparent crest + wordmark + Five Pillars */}
          <div className="relative z-10 flex h-full w-full flex-col items-center justify-center px-6 text-center">
            <motion.div
              initial={{ opacity: 0, scale: 0.84 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: 0, duration: 0.32, ease: EASE_OUT }}
              className="relative"
            >
              {/* Soft gold-emerald studio halo behind crest */}
              <div
                aria-hidden
                className="absolute inset-0 -z-10 rounded-full"
                style={{
                  background:
                    "radial-gradient(closest-side, oklch(0.78 0.13 84 / 0.28), oklch(0.55 0.15 160 / 0.22) 55%, transparent 78%)",
                  filter: "blur(20px)",
                  transform: "scale(1.3)",
                }}
              />
              <img
                src={appIconIntro}
                onError={(e) => handleImgError(e.currentTarget)}
                alt="ILWIR SPORTS"
                width={224}
                height={224}
                className="h-48 w-48 object-contain drop-shadow-[0_24px_48px_rgba(0,0,0,0.75)] sm:h-56 sm:w-56"
              />

              {/* 0.14s brushed gold metallic shimmer sweep */}
              <motion.div
                aria-hidden
                initial={{ opacity: 0, x: "-115%" }}
                animate={{ opacity: [0, 0.9, 0], x: ["-115%", "115%", "115%"] }}
                transition={{ delay: 0.14, duration: 0.42, ease: "easeInOut", times: [0, 0.65, 1] }}
                className="pointer-events-none absolute inset-0 overflow-hidden rounded-full"
              >
                <div
                  className="h-full w-1/2"
                  style={{
                    background:
                      "linear-gradient(105deg, transparent 28%, oklch(0.95 0.13 88 / 0.48) 50%, transparent 72%)",
                    filter: "blur(2px)",
                  }}
                />
              </motion.div>
            </motion.div>

            {/* 0.18s wordmark — decorative; the page owns the only H1. */}
            <motion.p
              aria-hidden="true"
              initial={{ opacity: 0, y: 10, letterSpacing: "0.42em" }}
              animate={{ opacity: 1, y: 0, letterSpacing: "0.32em" }}
              transition={{ delay: 0.18, duration: 0.34, ease: EASE_OUT }}
              className="mt-6 font-display text-[22px] font-bold uppercase text-pearl sm:text-2xl"
              style={{
                textShadow:
                  "0 2px 20px rgba(0,0,0,0.75), 0 0 18px oklch(0.78 0.14 82 / 0.24)",
              }}
            >
              ILWIR SPORTS
            </motion.p>

            {/* 0.24s Five Pillars micro-strip */}
            <motion.p
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.24, duration: 0.32, ease: EASE_OUT }}
              className="mt-2.5 text-[10px] font-semibold uppercase tracking-[0.26em] sm:text-[11px]"
              style={{ color: "oklch(0.86 0.12 84)" }}
            >
              Iman · Leadership · Workrate · Ikhlas · Respect
            </motion.p>

            {/* 0.28s brushed gold underline accent */}
            <motion.div
              aria-hidden
              initial={{ scaleX: 0, opacity: 0 }}
              animate={{ scaleX: 1, opacity: 1 }}
              transition={{ delay: 0.28, duration: 0.35, ease: "easeOut" }}
              className="mt-4 h-px w-44 origin-center"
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
