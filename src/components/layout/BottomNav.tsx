import { Link, useRouterState } from "@tanstack/react-router";
import { Home, Calendar, Shield, BookOpen, ShoppingBag, User } from "lucide-react";
import { cn } from "@/lib/utils";
import { usePrefetchTabs } from "@/lib/prefetch";
import { markTabSwitchStart } from "@/lib/perf";

type Tab = { to: string; label: string; icon: typeof Home; exact?: boolean };
const tabs: Tab[] = [
  { to: "/", label: "Home", icon: Home, exact: true },
  { to: "/sessions", label: "Sessions", icon: Calendar },
  { to: "/clubs", label: "Clubs", icon: Shield },
  { to: "/deen", label: "Deen", icon: BookOpen },
  { to: "/store", label: "Store", icon: ShoppingBag },
  { to: "/profile", label: "Profile", icon: User },
];

const TAB_PATHS = tabs.map((t) => t.to);

export function BottomNav() {
  const path = useRouterState({ select: (s) => s.location.pathname });
  // Background-prefetch sibling tab routes (chunk + loader) when the browser
  // is idle so cross-tab navigation feels instant.
  usePrefetchTabs(TAB_PATHS.filter((p) => p !== path));

  return (
    <nav className="fixed inset-x-0 bottom-0 z-50 border-t border-border/60 bg-background/85 backdrop-blur-xl">
      <ul className="mx-auto flex max-w-screen-sm items-stretch justify-between px-2 py-2 pb-[calc(env(safe-area-inset-bottom)+0.5rem)]">
        {tabs.map(({ to, label, icon: Icon, exact }) => {
          const active = exact ? path === to : path === to || path.startsWith(`${to}/`);
          return (
            <li key={to} className="flex-1">
              <Link
                to={to as "/"}
                onClick={() => markTabSwitchStart(to)}
                className={cn(
                  "group relative flex flex-col items-center gap-1 rounded-xl py-1.5 text-[10px] font-medium uppercase tracking-[0.14em] transition",
                  active ? "text-pearl" : "text-mist hover:text-pearl"
                )}
              >
                <span
                  className={cn(
                    "grid h-9 w-9 place-items-center rounded-xl transition",
                    active
                      ? "bg-gradient-emerald text-primary-foreground shadow-emerald-soft"
                      : "bg-transparent"
                  )}
                >
                  <Icon className="h-[18px] w-[18px]" />
                </span>
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
