import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { AlertCircle, Clock, Lock, LucideIcon } from "lucide-react";
import { Shimmer } from "@/components/ui/Shimmer";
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
 * - unavailable (failed): "Couldn't load" with retry
 * - unavailable (unshipped): "Not available yet"
 * - unavailable (restricted): "Restricted access" / "Members only"
 */
export function SectionStateView({
  title,
  state,
  reason = "failed",
  emptyTitle = "Nothing here yet",
  emptyDescription,
  emptyIcon: Icon,
  emptyAction,
  onRetry,
  children,
  className = "",
}: SectionStateViewProps) {
  if (state === "loading") {
    return (
      <div className={`space-y-3 ${className}`}>
        {title && <h3 className="text-[11px] font-bold uppercase tracking-[0.2em] text-mist">{title}</h3>}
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
          {title && <h3 className="text-[11px] font-bold uppercase tracking-[0.2em] text-mist">{title}</h3>}
          <div className="rounded-2xl border border-dashed border-border bg-card/40 p-6 text-center text-sm text-mist">
            <Clock className="mx-auto mb-2 h-5 w-5 text-mist/60" />
            <p className="font-semibold text-pearl/80">Not available yet</p>
            <p className="mt-1 text-[11px] text-mist/70">
              This feature is coming soon to your club.
            </p>
          </div>
        </div>
      );
    }

    if (reason === "restricted") {
      return (
        <div className={`space-y-2 ${className}`}>
          {title && <h3 className="text-[11px] font-bold uppercase tracking-[0.2em] text-mist">{title}</h3>}
          <div className="rounded-2xl border border-dashed border-border bg-card/40 p-6 text-center text-sm text-mist">
            <Lock className="mx-auto mb-2 h-5 w-5 text-mist/60" />
            <p className="font-semibold text-pearl/80">Restricted access</p>
            <p className="mt-1 text-[11px] text-mist/70">
              You do not have permission to view {title ? title.toLowerCase() : "this content"}.
            </p>
          </div>
        </div>
      );
    }

    // reason === "failed"
    return (
      <div className={`space-y-2 ${className}`} role="alert">
        {title && <h3 className="text-[11px] font-bold uppercase tracking-[0.2em] text-mist">{title}</h3>}
        <div className="rounded-2xl border border-red-500/20 bg-red-500/5 p-6 text-center text-sm text-mist">
          <AlertCircle className="mx-auto mb-2 h-5 w-5 text-red-400" />
          <p className="font-semibold text-pearl/90">Couldn't load {title ? title.toLowerCase() : "this section"}</p>
          <p className="mt-1 text-[11px] text-mist/80">
            Check your connection or try again.
          </p>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="mt-3 inline-flex items-center rounded-full border border-gold/40 bg-gold/10 px-3.5 py-1 text-[10px] font-bold uppercase tracking-[0.2em] text-gold hover:bg-gold/20 transition-colors"
            >
              Retry
            </button>
          )}
        </div>
      </div>
    );
  }

  if (state === "empty") {
    return (
      <div className={`space-y-2 ${className}`}>
        {title && <h3 className="text-[11px] font-bold uppercase tracking-[0.2em] text-mist">{title}</h3>}
        <div className="rounded-2xl border border-dashed border-border bg-card/40 p-6 text-center text-sm text-mist">
          {Icon && <Icon className="mx-auto mb-2 h-5 w-5 text-gold/80" />}
          <p className="font-semibold text-pearl/90">{emptyTitle}</p>
          {emptyDescription && <p className="mt-1 text-[11px] text-mist/80">{emptyDescription}</p>}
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
      {title && <h3 className="text-[11px] font-bold uppercase tracking-[0.2em] text-mist">{title}</h3>}
      {children}
    </div>
  );
}
