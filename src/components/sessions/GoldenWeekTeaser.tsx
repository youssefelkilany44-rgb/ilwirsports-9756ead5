import * as React from "react";
import { Crown, ArrowRight } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { useMotionPreference } from "@/hooks/use-motion-preference";
import { cn } from "@/lib/utils";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";
import { useI18n } from "@/lib/i18n";

/**
 * Golden Week teaser — surfaces the *real* golden sessions from the
 * current sessions list. No fake data, no fake scarcity. If none are
 * live, we render a premium empty state that stays honest ("none live
 * this week — check back after the next weekly pick").
 *
 * The teaser reads from whatever session array the caller already has
 * (nearby feed, my sessions, etc.) — no extra network call, no new
 * schema, no picker override.
 */
export function GoldenWeekTeaser({
  sessions,
  className,
}: {
  sessions: Array<any> | null | undefined;
  className?: string;
}) {
  const { reduced } = useMotionPreference();
  const { t } = useI18n();
  // Hydration guard (#418): `useMotionPreference` reads the OS reduced-motion
  // media query (and the persisted motion mode), which is unknown during SSR
  // and only resolves on the client. Rendering the shimmer span conditionally
  // on `reduced` therefore produced different server/client markup. Render the
  // SSR-stable placeholder (no shimmer) first, then reveal it after mount —
  // the hydrated visual result is unchanged.
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => setMounted(true), []);
  const golden = React.useMemo(
    () => (sessions ?? []).filter((s) => s && s.is_golden === true).slice(0, 6),
    [sessions],
  );

  return (
    <section aria-labelledby="golden-week-title" className={cn("px-4 pt-3 sm:px-5", className)}>
      <div
        className="relative overflow-hidden rounded-3xl border border-gold/40 p-4"
        style={{
          background:
            "linear-gradient(135deg, oklch(0.16 0.02 260) 0%, oklch(0.20 0.04 250) 55%, oklch(0.22 0.06 90 / 0.45) 100%)",
        }}
      >
        {mounted && !reduced && (
          <span
            aria-hidden
            className="pointer-events-none absolute inset-y-0 -left-1/3 w-1/2"
            style={{
              background:
                "linear-gradient(100deg, transparent 0%, color-mix(in oklab, var(--gold) 35%, transparent) 50%, transparent 100%)",
              animation: "ilwir-shimmer-sweep 2.2s ease-out 1 forwards",
            }}
          />
        )}

        <header className="relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
          <div className="flex min-w-0 items-center gap-2">
            <span
              className="grid h-8 w-8 shrink-0 place-items-center rounded-2xl border border-gold/50 bg-gold/10 text-gold"
              aria-hidden
            >
              <Crown className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <h2
                id="golden-week-title"
                className="truncate font-display text-[13px] font-bold uppercase tracking-[0.22em] text-gold"
              >
                {t("sessions.golden.title")}
              </h2>
              <p className="mt-0.5 truncate text-[12px] font-medium text-pearl/90">
                {t("sessions.golden.subtitle")}
              </p>
            </div>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-gold/40 bg-gold/10 px-2 py-[2px] text-[9px] font-bold uppercase tracking-[0.2em] text-gold-soft">
            <DiamondIcon className="h-2.5 w-2.5" aria-hidden />
            {golden.length > 0
              ? t("sessions.golden.liveCount", { count: golden.length })
              : t("sessions.golden.noneLive")}
          </span>
        </header>

        {golden.length === 0 ? (
          <p className="relative mt-3 text-[12px] leading-snug text-pearl/85">
            {t("sessions.golden.empty")}
          </p>
        ) : (
          <ul className="relative mt-3 flex snap-x snap-mandatory gap-2 overflow-x-auto pb-1 -mx-1 px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {golden.map((s) => (
              <li key={s.id} className="snap-start shrink-0">
                <Link
                  to="/sessions/$sessionId"
                  params={{ sessionId: String(s.id) }}
                  className="flex min-w-[180px] max-w-[220px] flex-col gap-1 rounded-2xl border border-gold/40 bg-card/70 px-3 py-2 text-left transition hover:border-gold/70 hover:bg-card"
                >
                  <span className="flex items-center gap-1 text-[9.5px] font-bold uppercase tracking-[0.2em] text-gold">
                    <DiamondIcon className="h-2.5 w-2.5" aria-hidden />
                    {t("sessions.golden.badge")}
                  </span>
                  <span className="line-clamp-2 text-[12.5px] font-semibold leading-snug text-pearl">
                    {s.title || s.sport_name || t("sessions.golden.fallbackSession")}
                  </span>
                  <span className="mt-0.5 inline-flex items-center gap-1 text-[12px] font-medium text-pearl/90">
                    {t("sessions.golden.open")} <ArrowRight className="h-3 w-3" aria-hidden />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
