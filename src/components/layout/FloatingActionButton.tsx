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
import { Link, useRouter } from "@tanstack/react-router";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { tap, transitions } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { useOverlaySuppressed } from "@/lib/overlay-coordinator";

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
  /**
   * Opt-in premium treatment (023 Sessions host): breathing emerald ring, a
   * 9s light sweep with a gold spark, spring press and a rotating "+".
   * Off by default, so every other FAB renders exactly as before.
   */
  premium?: boolean;
  className?: string;
}

/**
 * Shared premium surface for the Sessions host FAB, the empty-state CTA and
 * the header pill. Fixed dark ink: white on emerald is about 2.9:1 in the
 * light theme, so the foreground is pinned to keep text at or above 4.5:1
 * in both themes. Press is CSS and motion-safe only; it overshoots and settles.
 */
export const PREMIUM_ACTION_SURFACE =
  "bg-gradient-emerald text-[oklch(0.13_0_0)] shadow-[0_18px_46px_-14px_color-mix(in_oklab,var(--emerald-core)_70%,transparent),0_0_0_1px_color-mix(in_oklab,var(--emerald-glow)_40%,transparent)] transition-[transform,padding] duration-500 ease-[cubic-bezier(0.34,1.56,0.64,1)] motion-safe:active:duration-150 motion-safe:active:ease-out motion-safe:active:scale-[0.96] focus-visible:ring-2 focus-visible:ring-pearl focus-visible:outline-none";

/** The "+" rotates 90 degrees on hover or keyboard focus of its button (motion-safe only). */
export const PREMIUM_PLUS_CLASS =
  "inline-flex motion-safe:transition-transform motion-safe:duration-500 motion-safe:ease-[cubic-bezier(0.34,1.56,0.64,1)] motion-safe:group-hover:rotate-90 motion-safe:group-focus-visible:rotate-90";

const PREMIUM_FAB_LINK_CLASS = `group relative inline-flex items-center overflow-visible rounded-full font-display font-bold tracking-tight ${PREMIUM_ACTION_SURFACE}`;

/**
 * Breathing emerald ring around a premium action. Opacity and scale only, on a
 * 3.2s ease-in-out loop. Under reduced motion it stays static at a steady glow.
 */
export function PremiumActionGlow() {
  return (
    <span
      aria-hidden
      data-premium-glow=""
      className="pointer-events-none absolute -inset-1.5 rounded-full border opacity-70 motion-safe:animate-[ilwir-aura-breathe_3.2s_ease-in-out_infinite]"
      style={{ borderColor: "color-mix(in oklab, var(--emerald-glow) 60%, transparent)" }}
    />
  );
}

/**
 * One diagonal light sweep per 9s cycle (the first pass runs on mount), with a
 * tiny gold spark riding the sweep edge. Transform only. Removed under reduced motion.
 */
export function PremiumActionSweep() {
  return (
    <span
      aria-hidden
      data-premium-sweep=""
      className="pointer-events-none absolute inset-0 overflow-hidden rounded-full motion-reduce:hidden"
    >
      <span
        className="absolute inset-0 motion-safe:animate-[ilwir-host-sweep_9s_ease-out_infinite]"
        style={{
          background:
            "linear-gradient(108deg, transparent 36%, color-mix(in oklab, var(--gold) 40%, transparent) 46%, oklch(1 0 0 / 0.45) 50%, color-mix(in oklab, var(--gold) 65%, transparent) 54%, transparent 64%)",
        }}
      >
        <span
          className="absolute top-1/2 h-1 w-1 -translate-y-1/2 rounded-full"
          style={{
            left: "54%",
            background: "var(--gold)",
            boxShadow: "0 0 6px 1px color-mix(in oklab, var(--gold) 70%, transparent)",
          }}
        />
      </span>
    </span>
  );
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
  premium = false,
  className,
}: FloatingActionButtonProps) {
  const reduce = useReducedMotion();
  const router = useRouter();
  const [scrolledPast, setScrolledPast] = React.useState(false);
  const [scrollHidden, setScrollHidden] = React.useState(false);
  const [collisionHidden, setCollisionHidden] = React.useState(false);
  const [bottomNavHeight, setBottomNavHeight] = React.useState<number | null>(null);
  const fabRef = React.useRef<HTMLDivElement | null>(null);
  const lastY = React.useRef(0);

  // Contrast pass: one floating overlay at a time. FABs sit at the persistent
  // tier, so a transient overlay (install sheet, Playbook pill) hides them
  // until it closes.
  const overlaySuppressed = useOverlaySuppressed("fab", 30);

  // Eagerly preload the target route's chunk + loader the moment this FAB
  // mounts. The destination (e.g. /sessions/new) is heavy, and waiting for
  // touchstart "intent" preload still leaves visible lag on slow networks.
  // Doing it during idle time means the route is fully warm by the time the
  // user actually taps.
  React.useEffect(() => {
    if (typeof window === "undefined" || hidden) return;
    const idle: (cb: () => void) => number =
      "requestIdleCallback" in window
        ? (window as any).requestIdleCallback.bind(window)
        : (cb: () => void) => window.setTimeout(cb, 200) as unknown as number;
    const id = idle(() => {
      router.preloadRoute({ to: to as any }).catch(() => {});
    });
    return () => {
      const w = window as any;
      if (typeof w.cancelIdleCallback === "function") {
        try {
          w.cancelIdleCallback(id);
        } catch {
          /* noop */
        }
      } else {
        w.clearTimeout(id);
      }
    };
  }, [router, to, hidden]);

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

  const shouldRender =
    !hidden && !overlaySuppressed && !scrollHidden && !(hideWhenNoBottomNav && bottomNavHeight === 0);
  const expanded = compact ? false : extendable ? !scrolledPast : false;
  const baseBottom =
    bottomNavHeight && bottomNavHeight > 0
      ? `${bottomNavHeight}px + var(--fab-gap)`
      : "env(safe-area-inset-bottom) + var(--fab-gap)";
  // Lift above on-screen keyboard so FAB never overlaps focused inputs.
  const bottomOffset = `calc(${baseBottom} + var(--kb-inset, 0px))`;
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
        "pointer-events-none fixed inset-x-0 z-40 flex justify-end px-[var(--fab-edge-gutter)] transition-[bottom] duration-300 ease-[var(--ease-spring)]",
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
              collisionHidden ? { opacity: 0, y: 18, scale: 0.92 } : { opacity: 1, y: 0, scale: 1 }
            }
            exit={{ opacity: 0, y: 18, scale: 0.92, transition: { duration: 0.18 } }}
            className={cn("pointer-events-auto", collisionHidden && "pointer-events-none")}
          >
            <motion.div whileTap={premium ? undefined : tap} transition={transitions.spring}>
              <Link
                to={to}
                search={true}
                params={true}
                preload="intent"
                preloadDelay={0}
                onPointerDown={() => {
                  // Kick off the route preload the instant the finger lands so
                  // the chunk + loader are already running before the click.
                  router.preloadRoute({ to: to as any }).catch(() => {});
                }}
                onClick={(e: React.MouseEvent<HTMLAnchorElement>) => {
                  // Tap-lock against rapid double-tap navigation. The first
                  // click navigates normally; further clicks within 800ms are
                  // swallowed so the host flow can never be opened twice in a
                  // row and we never queue a duplicate navigation.
                  const w = window as any;
                  const last = w.__ilwirFabLastNav ?? 0;
                  const now = performance.now();
                  if (now - last < 800) {
                    e.preventDefault();
                    e.stopPropagation();
                    return;
                  }
                  w.__ilwirFabLastNav = now;
                }}
                aria-label={ariaLabel ?? label}
                title={ariaLabel ?? label}
                data-premium-fab={premium ? "true" : undefined}
                className={
                  premium
                    ? PREMIUM_FAB_LINK_CLASS
                    : "group relative inline-flex items-center overflow-hidden rounded-full bg-gradient-emerald font-display font-bold text-primary-foreground tracking-tight shadow-[0_18px_46px_-14px_color-mix(in_oklab,var(--emerald-core)_70%,transparent),0_0_0_1px_color-mix(in_oklab,var(--emerald-glow)_40%,transparent)] transition-[padding,box-shadow] duration-300 ease-[var(--ease-spring)] focus-visible:ring-2 focus-visible:ring-pearl focus-visible:outline-none"
                }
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
                {premium && <PremiumActionGlow />}
                {premium ? (
                  <PremiumActionSweep />
                ) : (
                  <span
                    aria-hidden
                    className="pointer-events-none absolute inset-0 -translate-x-full opacity-0 transition-all duration-700 group-hover:translate-x-full group-hover:opacity-100"
                    style={{
                      background:
                        "linear-gradient(110deg, transparent 30%, color-mix(in oklab, var(--gold) 55%, transparent) 50%, transparent 70%)",
                      filter: "blur(6px)",
                    }}
                  />
                )}
                <span className="relative z-10 grid h-14 w-14 shrink-0 place-items-center">
                  {premium ? (
                    <span className={PREMIUM_PLUS_CLASS}>{icon}</span>
                  ) : (
                    <motion.span
                      whileHover={reduce ? undefined : { rotate: 90 }}
                      transition={transitions.spring}
                    >
                      {icon}
                    </motion.span>
                  )}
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
