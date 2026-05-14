import { Link, useRouterState } from "@tanstack/react-router";
import { Home, Calendar, MessageCircle, Shield, BookOpen, ShoppingBag, User } from "lucide-react";
import { motion, LayoutGroup } from "framer-motion";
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
  const flags = useFeatureFlags();
  const visibleTabs = tabs.filter((t) => {
    const fk = FEATURE_FOR_TAB[t.accent];
    return !fk || flags[fk]?.enabled;
  });
  usePrefetchTabs(visibleTabs.map((t) => t.to).filter((p) => p !== path));

  return (
    <nav
      aria-label="Primary"
      data-bottom-nav
      className="fixed inset-x-0 bottom-0 z-50 border-t border-border/60 bg-background/85 backdrop-blur-2xl"
    >
      {/* Hairline accent that tints with the active tab */}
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
          {visibleTabs.map(({ to, label, icon: Icon, exact, accent }) => {
            const active = exact ? path === to : path === to || path.startsWith(`${to}/`);
            return (
              <li key={to} className="flex-1" data-tab-accent={accent}>
                <Link
                  to={to as "/"}
                  onClick={() => markTabSwitchStart(to)}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "group relative flex flex-col items-center gap-1 rounded-xl py-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] transition-colors",
                    active ? "text-pearl" : "text-mist hover:text-pearl",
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
