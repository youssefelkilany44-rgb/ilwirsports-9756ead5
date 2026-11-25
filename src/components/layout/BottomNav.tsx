import { useEffect, useRef, useState } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { motion, LayoutGroup, AnimatePresence } from "framer-motion";
import { MoreHorizontal, X as XIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { markTabSwitchStart } from "@/lib/perf";
import { transitions, tap } from "@/lib/motion";
import { useFeatureFlags, type FeatureKey } from "@/lib/feature-flags";
import { navLog } from "@/lib/nav-log";
import { useChatsUnreadTotal } from "@/hooks/use-chats-unread-total";
import { useCartCount } from "@/hooks/use-cart-count";
import { PRIMARY_NAV_ITEMS, MORE_NAV_ITEMS, type MainNavAccent } from "@/lib/main-nav";
import { useI18n } from "@/lib/i18n";
import { publishBottomNavHeight, releaseBottomNavHeight } from "@/lib/layout/bottom-nav-height";

function useHydrated(): boolean {
  const [h, setH] = useState(false);
  useEffect(() => setH(true), []);
  return h;
}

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
  const [isMoreOpen, setIsMoreOpen] = useState(false);
  const moreDialogRef = useRef<HTMLDivElement | null>(null);
  const moreTriggerRef = useRef<HTMLButtonElement | null>(null);
  const isPdp = path.startsWith("/product/");

  // Close more drawer on navigation
  useEffect(() => {
    setIsMoreOpen(false);
  }, [path]);

  // Escape closes the More dialog; focus moves in on open and returns to the
  // trigger on close.
  useEffect(() => {
    if (!isMoreOpen) return;
    const trigger = moreTriggerRef.current;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsMoreOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    moreDialogRef.current?.focus();
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      trigger?.focus();
    };
  }, [isMoreOpen]);

  /**
   * Publish this nav's REAL height as --bottom-nav-h.
   *
   * The stylesheet declares `calc(68px + env(safe-area-inset-bottom, 0px))`,
   * but the nav measures 75px at 375x812 with no inset. Every sticky offset in
   * the app is derived from that token, so the 7px error pushed every floating
   * bar on every route closer to the tabs than intended - measured on the live
   * PDP as a 12px gap where the design system asks for 18px.
   *
   * ResizeObserver rather than a one-shot read, because the height genuinely
   * moves: safe-area on rotation, OS font scale, a localized label wrapping.
   */
  const navRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const root = document.documentElement;
    // The nav is conditionally absent on PDP routes. Re-run the measurement
    // when that visibility changes so a cold PDP load or a return from PDP
    // cannot leave the shared token stale or missing.
    if (isPdp || typeof ResizeObserver === "undefined") {
      releaseBottomNavHeight(root);
      return;
    }
    const el = navRef.current;
    if (!el) {
      releaseBottomNavHeight(root);
      return;
    }
    publishBottomNavHeight(el, root);
    const ro = new ResizeObserver(() => publishBottomNavHeight(el, root));
    ro.observe(el);
    return () => {
      ro.disconnect();
      // Hand the token back, or a route without tabs keeps reserving their space.
      releaseBottomNavHeight(root);
    };
  }, [isPdp]);

  // DEF-06: suppress BottomNav on PDP where the sticky buy bar already exists,
  // avoiding the dual-bar 26%-viewport squeeze on mobile.
  // NOTE: this early return MUST stay after every hook above (useRouterState,
  // useFeatureFlags, useChatsUnreadTotal, useCartCount, useHydrated, useI18n,
  // useState, useEffect, useRef). Returning before them throws "Rendered fewer
  // hooks than expected" when navigating between /product/* and other routes.
  if (isPdp) return null;

  // Is any item inside "More" currently active?
  const isMoreActive = MORE_NAV_ITEMS.some((item) =>
    item.exact ? path === item.to : path === item.to || path.startsWith(`${item.to}/`),
  );

  return (
    <nav
      ref={navRef}
      aria-label={t("nav.primary")}
      data-bottom-nav
      className="fixed inset-x-0 bottom-0 z-[var(--z-nav,40)] border-t border-border/60 bg-background/95 backdrop-blur-md"
      style={{ contain: "layout paint style" }}
    >
      <LayoutGroup id="bottom-nav">
        <ul
          data-testid="bottom-nav-list"
          data-safe-area="env(safe-area-inset-bottom, 0px)"
          className="mx-auto flex max-w-screen-sm snap-x snap-proximity items-stretch justify-between gap-[3px] overflow-x-auto scroll-smooth px-1 py-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden pb-[calc(env(safe-area-inset-bottom,0px)+0.5rem)]"
          style={{ paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 0.5rem)" }}
        >
          {PRIMARY_NAV_ITEMS.map(({ to, label, icon: Icon, exact, accent }) => {
            const localizedLabel = accent === "arena" ? "Arena" : t(`nav.${accent}`);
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
            const accessibleStatus = disabled
              ? status === "maintenance"
                ? t("nav.statusMaintenance")
                : t("nav.statusComingSoon")
              : accent === "store" && cartCount > 0
                ? t("nav.cartItems", { count: cartCount })
                : accent === "chats" && chatsUnread > 0
                  ? t("nav.unreadMessages", { count: chatsUnread })
                  : null;

            return (
              <li
                key={to}
                className="flex flex-1 shrink-0 snap-start justify-center min-w-[44px]"
                data-tab-accent={accent}
              >
                <Link
                  to={to}
                  onClick={() => {
                    setIsMoreOpen(false);
                    navLog("tab", `click ${label}`, { to, from: path, disabled });
                    markTabSwitchStart(to);
                  }}
                  aria-current={active ? "page" : undefined}
                  aria-label={
                    accessibleStatus ? `${localizedLabel}, ${accessibleStatus}` : localizedLabel
                  }
                  className={cn(
                    "group relative flex w-full min-h-[44px] min-w-[44px] flex-col items-center justify-center gap-0.5 rounded-xl px-0 py-1 text-[10px] font-semibold uppercase tracking-normal transition-colors",
                    active ? "text-pearl" : "text-mist hover:text-pearl",
                    disabled && "opacity-70",
                  )}
                >
                  <motion.span
                    whileTap={tap}
                    transition={transitions.fast}
                    className={cn(
                      "relative grid h-9 w-9 place-items-center rounded-2xl transition-colors",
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
                    {accent === "store" && status === "live" && cartCount > 0 && (
                      <span
                        aria-label={t("nav.cartItems", { count: cartCount })}
                        className="absolute -right-1 -top-1 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-gradient-gold px-1 font-mono text-[10px] font-bold tabular-nums text-onyx ring-2 ring-background"
                      >
                        {cartCount > 99 ? "99+" : cartCount}
                      </span>
                    )}
                    {accent === "chats" && status === "live" && chatsUnread > 0 && (
                      <span
                        aria-label={t("nav.unreadMessages", { count: chatsUnread })}
                        className="absolute -right-1 -top-1 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white ring-2 ring-background"
                      >
                        {chatsUnread > 99 ? "99+" : chatsUnread}
                      </span>
                    )}
                  </motion.span>
                  <span className="relative truncate max-w-full text-center" dir="auto">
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

          {/* More affordance — renders ONLY when something is actually behind it.
              With all seven tabs primary, MORE_NAV_ITEMS is empty and this must not
              paint an eighth tab that opens an empty drawer. */}
          {MORE_NAV_ITEMS.length > 0 && (
            <li className="flex-1 flex justify-center min-w-0" data-tab-accent="more">
              <button
                type="button"
                ref={moreTriggerRef}
                onClick={() => setIsMoreOpen((prev) => !prev)}
                aria-expanded={isMoreOpen}
                aria-haspopup="dialog"
                aria-label={t("nav.more")}
                className={cn(
                  "group relative flex w-full min-h-[44px] min-w-[44px] flex-col items-center justify-center gap-0.5 rounded-xl px-0 py-1 text-[10px] font-semibold uppercase tracking-normal transition-colors",
                  isMoreActive ? "text-pearl" : "text-mist hover:text-pearl",
                )}
              >
                <motion.span
                  whileTap={tap}
                  transition={transitions.fast}
                  className={cn(
                    "relative grid h-9 w-9 place-items-center rounded-2xl transition-colors",
                    isMoreActive ? "text-onyx" : "text-mist group-hover:text-pearl",
                  )}
                >
                  {isMoreActive && (
                    <motion.span
                      layoutId="bottom-nav-active"
                      transition={transitions.fast}
                      className="absolute inset-0 rounded-2xl bg-gradient-to-br from-[var(--tab-accent)] to-[var(--tab-accent-glow)]"
                    />
                  )}
                  <MoreHorizontal
                    className="relative h-[18px] w-[18px]"
                    strokeWidth={isMoreActive ? 2.4 : 2}
                  />
                  {cartCount > 0 && (
                    <span
                      aria-label={t("nav.cartItems", { count: cartCount })}
                      className="absolute -right-1 -top-1 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-gradient-gold px-1 font-mono text-[10px] font-bold tabular-nums text-onyx ring-2 ring-background"
                    >
                      {cartCount > 99 ? "99+" : cartCount}
                    </span>
                  )}
                </motion.span>
                <span className="relative truncate max-w-full text-center" dir="auto">
                  {t("nav.more")}
                  {isMoreActive && (
                    <motion.span
                      layoutId="bottom-nav-underline"
                      transition={transitions.fast}
                      className="absolute -bottom-1 left-1/2 h-[2px] w-6 -translate-x-1/2 rounded-full"
                      style={{ background: "var(--tab-accent)" }}
                    />
                  )}
                </span>
              </button>
            </li>
          )}
        </ul>
      </LayoutGroup>

      {/* More Navigation Sheet */}
      <AnimatePresence>
        {isMoreOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsMoreOpen(false)}
              className="fixed inset-0 z-[var(--z-nav,40)] bg-black/60 backdrop-blur-sm"
              aria-hidden="true"
            />
            <motion.div
              ref={moreDialogRef}
              tabIndex={-1}
              role="dialog"
              aria-modal="true"
              aria-label={t("nav.moreOptions")}
              initial={{ opacity: 0, y: 30, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 30, scale: 0.98 }}
              transition={{ type: "spring", damping: 25, stiffness: 320 }}
              className="fixed inset-x-3 bottom-[calc(var(--bottom-nav-h,68px)+0.75rem)] z-[var(--z-nav,40)] mx-auto max-w-sm rounded-3xl border border-border/80 bg-background/95 p-4 shadow-2xl backdrop-blur-xl"
            >
              <div className="flex items-center justify-between border-b border-border/40 pb-3">
                <p className="text-xs font-bold uppercase tracking-[0.18em] text-mist">
                  {t("nav.more")}
                </p>
                <button
                  type="button"
                  onClick={() => setIsMoreOpen(false)}
                  aria-label={t("nav.closeMore")}
                  className="grid h-8 w-8 place-items-center rounded-full text-mist hover:bg-white/10 hover:text-pearl"
                >
                  <XIcon className="h-4 w-4" />
                </button>
              </div>
              <div className="mt-2 grid grid-cols-1 gap-1">
                {MORE_NAV_ITEMS.map((item) => {
                  const active = item.exact
                    ? path === item.to
                    : path === item.to || path.startsWith(`${item.to}/`);
                  const localizedLabel = t(`nav.${item.accent}`);
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.to}
                      to={item.to}
                      onClick={() => setIsMoreOpen(false)}
                      className={cn(
                        "flex items-center justify-between rounded-2xl px-4 py-3 text-sm font-semibold transition-colors min-h-[44px]",
                        active
                          ? "bg-pearl/10 text-pearl font-bold"
                          : "text-mist hover:bg-white/5 hover:text-pearl",
                      )}
                    >
                      <div className="flex items-center gap-3">
                        <div
                          className={cn(
                            "grid h-8 w-8 place-items-center rounded-xl",
                            active
                              ? "bg-gradient-to-br from-[var(--tab-accent)] to-[var(--tab-accent-glow)] text-onyx"
                              : "bg-white/5 text-mist",
                          )}
                        >
                          <Icon className="h-4 w-4" />
                        </div>
                        <span>{localizedLabel}</span>
                      </div>
                      {item.accent === "store" && cartCount > 0 && (
                        <span className="grid h-5 min-w-[20px] place-items-center rounded-full bg-gradient-gold px-1.5 font-mono text-xs font-bold text-onyx">
                          {cartCount}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </nav>
  );
}
