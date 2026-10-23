import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Shield } from "lucide-react";
import { useStaffLens } from "@/hooks/use-staff-lens";
import { useI18n } from "@/lib/i18n";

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
 *
 * 022 Phase C W5: every label goes through t() (all seven locales, RTL-safe), and
 * every tap target is at least 44px. The admin link's accessible name is its
 * visible text, so there is no separate aria-label to drift from it.
 */
export function StaffLensBanner() {
  const { t } = useI18n();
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
        data-staff-lens-banner
        data-testid="staff-lens-banner"
        className="relative z-[60] flex min-h-11 w-full flex-wrap items-center justify-center gap-x-2 gap-y-0.5 bg-gradient-to-r from-black via-[oklch(0.20_0.04_82)] to-black px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.22em] text-gold ring-1 ring-gold/40 sm:flex-nowrap sm:py-2 sm:tracking-[0.28em]"
      >
        <Shield className="h-3 w-3 shrink-0" aria-hidden />
        <span className="whitespace-nowrap">{t("staff.lens.label")}</span>
        <span className="hidden text-gold sm:inline" aria-hidden>·</span>
        <span className="hidden whitespace-nowrap sm:inline">
          {t("staff.lens.actions", { count: actionsToday })}
        </span>
        <span className="text-gold" aria-hidden>·</span>
        <span className="whitespace-nowrap underline-offset-2 hover:underline">{t("staff.lens.openAdmin")}</span>
      </Link>

      {!explained ? (
        <div
          role="status"
          data-testid="staff-lens-explainer"
          className="relative z-[59] flex flex-wrap items-center justify-center gap-2 border-b border-gold/30 bg-black px-3 py-2 text-[11px] font-medium text-gold"
        >
          <span className="max-w-[42ch] text-center normal-case tracking-normal">
            {t("staff.lens.explainer")}
          </span>
          <button
            type="button"
            onClick={dismissExplainer}
            className="inline-flex min-h-11 items-center rounded-full border border-gold/50 px-3 text-[10px] font-semibold uppercase tracking-[0.16em]"
          >
            {t("staff.lens.gotIt")}
          </button>
        </div>
      ) : null}

      <div className="relative z-[59] flex justify-center bg-black/90 py-1">
        <button
          type="button"
          onClick={() => setEnabled(false)}
          data-testid="staff-lens-back"
          className="inline-flex min-h-11 items-center rounded-full border border-gold/40 px-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-gold"
        >
          {t("staff.lens.backToMember")}
        </button>
      </div>
    </>
  );
}
