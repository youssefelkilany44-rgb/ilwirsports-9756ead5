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
        className="relative isolate overflow-hidden rounded-3xl border border-gold/55 p-4"
        style={{
          background:
            "radial-gradient(ellipse at 86% 5%, rgba(255,209,106,.21), transparent 45%), linear-gradient(119deg, #101419 0%, #102329 43%, #2f2718 75%, #17130e 100%)",
          boxShadow:
            "inset 0 1px 0 rgba(255,237,186,.35), inset 0 -2px 0 rgba(113,79,17,.3), 0 14px 32px rgba(0,0,0,.24)",
        }}
      >
        <span aria-hidden className="pointer-events-none absolute inset-x-5 top-0 h-px bg-gradient-to-r from-transparent via-amber-100/75 to-transparent" />
        <span aria-hidden className="pointer-events-none absolute -right-12 -top-20 h-48 w-48 rounded-full bg-amber-200/5 blur-3xl" />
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
              className="grid h-9 w-9 shrink-0 place-items-center rounded-2xl border border-amber-200/55 bg-gradient-to-br from-amber-100/30 via-gold/20 to-amber-950/40 text-amber-100 shadow-[inset_0_1px_0_rgba(255,242,205,.4),0_3px_12px_rgba(193,140,41,.17)]"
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
                  className="flex min-w-[180px] max-w-[220px] flex-col gap-1 rounded-2xl border border-gold/55 bg-gradient-to-br from-amber-200/15 via-card/80 to-card/85 px-3 py-2 text-left shadow-[inset_0_1px_0_rgba(255,236,175,.16)] transition-colors hover:border-gold/85 hover:bg-card focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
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
