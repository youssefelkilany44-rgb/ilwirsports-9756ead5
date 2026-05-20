import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { authBoot } from "@/lib/auth-boot";

const SESSION_KEY = "ilwir:intro-shown";
const MIN_MS = 600;
const MAX_MS = 1800;

export function IntroSplash() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (sessionStorage.getItem(SESSION_KEY)) return;
    setShow(true);
    sessionStorage.setItem(SESSION_KEY, "1");

    const start = Date.now();
    let cancelled = false;
    const hide = () => {
      if (cancelled) return;
      const elapsed = Date.now() - start;
      const wait = Math.max(0, MIN_MS - elapsed);
      setTimeout(() => !cancelled && setShow(false), wait);
    };

    // Hide as soon as auth boot resolves, but never sooner than MIN_MS and
    // never later than MAX_MS — guarantees a premium, predictable splash.
    const hard = setTimeout(hide, MAX_MS);
    void authBoot.ready().then(hide);

    return () => {
      cancelled = true;
      clearTimeout(hard);
    };
  }, []);

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, scale: 1.05, transition: { duration: 0.5, ease: [0.22, 1, 0.36, 1] } }}
          className="fixed inset-0 z-[200] flex items-center justify-center bg-background"
          aria-label="ILWIR intro"
        >
          {/* radial energy */}
          <motion.div
            aria-hidden
            initial={{ opacity: 0, scale: 0.6 }}
            animate={{ opacity: 1, scale: 1.4 }}
            transition={{ duration: 1.6, ease: "easeOut" }}
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                "radial-gradient(45% 38% at 50% 45%, oklch(0.55 0.16 160 / 0.55), transparent 70%), radial-gradient(60% 50% at 50% 100%, oklch(0.55 0.10 82 / 0.18), transparent 75%)",
            }}
          />
          {/* sweeping ring */}
          <motion.div
            aria-hidden
            initial={{ opacity: 0, scale: 0.4, rotate: -30 }}
            animate={{ opacity: [0, 0.8, 0], scale: [0.4, 1.4, 1.8], rotate: 30 }}
            transition={{ duration: 1.8, ease: "easeOut" }}
            className="absolute h-72 w-72 rounded-full border border-emerald-400/40"
          />

          <div className="relative z-10 flex flex-col items-center">
            <motion.div
              initial={{ scale: 0.5, opacity: 0, rotate: -8 }}
              animate={{ scale: 1, opacity: 1, rotate: 0 }}
              transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
              className="relative grid h-24 w-24 place-items-center rounded-3xl bg-gradient-emerald shadow-emerald-soft"
            >
              <motion.span
                initial={{ y: 8, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ delay: 0.25, duration: 0.45 }}
                className="font-display text-5xl font-bold text-primary-foreground"
              >
                I
              </motion.span>
              <motion.span
                aria-hidden
                initial={{ opacity: 0 }}
                animate={{ opacity: [0, 0.6, 0] }}
                transition={{ delay: 0.6, duration: 1.2, ease: "easeOut" }}
                className="absolute inset-0 rounded-3xl ring-2 ring-emerald-300/50"
              />
            </motion.div>

            <div className="mt-6 flex gap-[3px] overflow-hidden">
              {"ILWIR".split("").map((ch, i) => (
                <motion.span
                  key={i}
                  initial={{ y: 24, opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  transition={{ delay: 0.55 + i * 0.06, duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
                  className="font-display text-[34px] font-bold tracking-[0.18em] text-pearl"
                >
                  {ch}
                </motion.span>
              ))}
            </div>

            <motion.p
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 1.05, duration: 0.5 }}
              className="mt-3 text-[10px] font-semibold uppercase tracking-[0.5em] text-emerald-glow"
            >
              No Ego · Just ILWIR
            </motion.p>

            <motion.div
              initial={{ scaleX: 0 }}
              animate={{ scaleX: 1 }}
              transition={{ delay: 1.3, duration: 0.9, ease: "easeInOut" }}
              className="mt-6 h-[2px] w-32 origin-left bg-gradient-to-r from-transparent via-emerald-400 to-transparent"
            />
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
