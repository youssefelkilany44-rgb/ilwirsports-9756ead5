import * as React from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import type { Rail, RailTone } from "@/lib/discovery";
import { SmartSessionCard } from "@/components/home/SmartSessionCard";
import { useI18n } from "@/lib/i18n";

const TONE: Record<
  RailTone,
  { eyebrow: string; chip: string; bar: string; initial: number; collapsed?: boolean }
> = {
  urgent: {
    eyebrow: "text-rose-300",
    chip: "bg-rose-500/15 text-rose-200 border-rose-400/30",
    bar: "bg-gradient-to-r from-rose-400 via-amber-300 to-rose-400",
    initial: 3,
  },
  live: {
    eyebrow: "text-emerald-glow",
    chip: "bg-emerald-core/15 text-emerald-glow border-emerald-core/40",
    bar: "bg-gradient-emerald",
    initial: 3,
  },
  warm: {
    eyebrow: "text-gold",
    chip: "bg-gold/15 text-gold border-gold/40",
    bar: "bg-gradient-gold",
    initial: 2,
  },
  calm: {
    eyebrow: "text-mist",
    chip: "bg-card text-pearl border-border",
    bar: "bg-border",
    initial: 0,
    collapsed: true,
  },
};

/**
 * Stacked vertical version of DiscoveryRail.
 * Same logic, same SmartSessionCard, same realtime — but cards are stacked
 * full-width with a Show more / Show less collapse, instead of a horizontal
 * side-scroll. Improves scanability on mobile.
 */
export function StackedDiscoveryRail({
  rail,
  friendsPerSession = {},
  joinedCounts = {},
}: {
  rail: Rail;
  friendsPerSession?: Record<string, { name: string; avatar?: string | null }[]>;
  joinedCounts?: Record<string, number>;
}) {
  const tone = TONE[rail.tone];
  const { t } = useI18n();
  const total = rail.sessions.length;
  const [expanded, setExpanded] = React.useState(!tone.collapsed);
  const title =
    rail.id === "starting_soon"
      ? t("home.discovery.startingSoon.title")
      : rail.id === "last_spots"
        ? t("home.discovery.lastSpots.title")
        : rail.id === "friends_playing"
          ? t("home.discovery.friendsPlaying.title")
          : rail.id === "fajr_club"
            ? t("home.discovery.fajrClub.title")
            : rail.id === "barakah"
              ? t("home.discovery.barakah.title")
              : rail.id === "almost_full"
                ? t("home.discovery.almostFull.title")
                : rail.id === "tonight"
                  ? t("home.discovery.tonight.title")
                  : rail.id === "nearby_5"
                    ? t("home.discovery.nearby5.title")
                    : rail.id === "nearby_10"
                      ? t("home.discovery.nearby10.title")
                      : rail.id === "your_sport"
                        ? t("home.discovery.yourSports.title")
                        : rail.id === "trending"
                          ? t("home.discovery.trending.title")
                          : rail.id === "after_work"
                            ? t("home.discovery.afterWork.title")
                            : rail.id === "beginner"
                              ? t("home.discovery.beginner.title")
                              : rail.id === "competitive"
                                ? t("home.discovery.competitive.title")
                                : rail.id === "weekend"
                                  ? t("home.discovery.weekend.title")
                                  : rail.id === "this_week"
                                    ? t("home.discovery.thisWeek.title")
                                    : rail.id === "popular_area"
                                      ? t("home.discovery.popularArea.title", {
                                          area: rail.title.replace(/^Popular around /, ""),
                                        })
                                      : rail.title;
  const subtitle =
    rail.id === "starting_soon"
      ? t("home.discovery.startingSoon.subtitle")
      : rail.id === "last_spots"
        ? t("home.discovery.lastSpots.subtitle")
        : rail.id === "friends_playing"
          ? t("home.discovery.friendsPlaying.subtitle")
          : rail.id === "fajr_club"
            ? t("home.discovery.fajrClub.subtitle")
            : rail.id === "barakah"
              ? t("home.discovery.barakah.subtitle")
              : rail.id === "almost_full"
                ? t("home.discovery.almostFull.subtitle")
                : rail.id === "tonight"
                  ? rail.subtitle?.startsWith("Around ")
                    ? t("home.discovery.tonight.around", { area: rail.subtitle.slice(7) })
                    : t("home.discovery.tonight.subtitle")
                  : rail.id === "nearby_5" || rail.id === "nearby_10"
                    ? t("home.discovery.nearby.subtitle", { count: total })
                    : rail.id === "your_sport"
                      ? t("home.discovery.yourSports.subtitle")
                      : rail.id === "trending"
                        ? t("home.discovery.trending.subtitle")
                        : rail.id === "after_work"
                          ? t("home.discovery.afterWork.subtitle")
                          : rail.id === "beginner"
                            ? t("home.discovery.beginner.subtitle")
                            : rail.id === "competitive"
                              ? t("home.discovery.competitive.subtitle")
                              : rail.subtitle ?? t("home.discovery.forYou");

  const visibleCount = expanded ? total : Math.min(tone.initial, total);
  const visible = rail.sessions.slice(0, visibleCount);
  const remaining = total - visibleCount;

  return (
    <section className="mt-10">
      <header className="mx-5 mb-4 flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className={`text-[10px] font-semibold uppercase tracking-[0.3em] ${tone.eyebrow}`}>
            {subtitle}
          </p>
          <h2 className="mt-0.5 font-display text-[20px] font-bold leading-tight text-pearl">
            {title}
          </h2>
          <span aria-hidden className={`mt-1.5 block h-px w-10 rounded-full ${tone.bar}`} />
        </div>
        <span
          className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] ${tone.chip}`}
        >
          {rail.tone === "urgent" && (
            <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-rose-300" />
          )}
          {total}
        </span>
      </header>

      {visible.length > 0 && (
        <div className="flex flex-col gap-4 px-5">
          {visible.map((s) => (
            <SmartSessionCard
              key={`${rail.id}-${s.id}`}
              session={s}
              friends={friendsPerSession[s.id] ?? []}
              initialJoined={joinedCounts[s.id]}
              variant="list"
            />
          ))}
        </div>
      )}

      {total > tone.initial && (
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
