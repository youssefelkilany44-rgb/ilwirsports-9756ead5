import { MapPin, Clock, CalendarDays } from "lucide-react";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";
import { motion } from "framer-motion";
import type { DiscoverySession } from "@/lib/discovery";
import { PremiumSessionCard } from "@/components/cards/PremiumSessionCard";
import { factBadges, type SessionFacts } from "@/lib/recommendation-text";
import { ScrollableRail } from "@/components/home/ScrollableRail";
import { useMotionPreference } from "@/hooks/use-motion-preference";
import { useI18n } from "@/lib/i18n";

export type AiPick = { sessionId: string; reason: string; facts?: SessionFacts };

export function AiRecommendedRail({
  sessions,
  picks,
}: {
  sessions: DiscoverySession[];
  picks: AiPick[];
}) {
  const { reduced } = useMotionPreference();
  const { t } = useI18n();
  const byId = new Map(sessions.map((s) => [s.id, s]));
  const items = picks
    .map((p) => ({ session: byId.get(p.sessionId), reason: p.reason, facts: p.facts }))
    .filter(
      (x): x is { session: DiscoverySession; reason: string; facts: SessionFacts | undefined } =>
        Boolean(x.session),
    );

  if (items.length === 0) return null;

  return (
    <section className="mt-8">
      <header className="mx-5 mb-3 flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-emerald-glow inline-flex items-center gap-1.5">
            <DiamondIcon className="h-3 w-3" /> {t("home.ai.picks")}
          </p>
          <h2 className="mt-0.5 font-display text-[20px] font-bold leading-tight text-pearl">
            {t("home.ai.recommended")}
          </h2>
          <span aria-hidden className="mt-1.5 block h-px w-10 rounded-full bg-gradient-emerald" />
        </div>
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-emerald-core/40 bg-emerald-core/15 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-emerald-glow">
          {t("home.ai.count", { count: items.length })}
        </span>
      </header>

      <ScrollableRail
        ariaLabel={t("home.ai.aria")}
        storageKey="scrollable-rail-ai-recommended"
        className="flex snap-x snap-mandatory touch-pan-x items-stretch gap-3 overflow-x-auto overflow-y-hidden overscroll-x-contain scroll-smooth px-5 pb-3 [-webkit-overflow-scrolling:touch] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {items.map(({ session, reason, facts }) => {
          const badges = facts ? factBadges(facts) : null;
          return (
            <motion.div
              key={`ai-${session.id}`}
              whileTap={reduced ? undefined : { scale: 0.985 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              className="flex w-[260px] shrink-0 flex-col gap-2 snap-start rounded-[var(--radius-card)]"
              style={{
                boxShadow:
                  "0 10px 32px -18px oklch(0.45 0.16 160 / 0.55), inset 0 1px 0 0 oklch(1 0 0 / 0.04)",
              }}
              data-testid="ai-pick-card"
              data-session-id={session.id}
            >
              <PremiumSessionCard s={session as any} variant="carousel" />
              {badges && (
                <div
                  className="flex flex-wrap gap-1.5"
                  data-testid="ai-pick-badges"
                  data-day={badges.day}
                  data-time-band={badges.timeBand}
                  data-distance={badges.distance ?? ""}
                >
                  <span className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-2 py-0.5 text-[10px] font-semibold text-pearl">
                    <CalendarDays className="h-3 w-3" /> {badges.day}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-2 py-0.5 text-[10px] font-semibold text-pearl">
                    <Clock className="h-3 w-3" /> {badges.timeBand}
                  </span>
                  {badges.distance && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-2 py-0.5 text-[10px] font-semibold text-pearl">
                      <MapPin className="h-3 w-3" /> {badges.distance}
                    </span>
                  )}
                </div>
              )}
              <p
                className="rounded-2xl border border-emerald-core/30 bg-emerald-core/10 px-3 py-2 text-[11px] leading-snug text-emerald-glow"
                data-testid="ai-pick-reason"
              >
                <DiamondIcon className="mr-1 inline h-3 w-3" />
                {reason}
              </p>
            </motion.div>
          );
        })}
      </ScrollableRail>
    </section>
  );
}
