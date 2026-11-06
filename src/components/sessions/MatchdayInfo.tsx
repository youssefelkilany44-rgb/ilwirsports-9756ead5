/**
 * Spec 023 FR-007 item 5 — "Matchday info" disclosure: weather, Qibla & prayer, venue map and the
 * session details chips. Collapsed by default.
 *
 * The children stay mounted when collapsed (never `display:none`), so their own data loads and
 * in-page links keep working. The panel animates with the CSS grid-rows technique rather than a
 * height measurement, and `inert` keeps collapsed controls out of the tab order — an invisible
 * panel must not be keyboard-reachable.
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
      <div
        data-open={open}
        className="matchday-invite relative overflow-hidden rounded-3xl border border-border bg-card/60 shadow-elegant transition-colors duration-300 focus-within:border-emerald-core/40"
      >
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((value) => !value)}
          className="group relative flex min-h-11 w-full items-center justify-between gap-3 px-5 py-4 text-left"
        >
          <span className="min-w-0">
            <span className="block text-[10px] font-bold uppercase tracking-[0.3em] text-emerald-glow">
              {t("sessions.page.matchday.title")}
            </span>
            <span className="mt-1 block text-[12px] text-mist">
              {t("sessions.page.matchday.summary")}
            </span>
          </span>
          <span
            aria-hidden
            className={`grid h-8 w-8 shrink-0 place-items-center rounded-full border transition-all duration-300 motion-reduce:transition-none ${
              open
                ? "rotate-180 border-emerald-core/50 bg-emerald-core/15 text-emerald-glow"
                : "border-border bg-background/60 text-mist group-hover:border-emerald-core/40 group-hover:text-pearl"
            }`}
          >
            <ChevronDown className="h-4 w-4" />
          </span>
        </button>

        {/* grid-rows 0fr→1fr animates an auto-height panel without measuring it. */}
        <div
          id={panelId}
          data-state={open ? "open" : "closed"}
          aria-hidden={!open}
          inert={!open}
          className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none ${
            open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
          }`}
        >
          <div className="min-h-0 overflow-hidden">
            {/* Children keep their own px-5 so they line up with the header text, not a second inset. */}
            <div className="pb-5">{children}</div>
          </div>
        </div>
      </div>
    </section>
  );
}
