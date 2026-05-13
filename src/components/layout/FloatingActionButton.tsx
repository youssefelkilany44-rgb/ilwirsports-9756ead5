/**
 * FloatingActionButton — shared FAB used across the app.
 *
 * - Sits above the persistent bottom nav using --fab-offset (which already
 *   includes iOS/Android safe-area via --bottom-nav-h).
 * - Optional scroll-aware behavior: hides on scroll-down, re-emerges on
 *   scroll-up, and collapses an extended label into icon-only after the
 *   user begins browsing.
 * - Honors prefers-reduced-motion.
 *
 * One component, reused by Sessions, Clubs and any future hosting flow,
 * so positioning + behavior stay consistent.
 */
import * as React from "react";
import { Link } from "@tanstack/react-router";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { tap, transitions } from "@/lib/motion";
import { cn } from "@/lib/utils";

export interface FloatingActionButtonProps {
  to: string;
  icon: React.ReactNode;
  label: string;
  /** ARIA label / tooltip. Defaults to `label`. */
  ariaLabel?: string;
  /** Show extended pill at top of page; collapse to icon while scrolling. */
  extendable?: boolean;
  /** Hide on scroll-down, re-show on scroll-up. */
  hideOnScroll?: boolean;
  /** Visually hidden completely (e.g. when a sheet/modal is open). */
  hidden?: boolean;
  /** Hide automatically when the bottom nav is absent. */
  hideWhenNoBottomNav?: boolean;
  /** CSS selector for elements the FAB should never visually collide with. */
  avoidSelectors?: string;
  /** Minimum gap around avoided elements before the FAB hides. */
  collisionPadding?: number;
  /** Permanently collapse the pill into icon-only on constrained views. */
  compact?: boolean;
  /** Render a soft live-pulse glow behind the FAB. Pointer-events-none. */
  pulse?: boolean;
  className?: string;
}

export function FloatingActionButton({
  to,
  icon,
  label,
  ariaLabel,
  extendable = true,
  hideOnScroll = true,
  hidden = false,
  hideWhenNoBottomNav = false,
  avoidSelectors = "[data-fab-avoid]",
  collisionPadding = 18,
  compact = false,
  pulse = false,
  className,
}: FloatingActionButtonProps) {
  const reduce = useReducedMotion();
  const [scrolledPast, setScrolledPast] = React.useState(false);
  const [scrollHidden, setScrollHidden] = React.useState(false);
  const [collisionHidden, setCollisionHidden] = React.useState(false);
  const [bottomNavHeight, setBottomNavHeight] = React.useState<number | null>(null);
  const fabRef = React.useRef<HTMLDivElement | null>(null);
  const lastY = React.useRef(0);

  React.useEffect(() => {
    if (typeof window === "undefined") return;
    if (!hideOnScroll && !extendable) return;
    lastY.current = window.scrollY;
    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        const y = window.scrollY;
        const dy = y - lastY.current;
        if (hideOnScroll) {
          if (dy > 8 && y > 120) setScrollHidden(true);
          else if (dy < -6) setScrollHidden(false);
        }
        if (extendable) setScrolledPast(y > 80);
        lastY.current = y;
        ticking = false;
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [hideOnScroll, extendable]);

  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const nav = document.querySelector<HTMLElement>("[data-bottom-nav]");
    const sync = () => setBottomNavHeight(nav?.offsetHeight ?? 0);
    sync();
    if (!nav || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(sync);
    ro.observe(nav);
    window.addEventListener("resize", sync, { passive: true });
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", sync);
    };
  }, []);

  const shouldRender = !hidden && !scrollHidden && !(hideWhenNoBottomNav && bottomNavHeight === 0);
  const expanded = compact ? false : extendable ? !scrolledPast : false;
  const bottomOffset =
    bottomNavHeight && bottomNavHeight > 0
      ? `calc(${bottomNavHeight}px + var(--fab-gap))`
      : "calc(env(safe-area-inset-bottom) + var(--fab-gap))";
  const visible = shouldRender && !collisionHidden;

  React.useEffect(() => {
    if (typeof window === "undefined" || !avoidSelectors || !shouldRender) {
      setCollisionHidden(false);
      return;
    }
    let raf = 0;
    const checkCollision = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const fab = fabRef.current;
        if (!fab) return;
        const a = fab.getBoundingClientRect();
        const candidates = Array.from(document.querySelectorAll<HTMLElement>(avoidSelectors));
        const collides = candidates.some((el) => {
          if (el.contains(fab)) return false;
          const b = el.getBoundingClientRect();
          if (b.width === 0 || b.height === 0) return false;
          return !(
            a.right + collisionPadding < b.left ||
            a.left - collisionPadding > b.right ||
            a.bottom + collisionPadding < b.top ||
            a.top - collisionPadding > b.bottom
          );
        });
        setCollisionHidden(collides);
      });
    };
    checkCollision();
    window.addEventListener("scroll", checkCollision, { passive: true });
    window.addEventListener("resize", checkCollision, { passive: true });
    const mo = new MutationObserver(checkCollision);
    mo.observe(document.body, { childList: true, subtree: true });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", checkCollision);
      window.removeEventListener("resize", checkCollision);
      mo.disconnect();
    };
  }, [avoidSelectors, collisionPadding, shouldRender, expanded, bottomOffset]);

  const debugEnabled =
    typeof window !== "undefined" &&
    (new URLSearchParams(window.location.search).has("debugFab") ||
      window.localStorage?.getItem("debugFab") === "1");

  const debugReason = !visible
    ? hidden
      ? "hidden prop (e.g. sheet open)"
      : scrollHidden
        ? "scroll-down hide"
        : collisionHidden
          ? "collision with [data-fab-avoid]"
          : hideWhenNoBottomNav && bottomNavHeight === 0
            ? "no bottom nav present"
            : "unknown"
    : "visible";

  return (
    <div
      className={cn(
        "pointer-events-none fixed inset-x-0 z-40 flex justify-end px-[var(--fab-edge-gutter)]",
        className,
      )}
      style={{ bottom: bottomOffset }}
      aria-hidden={!visible}
    >
      {debugEnabled && (
        <div
          className="pointer-events-none absolute bottom-full right-3 mb-2 rounded-md bg-black/80 px-2 py-1 font-mono text-[10px] leading-tight text-white shadow-lg"
          style={{ zIndex: 60 }}
        >
          <div>FAB: {visible ? "✓ visible" : `✗ ${debugReason}`}</div>
          <div>scrollHidden: {String(scrollHidden)}</div>
          <div>collision: {String(collisionHidden)}</div>
          <div>hidden prop: {String(hidden)}</div>
          <div>navH: {bottomNavHeight ?? "?"}px</div>
          <div>scrolledPast: {String(scrolledPast)}</div>
          <div>bottom: {bottomOffset}</div>
        </div>
      )}
      <AnimatePresence initial={false}>
        {shouldRender && (
          <motion.div
            key="fab"
            ref={fabRef}
            initial={{ opacity: 0, y: 24, scale: 0.9 }}
            animate={
              collisionHidden
                ? { opacity: 0, y: 18, scale: 0.92 }
                :
              reduce
                ? { opacity: 1, y: 0, scale: 1 }
                : {
                    opacity: 1,
                    y: [0, -3, 0],
                    scale: 1,
                    transition: {
                      opacity: { duration: 0.22 },
                      scale: { type: "spring", stiffness: 380, damping: 28 },
                      y: { duration: 3.4, repeat: Infinity, ease: "easeInOut" },
                    },
                  }
            }
            exit={{ opacity: 0, y: 18, scale: 0.92, transition: { duration: 0.18 } }}
            className={cn("pointer-events-auto", collisionHidden && "pointer-events-none")}
          >
            <motion.div whileTap={tap} transition={transitions.spring}>
              <Link
                to={to}
                aria-label={ariaLabel ?? label}
                title={ariaLabel ?? label}
                className="group relative inline-flex items-center overflow-hidden rounded-full bg-gradient-emerald font-display font-bold text-primary-foreground tracking-tight shadow-[0_18px_46px_-14px_color-mix(in_oklab,var(--emerald-core)_70%,transparent),0_0_0_1px_color-mix(in_oklab,var(--emerald-glow)_40%,transparent)] transition-[padding,box-shadow] duration-300 ease-[var(--ease-spring)] focus-visible:ring-2 focus-visible:ring-pearl focus-visible:outline-none"
                style={{
                  paddingInline: expanded ? "1.25rem" : "0",
                  paddingBlock: 0,
                  height: "3.5rem",
                  minWidth: "3.5rem",
                }}
              >
                <span
                  aria-hidden
                  className="pointer-events-none absolute -inset-2 rounded-full opacity-70 blur-xl"
                  style={{
                    background:
                      "radial-gradient(50% 50% at 50% 50%, color-mix(in oklab, var(--emerald-glow) 55%, transparent) 0%, transparent 70%)",
                  }}
                />
                {pulse && !reduce && (
                  <>
                    <style>{`
                      @keyframes fab-live-pulse {
                        0%   { transform: scale(1);   opacity: .55; }
                        70%  { transform: scale(1.6); opacity: 0;   }
                        100% { transform: scale(1.6); opacity: 0;   }
                      }
                      @keyframes fab-live-breathe {
                        0%, 100% { opacity: .35; }
                        50%      { opacity: .8;  }
                      }
                      @media (prefers-reduced-motion: reduce) {
                        .fab-pulse-ring, .fab-pulse-breathe { animation: none !important; }
                      }
                    `}</style>
                    <span
                      aria-hidden
                      className="fab-pulse-ring pointer-events-none absolute inset-0 rounded-full"
                      style={{
                        boxShadow:
                          "0 0 0 2px color-mix(in oklab, var(--emerald-glow) 60%, transparent)",
                        animation: "fab-live-pulse 2.6s ease-out infinite",
                      }}
                    />
                    <span
                      aria-hidden
                      className="fab-pulse-ring pointer-events-none absolute inset-0 rounded-full"
                      style={{
                        boxShadow:
                          "0 0 0 2px color-mix(in oklab, var(--gold) 50%, transparent)",
                        animation: "fab-live-pulse 2.6s ease-out 1.3s infinite",
                      }}
                    />
                    <span
                      aria-hidden
                      className="fab-pulse-breathe pointer-events-none absolute -inset-3 rounded-full blur-2xl"
                      style={{
                        background:
                          "radial-gradient(50% 50% at 50% 50%, color-mix(in oklab, var(--emerald-glow) 45%, transparent) 0%, transparent 70%)",
                        animation: "fab-live-breathe 3.2s ease-in-out infinite",
                      }}
                    />
                  </>
                )}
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
                    whileHover={reduce ? undefined : { rotate: 90 }}
                    transition={transitions.spring}
                  >
                    {icon}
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
                      {label}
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
