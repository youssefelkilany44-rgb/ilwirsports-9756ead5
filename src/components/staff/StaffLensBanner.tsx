import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Shield } from "lucide-react";
import { useStaffLens } from "@/hooks/use-staff-lens";

const SEEN_KEY = "ilwir.staff_lens_explained";

/**
 * Thin gold strip rendered at the very top of every page when Staff Lens
 * is enabled. Sits in normal document flow (relative, not sticky) so it
 * never overlaps route-level sticky headers, back buttons, avatars, or
 * titles. On small screens secondary chips collapse to keep the primary
 * "open /admin" tap target visible.
 *
 * Mounted in src/routes/__root.tsx — appears on every route, above the
 * AppShell TopBar in DOM order so stacking is deterministic.
 *
 * 022 DX T152 (FR-078): two gaps closed here.
 *  - The first time a staff member turned the lens on there was no explanation
 *    of what changed, so the gold strip looked like a bug. One calm sentence,
 *    shown once, dismissible.
 *  - The strip offered no way back. Turning the lens off meant finding the small
 *    toggle again, on whatever page you were on. "Back to member view" is now
 *    in the strip itself.
 */
export function StaffLensBanner() {
  const { enabled, actionsToday, setEnabled } = useStaffLens();
  const [explained, setExplained] = useState(true);

  useEffect(() => {
    if (!enabled) return;
    try {
      setExplained(window.localStorage.getItem(SEEN_KEY) === "1");
    } catch {
      setExplained(true);
    }
  }, [enabled]);

  if (!enabled) return null;

  function dismissExplainer() {
    try {
      window.localStorage.setItem(SEEN_KEY, "1");
    } catch {
      /* private mode: the explainer simply shows again next time */
    }
    setExplained(true);
  }

  return (
    <>
      <Link
        to="/admin"
        aria-label="Open Mission Control"
        data-staff-lens-banner
        data-testid="staff-lens-banner"
        className="relative z-[60] flex min-h-9 w-full flex-wrap items-center justify-center gap-x-2 gap-y-0.5 bg-gradient-to-r from-black via-[oklch(0.20_0.04_82)] to-black px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.22em] text-gold ring-1 ring-gold/40 sm:h-7 sm:min-h-7 sm:flex-nowrap sm:py-0 sm:tracking-[0.28em]"
      >
        <Shield className="h-3 w-3 shrink-0" aria-hidden />
        <span className="whitespace-nowrap">STAFF LENS</span>
        <span className="hidden text-gold sm:inline">·</span>
        <span className="hidden whitespace-nowrap sm:inline">
          {actionsToday} action{actionsToday === 1 ? "" : "s"} today
        </span>
        <span className="text-gold">·</span>
        <span className="whitespace-nowrap underline-offset-2 hover:underline">open /admin</span>
      </Link>

      {!explained ? (
        <div
          role="status"
          data-testid="staff-lens-explainer"
          className="relative z-[59] flex flex-wrap items-center justify-center gap-2 border-b border-gold/30 bg-black px-3 py-2 text-[11px] font-medium text-gold"
        >
          <span className="max-w-[42ch] text-center normal-case tracking-normal">
            Staff Lens is on for this browser. You will see staff controls and diagnostics on pages
            members see. Nobody else sees them.
          </span>
          <button
            type="button"
            onClick={dismissExplainer}
            className="rounded-full border border-gold/50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.16em]"
          >
            Got it
          </button>
        </div>
      ) : null}

      <div className="relative z-[59] flex justify-center bg-black/90 py-1">
        <button
          type="button"
          onClick={() => setEnabled(false)}
          data-testid="staff-lens-back"
          className="rounded-full border border-gold/40 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-gold"
        >
          Back to member view
        </button>
      </div>
    </>
  );
}
