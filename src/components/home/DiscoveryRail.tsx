import { motion } from "framer-motion";
import { ChevronRight } from "lucide-react";
import type { Rail, RailTone } from "@/lib/discovery";
import { SmartSessionCard } from "@/components/home/SmartSessionCard";
import { ScrollableRail } from "@/components/home/ScrollableRail";
import { useMotionPreference } from "@/hooks/use-motion-preference";

const TONE: Record<RailTone, { eyebrow: string; chip: string; bar: string }> = {
  urgent: {
    eyebrow: "text-rose-300",
    chip: "bg-rose-500/15 text-rose-200 border-rose-400/30",
    bar: "bg-gradient-to-r from-rose-400 via-amber-300 to-rose-400",
  },
  live: {
    eyebrow: "text-emerald-glow",
    chip: "bg-emerald-core/15 text-emerald-glow border-emerald-core/40",
    bar: "bg-gradient-emerald",
  },
  warm: {
    eyebrow: "text-gold",
    chip: "bg-gold/15 text-gold border-gold/40",
    bar: "bg-gradient-gold",
  },
  calm: {
    eyebrow: "text-mist",
    chip: "bg-card text-pearl border-border",
    bar: "bg-border",
  },
};

export function DiscoveryRail({
  rail,
  friendsPerSession = {},
  joinedCounts = {},
}: {
  rail: Rail;
  friendsPerSession?: Record<string, { name: string; avatar?: string | null }[]>;
  joinedCounts?: Record<string, number>;
}) {
  const tone = TONE[rail.tone];
  const { reduced } = useMotionPreference();
  const count = rail.sessions.length;

  return (
    <section className="mt-8">
      <header className="mx-5 mb-3 flex items-end justify-between gap-3">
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
          {rail.tone === "urgent" && !reduced && (
            <motion.span
              aria-hidden
              className="h-1.5 w-1.5 rounded-full bg-rose-300"
              animate={{ opacity: [1, 0.3, 1] }}
              transition={{ repeat: Infinity, duration: 1.4 }}
            />
          )}
          {count} live
          <ChevronRight className="h-3 w-3 opacity-70" />
        </span>
      </header>

      <ScrollableRail ariaLabel={`${rail.title} sessions, use arrow keys to scroll`} storageKey={`scrollable-rail-discovery-${rail.id}`} className="flex snap-x snap-mandatory touch-pan-x items-stretch gap-3 overflow-x-auto overflow-y-hidden overscroll-x-contain scroll-smooth px-5 pb-3 [-webkit-overflow-scrolling:touch] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {rail.sessions.map((s) => (
          <SmartSessionCard
            key={`${rail.id}-${s.id}`}
            session={s}
            friends={friendsPerSession[s.id] ?? []}
            initialJoined={joinedCounts[s.id]}
          />
        ))}
      </ScrollableRail>
    </section>
  );
}
