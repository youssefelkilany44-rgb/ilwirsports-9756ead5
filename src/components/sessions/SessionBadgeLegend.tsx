/**
 * SessionBadgeLegend
 *
 * Inline, always-visible legend on the Sessions screen that explains
 * every badge/chip a user can see on a session card. Designed to make
 * the meaning of tags discoverable without relying on hover tooltips
 * (which don't exist on mobile).
 */
import * as React from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ChevronDown, Info } from "lucide-react";
import { cn } from "@/lib/utils";

type LegendItem = {
  label: string;
  meaning: string;
  swatch: string; // tailwind/inline class for the chip preview
};

const ITEMS: LegendItem[] = [
  {
    label: "Hot",
    meaning: "Filling fast or starting soon",
    swatch:
      "bg-[color-mix(in_oklab,oklch(0.70_0.20_25)_22%,transparent)] text-[oklch(0.88_0.15_25)]",
  },
  {
    label: "Buzzing",
    meaning: "More than 60% of slots already taken",
    swatch: "bg-[color-mix(in_oklab,var(--gold)_18%,transparent)] text-[var(--gold)]",
  },
  {
    label: "Warm",
    meaning: "Steady interest — about 30%+ joined",
    swatch: "bg-[var(--card-soft)] text-[var(--card-glow)]",
  },
  {
    label: "Chill",
    meaning: "Plenty of room, just opened up",
    swatch: "bg-[var(--surface-glass)] text-mist",
  },
  {
    label: "Casual",
    meaning: "Relaxed game format, no league rules",
    swatch: "bg-[var(--surface-glass)] text-pearl",
  },
  {
    label: "King Stay",
    meaning: "Winner stays on, rotating challengers",
    swatch: "bg-[var(--surface-glass)] text-pearl",
  },
  {
    label: "League",
    meaning: "Tracked standings across sessions",
    swatch: "bg-[var(--surface-glass)] text-pearl",
  },
  {
    label: "All Levels",
    meaning: "Open to every skill level",
    swatch: "bg-[var(--surface-glass)] text-emerald-glow",
  },
  {
    label: "Private",
    meaning: "Invite-only, hidden from discovery",
    swatch: "bg-[var(--surface-glass)] text-[oklch(0.82_0.16_18)]",
  },
  {
    label: "Club",
    meaning: "Only members of the host's club can join",
    swatch: "bg-[var(--surface-glass)] text-[oklch(0.80_0.13_295)]",
  },
  {
    label: "Prayer Break",
    meaning: "Pauses for scheduled prayer time",
    swatch: "bg-[var(--surface-glass)] text-emerald-glow",
  },
  {
    label: "Slots Left",
    meaning: "How many spots remain in the session",
    swatch: "bg-[var(--card-soft)] text-[var(--card-glow)]",
  },
];

export function SessionBadgeLegend({
  className,
  defaultOpen = false,
}: {
  className?: string;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = React.useState(defaultOpen);

  return (
    <section
      aria-label="Session badge legend"
      className={cn(
        "rounded-2xl bg-[var(--surface-glass)] backdrop-blur-xl hairline-soft",
        className,
      )}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center gap-2 px-4 py-3 text-left"
      >
        <Info className="h-4 w-4 text-emerald-glow" aria-hidden="true" />
        <span className="flex-1 text-[12px] font-semibold uppercase tracking-[0.16em] text-pearl">
          What do the tags mean?
        </span>
        <ChevronDown
          className={cn("h-4 w-4 text-mist transition-transform", open && "rotate-180")}
          aria-hidden="true"
        />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            key="legend-body"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden"
          >
            <ul className="grid grid-cols-1 gap-2 px-4 pb-4 sm:grid-cols-2">
              {ITEMS.map((it) => (
                <li key={it.label} className="flex items-start gap-2.5">
                  <span
                    className={cn(
                      "mt-0.5 shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold tracking-wide",
                      it.swatch,
                    )}
                  >
                    {it.label}
                  </span>
                  <span className="text-[12px] leading-snug text-mist">{it.meaning}</span>
                </li>
              ))}
            </ul>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
