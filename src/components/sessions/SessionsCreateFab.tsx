/**
 * SessionsCreateFab — premium floating Create-Session action.
 *
 * Behavior:
 *  - Sits above the persistent bottom nav using --bottom-nav-h + safe-area.
 *  - Hides on scroll-down (so cards aren't covered) and re-emerges on
 *    scroll-up.
 *  - Subtle floating idle motion + emerald glow + gold flash on hover.
 *  - Expands into a labeled pill on first appearance, collapses to icon
 *    after a moment so it integrates with the layout instead of dominating.
 */
import * as React from "react";
import { Link } from "@tanstack/react-router";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { Plus } from "lucide-react";
import { tap, transitions } from "@/lib/motion";

export function SessionsCreateFab() {
  const reduce = useReducedMotion();
  const [visible, setVisible] = React.useState(true);
  const [expanded, setExpanded] = React.useState(true);
  const lastY = React.useRef(0);

  React.useEffect(() => {
    if (typeof window === "undefined") return;
    lastY.current = window.scrollY;
    let ticking = false;

    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        const y = window.scrollY;
        const dy = y - lastY.current;
        // hide on intentional scroll-down past first viewport
        if (dy > 8 && y > 120) setVisible(false);
        else if (dy < -6) setVisible(true);
        // collapse pill into icon once user starts browsing
        if (y > 80) setExpanded(false);
        else setExpanded(true);
        lastY.current = y;
        ticking = false;
      });
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <div
      className="pointer-events-none fixed inset-x-0 z-40 flex justify-end px-5"
      style={{ bottom: "calc(var(--bottom-nav-h) + 1.25rem)" }}
      aria-hidden={!visible}
    >
      <AnimatePresence initial={false}>
        {visible && (
          <motion.div
            key="fab"
            initial={{ opacity: 0, y: 24, scale: 0.9 }}
            animate={
              reduce
                ? { opacity: 1, y: 0, scale: 1 }
                : {
                    opacity: 1,
                    y: [0, -3, 0],
                    scale: 1,
                    transition: {
                      opacity: { duration: 0.22 },
                      scale: { type: "spring", stiffness: 380, damping: 28 },
                      y: {
                        duration: 3.4,
                        repeat: Infinity,
                        ease: "easeInOut",
                      },
                    },
                  }
            }
            exit={{ opacity: 0, y: 18, scale: 0.92, transition: { duration: 0.18 } }}
            className="pointer-events-auto"
          >
            <motion.div whileTap={tap} transition={transitions.spring}>
              <Link
                to="/sessions/new"
                aria-label="Host a new session"
                title="Host a new session"
                className="group relative inline-flex items-center overflow-hidden rounded-full bg-gradient-emerald font-display font-bold text-primary-foreground tracking-tight shadow-[0_18px_46px_-14px_color-mix(in_oklab,var(--emerald-core)_70%,transparent),0_0_0_1px_color-mix(in_oklab,var(--emerald-glow)_40%,transparent)] transition-[padding,box-shadow] duration-300 ease-[var(--ease-spring)] focus-visible:ring-2 focus-visible:ring-pearl focus-visible:outline-none"
                style={{
                  paddingInline: expanded ? "1.25rem" : "0",
                  paddingBlock: 0,
                  height: "3.5rem",
                  minWidth: "3.5rem",
                }}
              >
                {/* breathing emerald aura */}
                <span
                  aria-hidden
                  className="pointer-events-none absolute -inset-2 rounded-full opacity-70 blur-xl"
                  style={{
                    background:
                      "radial-gradient(50% 50% at 50% 50%, color-mix(in oklab, var(--emerald-glow) 55%, transparent) 0%, transparent 70%)",
                  }}
                />
                {/* gold sweep on hover */}
                <span
                  aria-hidden
                  className="pointer-events-none absolute inset-0 -translate-x-full opacity-0 transition-all duration-700 group-hover:translate-x-full group-hover:opacity-100"
                  style={{
                    background:
                      "linear-gradient(110deg, transparent 30%, color-mix(in oklab, var(--gold) 55%, transparent) 50%, transparent 70%)",
                    filter: "blur(6px)",
                  }}
                />
                <span className="relative z-10 grid h-14 w-14 shrink-0 place-items-center">
                  <motion.span
                    animate={{ rotate: expanded ? 0 : 0 }}
                    whileHover={reduce ? undefined : { rotate: 90 }}
                    transition={transitions.spring}
                  >
                    <Plus className="h-6 w-6" strokeWidth={2.4} />
                  </motion.span>
                </span>
                <AnimatePresence initial={false}>
                  {expanded && (
                    <motion.span
                      key="label"
                      initial={{ opacity: 0, width: 0, marginLeft: 0 }}
                      animate={{ opacity: 1, width: "auto", marginLeft: 4, marginRight: 8 }}
                      exit={{ opacity: 0, width: 0, marginLeft: 0, marginRight: 0 }}
                      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                      className="relative z-10 overflow-hidden whitespace-nowrap text-[13px] uppercase tracking-[0.22em]"
                    >
                      Host
                    </motion.span>
                  )}
                </AnimatePresence>
              </Link>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
