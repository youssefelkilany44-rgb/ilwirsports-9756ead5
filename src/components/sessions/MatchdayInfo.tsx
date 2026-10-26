/**
 * Spec 023 FR-007 item 5 — "Matchday info" accordion: weather, Qibla & prayer, venue map and the
 * session details chips. Collapsed by default. The children stay mounted when collapsed (only
 * hidden), so their own data loads and in-page links keep working.
 */
import { useEffect, useId, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { useI18n } from "@/lib/i18n";

export function MatchdayInfo({ children }: { children: ReactNode }) {
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const { t } = useI18n();

  // The venue map has an in-page "#session-map" anchor. Open the panel so that anchor is reachable.
  useEffect(() => {
    try {
      if (typeof window !== "undefined" && window.location.hash === "#session-map") setOpen(true);
    } catch {
      // Hash unavailable: keep the default collapsed state.
    }
  }, []);

  return (
    <section data-session-section="matchday" className="mt-4 px-5">
      <div className="overflow-hidden rounded-3xl border border-border bg-card/60 shadow-elegant">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((value) => !value)}
          className="flex min-h-11 w-full items-center justify-between gap-3 px-5 py-4 text-left"
        >
          <span className="min-w-0">
            <span className="block text-[10px] font-bold uppercase tracking-[0.3em] text-emerald-glow">
              {t("sessions.page.matchday.title")}
            </span>
            <span className="mt-1 block text-[12px] text-mist">
              {t("sessions.page.matchday.summary")}
            </span>
          </span>
          <ChevronDown
            aria-hidden
            className={`h-4 w-4 shrink-0 text-mist transition-transform duration-200 motion-reduce:transition-none ${
              open ? "rotate-180" : ""
            }`}
          />
        </button>
        {/* Children keep their own px-5 so they line up with the header text, not a second inset. */}
        <div id={panelId} hidden={!open} className="pb-5">
          {children}
        </div>
      </div>
    </section>
  );
}
