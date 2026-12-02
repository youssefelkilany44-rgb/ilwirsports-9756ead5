import type { SplitHalvesConfig } from "@/lib/sessions/split-halves";
import { splitHalvesTierLabel } from "@/lib/sessions/split-halves";

/** One compact canonical package display, shown only when opt-in mode is ON. */
export function SplitHalvesPriceChips({ config, compact = false }: {
  config: SplitHalvesConfig | null;
  compact?: boolean;
}) {
  if (!config) return null;
  return (
    <div
      data-testid="session-detail-split-prices"
      aria-label="Pay as you play package prices"
      className={`flex flex-wrap items-center gap-1.5 rounded-xl border border-gold/25 bg-gold/[0.055] ${compact ? "mt-2 px-2 py-1.5" : "mt-2.5 px-3 py-2"}`}
    >
      <span className="mr-1 text-[9px] font-black uppercase tracking-[0.14em] text-gold">Pay as you play</span>
      {[...config.tiers].sort((a, b) => a.halves - b.halves).map((tier) => (
        <span key={tier.halves} className="rounded-full border border-gold/25 bg-background/40 px-2 py-0.5 text-[10px] font-bold tabular-nums text-gold">
          {splitHalvesTierLabel(tier.halves, config.halves_count)} · MYR {(tier.price_cents / 100).toFixed(2)}
        </span>
      ))}
    </div>
  );
}
