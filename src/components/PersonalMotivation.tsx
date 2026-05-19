import { useNavigate } from "@tanstack/react-router";
import { motion } from "framer-motion";
import { Sparkles, ArrowUpRight, RefreshCw } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/lib/auth";
import { usePersonalMotivation, type MotivationSurface } from "@/hooks/use-personal-motivation";
import { useMotionPreference } from "@/hooks/use-motion-preference";
import { cn } from "@/lib/utils";

/**
 * Premium pill that surfaces an AI-personalized motivational line tied to the
 * user's XP / tier / sport / unlocked rewards. Tap → /profile so every surface
 * (Store, Rewards, Sessions, Home…) routes the user back to their identity.
 *
 * A visible "Re-roll" control sits next to the line so the user can manually
 * regenerate the AI copy without having to discover an icon-only affordance.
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
  const { data, isLoading, isFetching, refetch } = usePersonalMotivation(surface);
  const { reduced } = useMotionPreference();
  const { user } = useAuth();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const message = data?.message;
  const tier = data?.tier ?? "Rookie";
  const level = data?.level ?? 1;
  const next = data?.next;
  const showSkeleton = isLoading || (!data && isFetching);

  const handleReroll = (e: React.MouseEvent) => {
    // Stop the surrounding anchor from also navigating to /rewards.
    e.preventDefault();
    e.stopPropagation();
    // Drop the cached value so the AI line is regenerated fresh.
    qc.removeQueries({ queryKey: ["personal-motivation", user?.id, surface] });
    refetch();
  };

  const handleOpen = (e: React.MouseEvent<HTMLAnchorElement>) => {
    // Let cmd/ctrl/middle-clicks open a new tab normally.
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1) return;
    e.preventDefault();
    const target = typeof document !== "undefined"
      ? document.getElementById("rewards-section")
      : null;
    if (target) {
      const prefersReduced = reduced;
      target.scrollIntoView({
        behavior: prefersReduced ? "auto" : "smooth",
        block: "start",
      });
      const delay = prefersReduced ? 0 : 600;
      window.setTimeout(() => navigate({ to: "/rewards" }), delay);
    } else {
      navigate({ to: "/rewards" });
    }
  };

  return (
    <div
      className={cn(
        "group relative overflow-hidden rounded-2xl border border-border/70 bg-card/60 backdrop-blur-xl transition focus-within:ring-2 focus-within:ring-emerald-glow/60",
        variant === "card" ? "p-3.5" : "px-3 py-2",
        className,
      )}
    >
      {/* ambient sweep */}
      {!reduced && (
        <motion.span
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-40"
          style={{
            background:
              "linear-gradient(110deg, transparent 30%, color-mix(in oklab, var(--emerald-glow) 22%, transparent) 50%, transparent 70%)",
          }}
          initial={{ x: "-120%" }}
          animate={{ x: "120%" }}
          transition={{ duration: 6, repeat: Infinity, ease: "linear" }}
        />
      )}
      <div className="relative flex items-center gap-3">
        <a
          href="/rewards"
          onClick={handleOpen}
          aria-label={message ? `${message}. Open rewards.` : "Open rewards"}
          aria-busy={showSkeleton || undefined}
          className="flex min-w-0 flex-1 items-center gap-3 focus:outline-none"
        >
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-gradient-emerald shadow-emerald-soft">
            <Sparkles className="h-3.5 w-3.5 text-onyx" />
          </span>
          <div className="min-w-0 flex-1">
            {showSkeleton ? (
              <>
                <span className="sr-only">Loading your personalized motivation</span>
                <div aria-hidden className="h-2 w-24 animate-pulse rounded-full bg-pearl/10" />
                <div aria-hidden className="mt-2 h-3 w-[88%] animate-pulse rounded-full bg-pearl/15" />
                <div aria-hidden className="mt-1.5 h-2 w-[55%] animate-pulse rounded-full bg-pearl/10" />
              </>
            ) : (
              <>
                <p className="flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-[0.28em] text-emerald-glow">
                  For you · {tier} · Lv {level}
                </p>
                <p className="mt-0.5 truncate text-[12.5px] leading-snug text-pearl">
                  {message ?? "Stay ready."}
                </p>
                {next && (
                  <p className="mt-0.5 truncate text-[10px] text-mist">
                    Next unlock · Lv {next.level} → {next.percent}% off {next.label}
                  </p>
                )}
              </>
            )}
          </div>
          <ArrowUpRight className="h-4 w-4 shrink-0 text-mist transition group-hover:text-pearl" />
        </Link>
        <button
          type="button"
          onClick={handleReroll}
          disabled={showSkeleton || isFetching}
          aria-label="Re-roll motivational line"
          title="Generate a new AI motivational line"
          className={cn(
            "ml-1 flex shrink-0 items-center gap-1 rounded-full border border-border/70 bg-onyx/40 px-2 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-mist transition",
            "hover:border-emerald-glow/60 hover:text-pearl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow/60",
            "disabled:cursor-not-allowed disabled:opacity-60",
          )}
        >
          <RefreshCw className={cn("h-3 w-3", isFetching && !reduced && "animate-spin")} />
          <span>Re-roll</span>
        </button>
      </div>
    </div>
  );
}
