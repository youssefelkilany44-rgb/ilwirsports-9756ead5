import { Link, useNavigate } from "@tanstack/react-router";
import { ChevronRight, RefreshCw, Gift, Loader2, LogIn } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth";
import { usePersonalMotivation, type MotivationSurface } from "@/hooks/use-personal-motivation";
import { useMotionPreference } from "@/hooks/use-motion-preference";
import { cn } from "@/lib/utils";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";
import { useI18n } from "@/lib/i18n";

/**
 * Premium pill that surfaces an AI-personalized motivational line tied to the
 * user's XP / tier / sport / unlocked rewards. Tap anywhere on the card
 * → /rewards. A small overlaid "Re-roll" control regenerates the AI copy.
 */
export function PersonalMotivation({
  surface,
  className,
  variant = "card",
}: {
  surface: MotivationSurface;
  className?: string;
  variant?: "card" | "inline";
}) {
  const { t } = useI18n();
  const { data, isLoading, isFetching, refetch, motivationError } = usePersonalMotivation(surface);
  const { reduced } = useMotionPreference();
  const { user } = useAuth();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [routing, setRouting] = useState(false);
  // Avoid SSR/client hydration mismatches: until the component has mounted on
  // the client, render the same deterministic skeleton state the server emitted.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const message = data?.message;
  const rawTier = data?.tier ?? "Rookie";
  const tierKey = `tier.${rawTier}`;
  const localizedTier = t(tierKey);
  const tier = localizedTier === tierKey ? rawTier : localizedTier;
  const level = data?.level ?? 1;
  const next = data?.next;
  const isUnauthorized = motivationError?.kind === "unauthorized";
  const isDegraded = !!motivationError && !isUnauthorized;
  const showSkeleton = !mounted || isLoading || (!data && isFetching && !isUnauthorized);
  // Never leave the skeleton up forever: if the query stalls (hung server fn,
  // dropped connection), hide the card after 8s rather than spinning forever.
  const [stalled, setStalled] = useState(false);
  useEffect(() => {
    if (!showSkeleton) {
      setStalled(false);
      return;
    }
    const id = window.setTimeout(() => setStalled(true), 8000);
    return () => window.clearTimeout(id);
  }, [showSkeleton]);

  const handleReroll = (e: React.MouseEvent | React.KeyboardEvent) => {
    e.preventDefault();
    e.stopPropagation();
    qc.removeQueries({ queryKey: ["personal-motivation", user?.id, surface] });
    refetch();
  };

  const handleRerollKey = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    // Keep Enter/Space from bubbling to the underlying card anchor.
    if (e.key === "Enter" || e.key === " " || e.key === "Spacebar") {
      e.stopPropagation();
    }
  };

  const triggerHaptic = () => {
    // Subtle mobile-only tap feedback. Silently no-ops on unsupported devices.
    try {
      if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
        navigator.vibrate(10);
      }
    } catch {
      // ignore
    }
  };

  const handleOpen = (e: React.MouseEvent<HTMLAnchorElement>) => {
    // Let cmd/ctrl/middle-clicks open a new tab normally.
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1) return;
    e.preventDefault();
    if (routing) return;
    triggerHaptic();
    setRouting(true);
    // Preserve scroll position — no scrollIntoView, no layout-shifting changes.
    // TanStack Router restores scroll on back-navigation automatically.
    // Defer to next frame so the loading state paints before navigation kicks in.
    requestAnimationFrame(() => {
      Promise.resolve(navigate({ to: "/rewards" })).finally(() => {
        // Reset so the overlay disappears if the user navigates back to this view.
        setRouting(false);
      });
    });
  };

  // message strings already end with a period — strip it before appending
  // the action sentence or screen readers hear "Discount.. Open".
  const cleanMessage = message?.replace(/[.\s]+$/, "");
  const aria = cleanMessage
    ? next
      ? t("mot.openRewardsWithNext", { message: cleanMessage, level: next.level })
      : `${cleanMessage}. ${t("mot.openRewards")}.`
    : t("mot.openRewards");

  // 401 fallback: prompt the user to sign in instead of showing a blank card.
  if (stalled) return null;

  // Preserves the deep link so they bounce right back after auth.
  if (isUnauthorized && !data) {
    const redirect =
      typeof window !== "undefined" ? window.location.pathname + window.location.search : "/";
    return (
      <div
        role="status"
        aria-live="polite"
        className={cn(
          "relative overflow-hidden rounded-2xl border border-border/70 bg-card/60 px-3.5 py-3 backdrop-blur-xl",
          className,
        )}
      >
        <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 gap-y-2">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-gradient-emerald shadow-emerald-soft">
            <DiamondIcon className="h-3.5 w-3.5 text-onyx" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[9px] font-bold uppercase tracking-[0.28em] text-emerald-glow">
              {t("mot.forYou")}
            </p>
            <p className="mt-0.5 line-clamp-2 break-words text-[12.5px] leading-snug text-pearl">
              {t("mot.signInLine")}
            </p>
          </div>
          <Link
            to="/login"
            search={{ redirect }}
            className="col-start-2 inline-flex min-h-9 w-fit items-center gap-1 rounded-full border border-emerald-glow/40 bg-emerald-core/15 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-emerald-glow hover:text-pearl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow/60"
          >
            <LogIn className="h-3 w-3" />
            {t("mot.signIn")}
          </Link>
        </div>
      </div>
    );
  }

  const isCompactStore = surface === "store";

  return (
    <div
      style={isCompactStore ? undefined : { background: "var(--surface-card-emerald)" }}
      className={cn(
        "group relative overflow-hidden rounded-2xl border backdrop-blur-xl transition focus-within:ring-2 focus-within:ring-emerald-glow/60",
        isCompactStore
          ? "border-border bg-card text-foreground shadow-sm"
          : "border-border/80",
        isCompactStore || variant !== "card" ? "px-3 py-2" : "p-3.5",
        className,
      )}
    >
      {/* ambient sweep */}
      {mounted && !reduced && (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-40 motion-safe:animate-[motivation-sweep_6s_linear_infinite]"
          style={{
            background:
              "linear-gradient(110deg, transparent 30%, color-mix(in oklab, var(--emerald-glow) 22%, transparent) 50%, transparent 70%)",
            transform: "translateX(-120%)",
          }}
        />
      )}

      {/* Whole-card tap target — anchor covers the entire card via inset overlay. */}
      <a
        href="/rewards"
        onClick={handleOpen}
        aria-label={aria}
        aria-busy={showSkeleton || routing || undefined}
        className="absolute inset-0 z-10 rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow/70"
      >
        <span className="sr-only">{aria}</span>
      </a>

      <div className="relative grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-3 gap-y-2">
        <span className="row-span-2 grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-gradient-emerald shadow-emerald-soft">
          <DiamondIcon className="h-3.5 w-3.5 text-onyx" />
        </span>
        <div className="min-w-0 flex-1">
          {showSkeleton ? (
            <>
              <span className="sr-only">{t("mot.loading")}</span>
              <div aria-hidden className="h-2 w-24 animate-pulse rounded-full bg-pearl/10" />
              <div
                aria-hidden
                className="mt-2 h-3 w-[88%] animate-pulse rounded-full bg-pearl/15"
              />
              <div
                aria-hidden
                className="mt-1.5 h-2 w-[55%] animate-pulse rounded-full bg-pearl/10"
              />
            </>
          ) : isDegraded ? (
            <div role="alert" aria-live="polite" data-testid="personal-motivation-fallback">
              <p className="flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-[0.28em] text-emerald-glow">
                For you · recovery mode
              </p>
              <p className="mt-0.5 break-words text-[12.5px] leading-snug text-pearl">
                {message ?? "Your motivation line is reconnecting."}
              </p>
              <p className="mt-0.5 line-clamp-2 break-words text-[10px] leading-snug text-mist">
                {motivationError.message}
              </p>
            </div>
          ) : (
            <>
              <p className={cn(
                "flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[9px] font-bold uppercase tracking-[0.22em]",
                isCompactStore ? "text-emerald-700" : "text-emerald-glow",
              )}>
                {t("mot.header", { tier, level })}
              </p>
              <p className={cn(
                "mt-0.5 break-words text-[12.5px] font-medium leading-snug",
                isCompactStore ? "text-foreground" : "text-pearl",
              )}>
                {message ?? t("mot.fallbackLine")}
              </p>
              {next && (
                <p className={cn(
                  "mt-1 break-words text-[10px] leading-snug",
                  isCompactStore ? "text-foreground/70" : "text-mist",
                )}>
                  {t("mot.nextUnlock", { level: next.level, percent: next.percent, label: next.label })}
                </p>
              )}
            </>
          )}
        </div>

        {/* Affordance: "Rewards" badge + chevron makes destination unmistakable. */}
        <span
          aria-hidden
          className={cn(
            "col-start-2 row-start-2 flex min-h-8 w-fit items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.16em] shadow-sm",
            isCompactStore
              ? "border border-emerald-700 bg-emerald-700 text-white"
              : "border border-emerald-core bg-emerald-core text-primary-foreground",
          )}
        >
          <Gift className="h-3 w-3" />
          {t("mot.rewards")}
          <ChevronRight className="h-3 w-3" />
        </span>

        {/* Re-roll sits above the card-wide anchor (z-20) so taps stay isolated.
            Hidden on /store since storefront uses zero-LLM deterministic XP copy. */}
        {!isCompactStore && (
        <button
          type="button"
          onClick={handleReroll}
          onKeyDown={handleRerollKey}
          disabled={showSkeleton || isFetching || routing}
          aria-label={t("mot.rerollAria")}
          aria-busy={(mounted && isFetching) || undefined}
          title={t("mot.rerollTitle")}
          className={cn(
            "relative z-20 col-start-3 row-span-2 row-start-1 inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1 self-center rounded-full border border-border/70 bg-onyx/60 px-2.5 text-[10px] font-bold uppercase tracking-[0.18em] text-mist transition",
            "hover:border-emerald-glow/60 hover:text-pearl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow/60",
            "disabled:cursor-not-allowed disabled:opacity-60",
          )}
        >
          <RefreshCw
            aria-hidden
            className={cn("h-3 w-3", mounted && isFetching && !reduced && "animate-spin")}
          />
        </button>
        )}
      </div>

      {/* Routing overlay — non-layout-shifting, sits over content while we navigate. */}
      {routing && (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center rounded-2xl bg-onyx/55 backdrop-blur-[2px]"
        >
          <span className="inline-flex items-center gap-2 rounded-full border border-emerald-glow/40 bg-onyx/80 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.22em] text-emerald-glow">
            <Loader2 className={cn("h-3 w-3", mounted && "animate-spin")} />
            Opening rewards…
          </span>
        </div>
      )}
    </div>
  );
}
