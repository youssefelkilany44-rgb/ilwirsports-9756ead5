import { motion, AnimatePresence } from "framer-motion";
import { ArrowRight, X } from "lucide-react";
import { useRegionContext } from "@/lib/region-context";
import { flagEmoji, COUNTRY_NAMES } from "@/lib/location";

/**
 * Compact, non-intrusive region suggestion shown on Home only when:
 *   1) first launch (user has never manually picked a region), OR
 *   2) major mismatch (detected country is on a different continent), OR
 *   3) major travel (manual user, IP says they're on another continent).
 *
 * The instant the user accepts or dismisses, the banner disappears
 * (session-level hide in RegionContext). Does not affect the live GPS map.
 */
export function SmartRegionSuggestion({ className }: { className?: string }) {
  const { region, suggestion, acceptSuggestion, dismissSuggestion } = useRegionContext();

  return (
    <AnimatePresence mode="wait">
      {suggestion && (
        <motion.div
          key={`sugg-${suggestion.country}`}
          layout
          initial={{ opacity: 0, y: -4, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -4, scale: 0.98 }}
          transition={{ duration: 0.28, ease: [0.16, 0.84, 0.32, 1] }}
          role="status"
          className={
            "flex items-center gap-2 rounded-full border border-emerald/25 bg-emerald/[0.07] px-2.5 py-1.5 backdrop-blur-xl " +
            (className ?? "")
          }
        >
          <span aria-hidden className="text-sm leading-none">
            {flagEmoji(suggestion.country)}
          </span>
          <p className="min-w-0 flex-1 truncate text-[11.5px] text-pearl">
            In{" "}
            <span className="font-semibold">
              {COUNTRY_NAMES[suggestion.country] ?? suggestion.country}
            </span>
            ?{" "}
            <span className="text-mist">
              <span className="font-mono">{region.country}</span>
              <ArrowRight className="mx-0.5 inline h-2.5 w-2.5" />
              <span className="font-mono text-emerald">{suggestion.country}</span>
            </span>
          </p>
          <button
            type="button"
            onClick={acceptSuggestion}
            className="shrink-0 min-h-[40px] inline-flex items-center justify-center rounded-full bg-emerald px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-background active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald focus-visible:ring-offset-1 focus-visible:ring-offset-background"
          >
            Switch
          </button>
          <button
            type="button"
            onClick={dismissSuggestion}
            aria-label="Dismiss region suggestion"
            className="grid min-h-[40px] min-w-[40px] h-10 w-10 shrink-0 place-items-center rounded-full text-mist hover:bg-white/5 hover:text-pearl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald focus-visible:ring-offset-1 focus-visible:ring-offset-background"
          >
            <X className="h-4 w-4" />
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
