import * as React from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import type { Rail, RailTone } from "@/lib/discovery";
import { SmartSessionCard } from "@/components/home/SmartSessionCard";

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
  const total = rail.sessions.length;
  const [expanded, setExpanded] = React.useState(!tone.collapsed);

  const visibleCount = expanded ? total : Math.min(tone.initial, total);
  const visible = rail.sessions.slice(0, visibleCount);
  const remaining = total - visibleCount;

  return (
    <section className="mt-10">
      <header className="mx-5 mb-4 flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className={`text-[10px] font-semibold uppercase tracking-[0.3em] ${tone.eyebrow}`}>
            {rail.subtitle ?? "For you"}
          </p>
          <h2 className="mt-0.5 font-display text-[20px] font-bold leading-tight text-pearl">
            {rail.title}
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
                Show less <ChevronUp className="h-3 w-3" />
              </>
            ) : (
              <>
                Show {remaining} more <ChevronDown className="h-3 w-3" />
              </>
            )}
          </button>
        </div>
      )}
    </section>
  );
}
