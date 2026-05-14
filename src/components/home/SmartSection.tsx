import { useEffect } from "react";
import { Link } from "@tanstack/react-router";
import { PremiumSessionCard } from "@/components/cards/PremiumSessionCard";
import { useMotionPreference } from "@/hooks/use-motion-preference";
import type { SmartSection as SmartSectionType } from "@/lib/smart-sections";

const URGENCY_ACCENT: Record<SmartSectionType["urgency"], { eyebrow: string; dot: string; chip: string }> = {
  live: {
    eyebrow: "text-emerald-glow",
    dot: "bg-emerald-glow",
    chip: "border-emerald-core/40 bg-emerald-core/10 text-emerald-glow",
  },
  hot: {
    eyebrow: "text-gold",
    dot: "bg-gold",
    chip: "border-gold/40 bg-gold/10 text-gold",
  },
  soon: {
    eyebrow: "text-emerald-glow",
    dot: "bg-emerald-glow",
    chip: "border-emerald-core/40 bg-emerald-core/10 text-emerald-glow",
  },
  calm: {
    eyebrow: "text-mist",
    dot: "bg-mist",
    chip: "border-border bg-card text-mist",
  },
};

const URGENCY_LABEL: Record<SmartSectionType["urgency"], string> = {
  live: "Live",
  hot: "Hot",
  soon: "Soon",
  calm: "Discover",
};

export function SmartSection({ section }: { section: SmartSectionType }) {
  const { reduced } = useMotionPreference();
  const accent = URGENCY_ACCENT[section.urgency];
  const isPulsing = !reduced && (section.urgency === "live" || section.urgency === "hot");

  return (
    <section className="mt-6">
      <header className="flex items-end justify-between gap-3 px-5">
        <div className="min-w-0">
          <p className={`flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.3em] ${accent.eyebrow}`}>
            <span className="relative inline-flex h-1.5 w-1.5">
              <span className={`absolute inset-0 rounded-full ${accent.dot}`} />
              {isPulsing && (
                <span className={`absolute inset-0 rounded-full ${accent.dot} animate-ping`} />
              )}
            </span>
            {URGENCY_LABEL[section.urgency]}
          </p>
          <h2 className="mt-1 font-display text-[20px] font-bold leading-tight text-pearl">
            {section.title}
          </h2>
          <p className="mt-0.5 text-[12px] text-mist line-clamp-1">{section.subtitle}</p>
        </div>
        <Link
          to="/sessions"
          className={`shrink-0 rounded-full border px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.2em] ${accent.chip}`}
        >
          See all
        </Link>
      </header>

      <div className="mt-3 flex snap-x snap-mandatory items-stretch gap-3 overflow-x-auto px-5 pb-2">
        {section.sessions.map((s: any) => (
          <PremiumSessionCard key={`${section.key}-${s.id}`} s={s} variant="carousel" />
        ))}
      </div>
    </section>
  );
}

/**
 * Re-render the home feed once a minute so countdown-based sections
 * (Starting Soon, subtitles like "in 12 min") feel alive without the user
 * having to refresh the tab. Disabled in reduced-motion mode.
 */
export function useTickEveryMinute(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const id = window.setInterval(() => {
      // Mutate a no-op state holder via dispatchEvent so any listener can react.
      window.dispatchEvent(new CustomEvent("ilwir:smart-home-tick"));
    }, 60_000);
    return () => window.clearInterval(id);
  }, [enabled]);
}
