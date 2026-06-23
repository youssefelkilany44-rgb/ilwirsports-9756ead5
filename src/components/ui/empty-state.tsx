import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon?: LucideIcon;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="mx-5 my-8 flex flex-col items-center rounded-3xl border border-border bg-card/60 p-8 text-center">
      {Icon && (
        <div className="mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-emerald-core/10 text-emerald-glow">
          <Icon className="h-6 w-6" />
        </div>
      )}
      <p className="font-display text-base font-semibold text-pearl">{title}</p>
      {description && (
        <p className="mt-1 max-w-xs text-[12px] text-mist">{description}</p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/**
 * ErrorState — companion to EmptyState for soft-error surfaces.
 * Use when a query fails but the rest of the page is still meaningful.
 * Keep copy plain and actionable; no jargon, no stack traces.
 */
export function ErrorState({
  title = "Couldn't load this",
  description = "Pull to refresh or try again in a moment.",
  action,
}: {
  title?: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div
      role="alert"
      className="mx-5 my-6 rounded-3xl border border-border bg-card/60 p-5 text-center"
    >
      <p className="font-display text-sm font-semibold text-pearl">{title}</p>
      <p className="mt-1 text-[12px] text-mist">{description}</p>
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}
