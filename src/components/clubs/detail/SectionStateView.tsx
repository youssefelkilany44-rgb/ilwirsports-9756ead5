/**
 * SectionStateView — renders exactly one of four states (contract C2).
 *
 * FR-156: empty, loading, failed, and unavailable states MUST be translated in
 * every supported locale. This component routes all of its user-visible copy
 * through t(), with the seven dictionaries carrying `section.state.*` keys.
 * T152 pins this: every string this component can render must come from the
 * dictionary, and the keys must exist in all seven locales.
 */
import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { AlertCircle, Clock, Lock, LucideIcon } from "lucide-react";
import { Shimmer } from "@/components/ui/Shimmer";
import { useI18n } from "@/lib/i18n";
import type { EmptyAction, SectionState, UnavailableReason } from "@/lib/club-sections";

export interface SectionStateViewProps {
  title?: string;
  state: SectionState;
  reason?: UnavailableReason;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyIcon?: LucideIcon;
  emptyAction?: EmptyAction | null;
  onRetry?: () => void;
  children: ReactNode;
  className?: string;
}

/**
 * Contract C2 — Section State Renderer.
 * Renders exactly one of four states:
 * - loading: per-section placeholder / Shimmer
 * - ready: renders children
 * - empty: honest empty state with action if user can create in it
 * - unavailable (failed): "couldn't load" with retry (t: section.state.failed)
 * - unavailable (unshipped): "not available yet" (t: section.state.unshipped)
 * - unavailable (restricted): restricted access / members only (t: section.state.restricted)
 */
// Section titles are h2: they sit directly under the club's single h1, so h3
// skipped a level and produced the outline h1 > h3 > h3 > h2 that screen
// readers announce as sections belonging to a heading that is not there.
// The visual size comes from the className, so the tag change is semantic only.
export function SectionStateView({
  title,
  state,
  reason = "failed",
  emptyTitle,
  emptyDescription,
  emptyIcon: Icon,
  emptyAction,
  onRetry,
  children,
  className = "",
}: SectionStateViewProps) {
  const { t } = useI18n();

  if (state === "loading") {
    return (
      <div className={`space-y-3 ${className}`}>
        {title && <h2 className="text-[11px] font-bold uppercase tracking-[0.2em] text-mist">{title}</h2>}
        <div className="relative h-28 w-full overflow-hidden rounded-2xl border border-border bg-card/60">
          <Shimmer />
        </div>
      </div>
    );
  }

  if (state === "unavailable") {
    if (reason === "unshipped") {
      return (
        <div className={`space-y-2 ${className}`}>
          {title && <h2 className="text-[11px] font-bold uppercase tracking-[0.2em] text-mist">{title}</h2>}
          <div className="rounded-2xl border border-dashed border-border bg-card/40 p-6 text-center text-sm text-mist">
            <Clock className="mx-auto mb-2 h-5 w-5 text-mist" />
            <p className="font-semibold text-pearl">{t("section.state.unshipped")}</p>
            <p className="mt-1 text-[11px] text-mist">{t("section.state.unshipped.desc")}</p>
          </div>
        </div>
      );
    }

    if (reason === "restricted") {
      return (
        <div className={`space-y-2 ${className}`}>
          {title && <h2 className="text-[11px] font-bold uppercase tracking-[0.2em] text-mist">{title}</h2>}
          <div className="rounded-2xl border border-dashed border-border bg-card/40 p-6 text-center text-sm text-mist">
            <Lock className="mx-auto mb-2 h-5 w-5 text-mist" />
            <p className="font-semibold text-pearl">{t("section.state.restricted")}</p>
            <p className="mt-1 text-[11px] text-mist">{t("section.state.restricted.desc")}</p>
          </div>
        </div>
      );
    }

    // reason === "failed"
    return (
      <div className={`space-y-2 ${className}`} role="alert">
        {title && <h2 className="text-[11px] font-bold uppercase tracking-[0.2em] text-mist">{title}</h2>}
        <div className="rounded-2xl border border-red-500/20 bg-red-500/5 p-6 text-center text-sm text-mist">
          <AlertCircle className="mx-auto mb-2 h-5 w-5 text-red-400" />
          <p className="font-semibold text-pearl">{t("section.state.failed")}</p>
          <p className="mt-1 text-[11px] text-mist">{t("section.state.failed.desc")}</p>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="mt-3 inline-flex items-center rounded-full border border-gold/40 bg-gold/10 px-3.5 py-1 text-[10px] font-bold uppercase tracking-[0.2em] text-gold hover:bg-gold/20 transition-colors"
            >
              {t("section.state.retry")}
            </button>
          )}
        </div>
      </div>
    );
  }

  if (state === "empty") {
    return (
      <div className={`space-y-2 ${className}`}>
        {title && <h2 className="text-[11px] font-bold uppercase tracking-[0.2em] text-mist">{title}</h2>}
        <div className="rounded-2xl border border-dashed border-border bg-card/40 p-6 text-center text-sm text-mist">
          {Icon && <Icon className="mx-auto mb-2 h-5 w-5 text-gold" />}
          <p className="font-semibold text-pearl">{emptyTitle ?? t("section.state.emptyTitle")}</p>
          {emptyDescription && <p className="mt-1 text-[11px] text-mist">{emptyDescription}</p>}
          {emptyAction && (
            <div className="mt-3">
              <Link
                to={emptyAction.to as any}
                className="inline-flex items-center rounded-full border border-gold/40 bg-gold/10 px-3.5 py-1 text-[10px] font-bold uppercase tracking-[0.2em] text-gold hover:bg-gold/20 transition-colors"
              >
                {emptyAction.label}
              </Link>
            </div>
          )}
        </div>
      </div>
    );
  }

  // state === "ready"
  return (
    <div className={`space-y-3 ${className}`}>
      {title && <h2 className="text-[11px] font-bold uppercase tracking-[0.2em] text-mist">{title}</h2>}
      {children}
    </div>
  );
}
