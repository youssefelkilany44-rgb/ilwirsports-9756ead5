import * as React from "react";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";
import { MapPin, Clock, CalendarDays, ChevronDown, ChevronUp } from "lucide-react";
import type { DiscoverySession } from "@/lib/discovery";
import { PremiumSessionCard } from "@/components/cards/PremiumSessionCard";
import { factBadges, type SessionFacts } from "@/lib/recommendation-text";
import { useI18n } from "@/lib/i18n";

export type AiPick = { sessionId: string; reason: string; facts?: SessionFacts };

const INITIAL = 2;

/**
 * Stacked vertical version of AiRecommendedRail.
 * Same picks, same reasons, same fact badges — full-width cards with a
 * Show more / Show less collapse.
 */
export function StackedAiRecommendedRail({
  sessions,
  picks,
  source = "ai",
}: {
  sessions: DiscoverySession[];
  picks: AiPick[];
  /**
   * How this row was built. The eyebrow above the heading states that fact, so
   * it is only rendered when the AI actually produced the picks; when the local
   * ranker did, the heading "Recommended For You" speaks for itself.
   */
  source?: "ai" | "local";
}) {
  const { t } = useI18n();
  const byId = new Map(sessions.map((s) => [s.id, s]));
  const items = picks
    .map((p) => ({ session: byId.get(p.sessionId), reason: p.reason, facts: p.facts }))
    .filter(
      (x): x is { session: DiscoverySession; reason: string; facts: SessionFacts | undefined } =>
        Boolean(x.session),
    );

  const total = items.length;
  const [expanded, setExpanded] = React.useState(false);
  if (total === 0) return null;

  const visibleCount = expanded ? total : Math.min(INITIAL, total);
  const visible = items.slice(0, visibleCount);
  const remaining = total - visibleCount;

  return (
    <section className="mt-10">
      <header className="mx-5 mb-4 flex items-end justify-between gap-3">
        <div className="min-w-0">
          {source !== "local" && (
            <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-emerald-glow inline-flex items-center gap-1.5">
              <DiamondIcon className="h-3 w-3" /> {t("home.ai.picks")}
            </p>
          )}
          <h2 className="mt-0.5 font-display text-[20px] font-bold leading-tight text-pearl">
            {t("home.ai.recommended")}
          </h2>
          <span aria-hidden className="mt-1.5 block h-px w-10 rounded-full bg-gradient-emerald" />
        </div>
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-emerald-core/40 bg-emerald-core/15 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-emerald-glow">
          {t("home.ai.count", { count: total })}
        </span>
      </header>

      <div className="flex flex-col gap-4 px-5">
        {visible.map(({ session, reason, facts }) => {
          const badges = facts ? factBadges(facts) : null;
          return (
            <div
              key={`ai-${session.id}`}
              className="flex flex-col gap-2"
              data-testid="ai-pick-card"
              data-session-id={session.id}
            >
              <PremiumSessionCard s={session as any} variant="list" />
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
            </div>
          );
        })}
      </div>

      {total > INITIAL && (
        <div className="mx-5 mt-3 flex justify-center">
          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card/60 px-4 py-1.5 text-[10.5px] font-semibold uppercase tracking-[0.2em] text-pearl hover:bg-card"
            aria-expanded={expanded}
          >
            {expanded ? (
              <>
                {t("home.rail.showLess")} <ChevronUp className="h-3 w-3" />
              </>
            ) : (
              <>
                {t("home.rail.showMore", { count: remaining })} <ChevronDown className="h-3 w-3" />
              </>
            )}
          </button>
        </div>
      )}
    </section>
  );
}
