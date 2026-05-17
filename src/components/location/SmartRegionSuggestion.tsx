import { motion, AnimatePresence } from "framer-motion";
import { Globe2, ArrowRight, X } from "lucide-react";
import { useRegionContext } from "@/lib/region-context";
import { flagEmoji, COUNTRY_NAMES } from "@/lib/location";

/**
 * Lightweight, non-intrusive suggestion shown only when the device clearly
 * thinks the user is in a country other than the current ecosystem.
 *
 * - Never forces a switch.
 * - Respects per-country cooldown (handled in RegionContext).
 * - Has no effect on the live nearby map / GPS discovery.
 */
export function SmartRegionSuggestion({ className }: { className?: string }) {
  const { region, suggestion, acceptSuggestion, dismissSuggestion } =
    useRegionContext();

  if (!suggestion) return null;
  const toName = COUNTRY_NAMES[suggestion.country] ?? suggestion.country;

  return (
    <AnimatePresence>
      <motion.div
        layout
        initial={{ opacity: 0, y: -6 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -6 }}
        transition={{ duration: 0.32, ease: [0.16, 0.84, 0.32, 1] }}
        role="status"
        className={
          "relative overflow-hidden rounded-2xl border border-emerald/25 bg-emerald/[0.07] px-4 py-3 backdrop-blur-xl " +
          (className ?? "")
        }
      >
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 -z-10"
          style={{
            background:
              "radial-gradient(60% 90% at 0% 0%, color-mix(in oklab, var(--emerald-glow) 18%, transparent), transparent 70%)",
          }}
        />
        <div className="flex items-start gap-3">
          <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-emerald/15 text-emerald">
            <Globe2 className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-semibold text-pearl">
              You seem to be in{" "}
              <span aria-hidden>{flagEmoji(suggestion.country)}</span> {toName}
            </p>
            <p className="mt-0.5 text-[11px] leading-snug text-mist">
              Switch ILWIR ecosystem from{" "}
              <span className="font-mono text-pearl/90">{region.country}</span>{" "}
              <ArrowRight className="inline h-3 w-3 -mt-0.5" />{" "}
              <span className="font-mono text-emerald">{suggestion.country}</span>{" "}
              for local venues &amp; currency. Live nearby map is unchanged.
            </p>
            <div className="mt-2 flex items-center gap-2">
              <button
                type="button"
                onClick={acceptSuggestion}
                className="inline-flex items-center gap-1.5 rounded-full bg-emerald px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.16em] text-background shadow-[0_0_22px_-6px_color-mix(in_oklab,var(--emerald-glow)_70%,transparent)] transition-transform active:scale-[0.97]"
              >
                Switch to {suggestion.country}
              </button>
              <button
                type="button"
                onClick={dismissSuggestion}
                className="inline-flex items-center gap-1 rounded-full border border-border/60 px-3 py-1.5 text-[11px] font-medium text-mist hover:text-pearl"
              >
                Keep {region.country}
              </button>
            </div>
          </div>
          <button
            type="button"
            onClick={dismissSuggestion}
            aria-label="Dismiss"
            className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-mist hover:bg-white/5 hover:text-pearl"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </motion.div>
    </AnimatePresence>
  );
}
