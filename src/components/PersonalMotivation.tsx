import { Link } from "@tanstack/react-router";
import { motion, useReducedMotion } from "framer-motion";
import { Sparkles, ArrowUpRight } from "lucide-react";
import { usePersonalMotivation, type MotivationSurface } from "@/hooks/use-personal-motivation";
import { cn } from "@/lib/utils";

/**
 * Premium pill that surfaces an AI-personalized motivational line tied to the
 * user's XP / tier / sport / unlocked rewards. Tap → /profile so every surface
 * (Store, Rewards, Sessions, Home…) routes the user back to their identity.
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
  const { data, isLoading, isFetching } = usePersonalMotivation(surface);
  const reduced = useReducedMotion();
  const message = data?.message;
  const tier = data?.tier ?? "Rookie";
  const level = data?.level ?? 1;
  const next = data?.next;
  const showSkeleton = isLoading || (!data && isFetching);

  return (
    <Link
      to="/profile"
      aria-label={message ? `${message}. Open your identity.` : "Open your identity"}
      aria-busy={showSkeleton || undefined}
      className={cn(
        "group relative block overflow-hidden rounded-2xl border border-border/70 bg-card/60 backdrop-blur-xl transition focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow/60",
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
      </div>
    </Link>
  );
}
