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
import { useI18n } from "@/lib/i18n";

type LegendItem = {
  id: string;
  swatch: string; // tailwind/inline class for the chip preview
};

const ITEMS: LegendItem[] = [
  {
    id: "hot",
    swatch:
      "bg-[color-mix(in_oklab,oklch(0.70_0.20_25)_22%,transparent)] text-[oklch(0.88_0.15_25)]",
  },
  {
    id: "buzzing",
    swatch: "bg-[color-mix(in_oklab,var(--gold)_18%,transparent)] text-[var(--gold)]",
  },
  {
    id: "warm",
    swatch: "bg-[var(--card-soft)] text-[var(--card-glow)]",
  },
  {
    id: "chill",
    swatch: "bg-[var(--surface-glass)] text-mist",
  },
  {
    id: "casual",
    swatch: "bg-[var(--surface-glass)] text-pearl",
  },
  {
    id: "kingStay",
    swatch: "bg-[var(--surface-glass)] text-pearl",
  },
  {
    id: "league",
    swatch: "bg-[var(--surface-glass)] text-pearl",
  },
  {
    id: "allLevels",
    swatch: "bg-[var(--surface-glass)] text-emerald-glow",
  },
  {
    id: "private",
    swatch: "bg-[var(--surface-glass)] text-[oklch(0.82_0.16_18)]",
  },
  {
    id: "club",
    swatch: "bg-[var(--surface-glass)] text-[oklch(0.80_0.13_295)]",
  },
  {
    id: "prayerBreak",
    swatch: "bg-[var(--surface-glass)] text-emerald-glow",
  },
  {
    id: "slotsLeft",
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
  const { t } = useI18n();

  return (
    <section
      aria-label={t("sessions.legend.aria")}
      className={cn(
        "rounded-2xl bg-[var(--surface-glass)] backdrop-blur-xl hairline-soft",
        className,
      )}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex min-h-[44px] w-full items-center gap-2 px-4 py-3 text-left"
      >
        <Info className="h-4 w-4 text-emerald-glow" aria-hidden="true" />
        <span className="flex-1 text-[12px] font-semibold uppercase tracking-[0.16em] text-pearl">
          {t("sessions.legend.title")}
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
                <li key={it.id} className="flex items-start gap-2.5">
                  <span
                    className={cn(
                      "mt-0.5 shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold tracking-wide",
                      it.swatch,
                    )}
                  >
                    {t(`sessions.legend.${it.id}.label`)}
                  </span>
                  <span className="text-[12px] leading-snug text-mist">
                    {t(`sessions.legend.${it.id}.meaning`)}
                  </span>
                </li>
              ))}
            </ul>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
