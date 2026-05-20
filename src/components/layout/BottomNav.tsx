import { Link, useRouter, useRouterState } from "@tanstack/react-router";
import { Home, Calendar, MessageCircle, Shield, BookOpen, ShoppingBag, User } from "lucide-react";
import { motion, LayoutGroup } from "framer-motion";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { usePrefetchTabs } from "@/lib/prefetch";
import { markTabSwitchStart } from "@/lib/perf";
import { transitions, tapStrong } from "@/lib/motion";
import { useFeatureFlags, type FeatureKey } from "@/lib/feature-flags";

type Tab = {
  to: string;
  label: string;
  icon: typeof Home;
  exact?: boolean;
  accent: "home" | "sessions" | "chats" | "clubs" | "deen" | "store" | "profile";
};

const tabs: Tab[] = [
  { to: "/", label: "Home", icon: Home, exact: true, accent: "home" },
  { to: "/sessions", label: "Sessions", icon: Calendar, accent: "sessions" },
  { to: "/chats", label: "Chats", icon: MessageCircle, accent: "chats" },
  { to: "/clubs", label: "Clubs", icon: Shield, accent: "clubs" },
  { to: "/deen", label: "Deen", icon: BookOpen, accent: "deen" },
  { to: "/store", label: "Store", icon: ShoppingBag, accent: "store" },
  { to: "/profile", label: "Profile", icon: User, accent: "profile" },
];

const TAB_PATHS = tabs.map((t) => t.to);

const FEATURE_FOR_TAB: Partial<Record<Tab["accent"], FeatureKey>> = {
  home: "home",
  sessions: "sessions",
  chats: "chats",
  clubs: "clubs",
  store: "store",
};

export function BottomNav() {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const router = useRouter();
  const flags = useFeatureFlags();
  // Optimistic "pending" tab: set the instant the user taps a tab so the
  // active pill / underline / color move to the destination tab *before*
  // the router has resolved the new route. Cleared once the real path
  // matches (or after a 600ms safety timeout if navigation aborts).
  const [pendingTo, setPendingTo] = useState<string | null>(null);
  useEffect(() => {
    if (pendingTo == null) return;
    if (path === pendingTo || path.startsWith(`${pendingTo}/`)) {
      setPendingTo(null);
      return;
    }
    const t = window.setTimeout(() => setPendingTo(null), 600);
    return () => window.clearTimeout(t);
  }, [path, pendingTo]);

  usePrefetchTabs(
    tabs
      .filter((t) => {
        const fk = FEATURE_FOR_TAB[t.accent];
        return (!fk || flags[fk]?.enabled) && t.to !== path;
      })
      .map((t) => t.to),
  );

  return (
    <nav
      aria-label="Primary"
      data-bottom-nav
      className="fixed inset-x-0 bottom-0 z-50 border-t border-border/60 bg-background/95 backdrop-blur-md transform-gpu"
      style={{ willChange: "transform", contain: "layout paint style" }}
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 -top-px h-px"
        style={{
          background:
            "linear-gradient(90deg, transparent, color-mix(in oklab, var(--tab-accent) 70%, transparent), transparent)",
        }}
      />
      <LayoutGroup id="bottom-nav">
        <ul className="mx-auto flex max-w-screen-sm items-stretch justify-between px-2 py-2 pb-[calc(env(safe-area-inset-bottom)+0.5rem)]">
          {tabs.map(({ to, label, icon: Icon, exact, accent }) => {
            const realActive = exact ? path === to : path === to || path.startsWith(`${to}/`);
            // Optimistic active: if the user just tapped a tab, treat it as
            // active immediately. Any other tab's active state is suppressed
            // until the navigation resolves so only one tab ever appears lit.
            const active = pendingTo
              ? pendingTo === to
              : realActive;
            const fk = FEATURE_FOR_TAB[accent];
            const flag = fk ? flags[fk] : null;
            const disabled = !!flag && !flag.enabled;
            const status: "live" | "coming_soon" | "maintenance" = !flag || flag.enabled
              ? "live"
              : flag.status === "maintenance"
                ? "maintenance"
                : "coming_soon";

            return (
              <li key={to} className="flex-1" data-tab-accent={accent}>
                <Link
                  to={to as "/"}
                  preload="intent"
                  preloadDelay={0}
                  onPointerDown={() => {
                    // Kick the route preload off as soon as the finger lands —
                    // navigation feels instant instead of waiting for click.
                    router.preloadRoute({ to: to as any }).catch(() => {});
                    // Optimistically mark this tab as active so the pill
                    // moves on touch-down, before the route resolves.
                    if (!disabled && to !== path) setPendingTo(to);
                  }}
                  onClick={() => markTabSwitchStart(to)}
                  aria-current={active ? "page" : undefined}
                  aria-label={
                    disabled
                      ? `${label} — ${status === "maintenance" ? "under maintenance" : "coming soon"}`
                      : label
                  }
                  className={cn(
                    "group relative flex flex-col items-center gap-1 rounded-xl py-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] transition-colors",
                    active ? "text-pearl" : "text-mist hover:text-pearl",
                    disabled && "opacity-70",
                  )}
                >
                  <motion.span
                    whileTap={tapStrong}
                    transition={transitions.spring}
                    className={cn(
                      "relative grid h-10 w-10 place-items-center rounded-2xl transition-colors",
                      active ? "text-onyx" : "text-mist group-hover:text-pearl",
                    )}
                  >
                    {active && (
                      <motion.span
                        layoutId="bottom-nav-active"
                        transition={transitions.springSoft}
                        className="absolute inset-0 rounded-2xl bg-gradient-to-br from-[var(--tab-accent)] to-[var(--tab-accent-glow)] glow-emerald-sm"
                      />
                    )}
                    <Icon className="relative h-[18px] w-[18px]" strokeWidth={active ? 2.4 : 2} />
                    {status !== "live" && (
                      <span
                        aria-hidden
                        title={status === "maintenance" ? "Under maintenance" : "Coming soon"}
                        className={cn(
                          "absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-background",
                          status === "maintenance" ? "bg-amber-400" : "bg-rose-400",
                        )}
                      />
                    )}
                  </motion.span>
                  <span className="relative">
                    {label}
                    {active && (
                      <motion.span
                        layoutId="bottom-nav-underline"
                        transition={transitions.springSoft}
                        className="absolute -bottom-1 left-1/2 h-[2px] w-6 -translate-x-1/2 rounded-full"
                        style={{ background: "var(--tab-accent)" }}
                      />
                    )}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </LayoutGroup>
    </nav>
  );
}
