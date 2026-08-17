import { useEffect, useState } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { motion, LayoutGroup } from "framer-motion";
import { cn } from "@/lib/utils";
import { markTabSwitchStart } from "@/lib/perf";
import { transitions, tap } from "@/lib/motion";
import { useFeatureFlags, type FeatureKey } from "@/lib/feature-flags";
import { navLog } from "@/lib/nav-log";
import { useChatsUnreadTotal } from "@/hooks/use-chats-unread-total";
import { useCartCount } from "@/hooks/use-cart-count";
import { MAIN_NAV_ITEMS, type MainNavAccent, type MainNavItem } from "@/lib/main-nav";
import { useI18n } from "@/lib/i18n";

function useHydrated(): boolean {
  const [h, setH] = useState(false);
  useEffect(() => setH(true), []);
  return h;
}

const tabs: readonly MainNavItem[] = MAIN_NAV_ITEMS;

const FEATURE_FOR_TAB: Partial<Record<MainNavAccent, FeatureKey>> = {
  home: "home",
  sessions: "sessions",
  chats: "chats",
  clubs: "clubs",
  store: "store",
};

export function BottomNav() {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const flags = useFeatureFlags();
  const chatsUnreadRaw = useChatsUnreadTotal();
  const cartCountRaw = useCartCount();
  const hydrated = useHydrated();
  const chatsUnread = hydrated ? chatsUnreadRaw : 0;
  const cartCount = hydrated ? cartCountRaw : 0;
  const { t } = useI18n();

  return (
    <nav
      aria-label="Primary"
      dir="ltr"
      data-bottom-nav
      className="fixed inset-x-0 bottom-0 z-50 border-t border-border/60 bg-background/95 backdrop-blur-md transform-gpu"
      style={{ contain: "layout paint style" }}
    >
      <LayoutGroup id="bottom-nav">
        <ul className="mx-auto flex max-w-screen-sm md:max-w-2xl lg:max-w-4xl xl:max-w-5xl items-stretch justify-between px-2 py-2 pb-[calc(env(safe-area-inset-bottom)+0.5rem)]">
          {tabs.map(({ to, label, icon: Icon, exact, accent, ariaLabel }) => {
            const localizedLabel = t(`nav.${accent}`);
            const active = exact ? path === to : path === to || path.startsWith(`${to}/`);
            const fk = FEATURE_FOR_TAB[accent];
            const flag = hydrated && fk ? flags[fk] : null;
            const disabled = !!flag && !flag.enabled;
            const status: "live" | "coming_soon" | "maintenance" =
              !flag || flag.enabled
                ? "live"
                : flag.status === "maintenance"
                  ? "maintenance"
                  : "coming_soon";

            return (
              <li key={to} className="flex-1" data-tab-accent={accent}>
                <Link
                  to={to}
                  preload={false}
                  onClick={() => {
                    navLog("tab", `click ${label}`, { to, from: path, disabled });
                    markTabSwitchStart(to);
                  }}
                  aria-current={active ? "page" : undefined}
                  aria-label={
                    disabled
                      ? `${label} — ${status === "maintenance" ? "under maintenance" : "coming soon"}`
                      : (ariaLabel ?? label)
                  }
                  className={cn(
                    "group relative flex flex-col items-center gap-1 rounded-xl py-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] transition-colors",
                    active ? "text-pearl" : "text-mist hover:text-pearl",
                    disabled && "opacity-70",
                  )}
                >
                  <motion.span
                    whileTap={tap}
                    transition={transitions.fast}
                    className={cn(
                      "relative grid h-10 w-10 place-items-center rounded-2xl transition-colors",
                      active ? "text-onyx" : "text-mist group-hover:text-pearl",
                    )}
                  >
                    {active && (
                      <motion.span
                        layoutId="bottom-nav-active"
                        transition={transitions.fast}
                        className="absolute inset-0 rounded-2xl bg-gradient-to-br from-[var(--tab-accent)] to-[var(--tab-accent-glow)]"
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
                    {accent === "chats" && status === "live" && chatsUnread > 0 && (
                      <span
                        aria-label={`${chatsUnread} unread messages`}
                        className="absolute -right-1 -top-1 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white ring-2 ring-background"
                      >
                        {chatsUnread > 99 ? "99+" : chatsUnread}
                      </span>
                    )}
                    {accent === "store" && status === "live" && cartCount > 0 && (
                      <span
                        aria-label={t("store.cartCount", { count: cartCount })}
                        className="absolute -right-1 -top-1 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-gradient-gold px-1 font-mono text-[10px] font-bold tabular-nums text-onyx ring-2 ring-background"
                      >
                        {cartCount > 99 ? "99+" : cartCount}
                      </span>
                    )}
                  </motion.span>
                  <span className="relative" dir="auto">
                    {localizedLabel}
                    {active && (
                      <motion.span
                        layoutId="bottom-nav-underline"
                        transition={transitions.fast}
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
