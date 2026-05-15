import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { MapPin, X, Globe2 } from "lucide-react";
import { useRegionContext } from "@/lib/region-context";
import { flagEmoji } from "@/lib/location";
import { RegionPicker } from "./RegionPicker";
import { track } from "@/lib/analytics";

/**
 * Inline, dismissible prompt shown only when the resolver fell back to
 * the default region (low confidence) and the user has not yet picked
 * one themselves. Tapping the embedded RegionPicker chip opens the
 * standard picker sheet so the manual choice flow is identical everywhere.
 *
 * Lifecycle analytics:
 *   - location.confirm_prompt.shown          (on mount/visible)
 *   - location.confirm_prompt.picker_opened  (capture-phase click on chip)
 *   - location.confirm_prompt.dismissed      (X or "Use {country}")
 *
 * Each event carries the resolver `source` and `confidence` so funnel
 * dashboards can correlate dismissal vs which signal failed.
 */
export function LocationConfirmPrompt({ className }: { className?: string }) {
  const { region, needsConfirmation, dismissConfirmation } = useRegionContext();
  const [hidden, setHidden] = useState(false);
  const shownKeyRef = useRef<string | null>(null);
  const wrapperRef = useRef<HTMLDivElement | null>(null);

  // Track shown — once per (source, country) pair while the prompt is visible.
  useEffect(() => {
    if (!needsConfirmation || hidden) return;
    const key = `${region.source}::${region.country}`;
    if (shownKeyRef.current === key) return;
    shownKeyRef.current = key;
    track("location.confirm_prompt.shown", {
      source: region.source,
      confidence: region.confidence,
      country: region.country,
    });
  }, [needsConfirmation, hidden, region]);

  if (!needsConfirmation || hidden) return null;

  // Capture-phase click handler so we can detect a picker-open even though the
  // RegionPicker button manages its own state internally.
  const handlePickerCapture = (e: React.MouseEvent<HTMLDivElement>) => {
    const btn = (e.target as HTMLElement).closest("button[data-source]");
    if (!btn) return;
    track("location.confirm_prompt.picker_opened", {
      source: region.source,
      confidence: region.confidence,
      country: region.country,
    });
  };

  const dismiss = (reason: "close" | "keep") => {
    track("location.confirm_prompt.dismissed", {
      reason,
      source: region.source,
      confidence: region.confidence,
      country: region.country,
    });
    dismissConfirmation();
    setHidden(true);
  };

  return (
    <AnimatePresence>
      <motion.div
        ref={wrapperRef}
        layout
        initial={{ opacity: 0, y: -6 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -6 }}
        className={
          "relative overflow-hidden rounded-2xl border border-amber-300/30 bg-amber-300/[0.06] px-4 py-3 backdrop-blur-xl " +
          (className ?? "")
        }
        role="status"
      >
        <div className="flex items-start gap-3">
          <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-amber-300/15 text-amber-300">
            <Globe2 className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-semibold text-pearl">
              Confirm your region
            </p>
            <p className="mt-0.5 text-[11px] text-mist">
              We couldn't auto-detect where you play. Currently showing{" "}
              <span className="font-mono">{flagEmoji(region.country)} {region.countryName ?? region.country}</span>
              {" "}— change it so venues and sessions match your area.
            </p>
            <div
              className="mt-2 flex items-center gap-2"
              onClickCapture={handlePickerCapture}
            >
              <div className="[&>button]:!h-8">
                <RegionPicker />
              </div>
              <button
                type="button"
                onClick={() => dismiss("keep")}
                className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-medium text-mist hover:text-pearl"
              >
                Use {region.country}
              </button>
            </div>
          </div>
          <button
            type="button"
            onClick={() => dismiss("close")}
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

// Avoid unused-import errors when MapPin not used.
void MapPin;
