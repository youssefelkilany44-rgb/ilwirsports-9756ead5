import { type ReactNode, useEffect, useState } from "react";
import { Clock, ExternalLink, Shield } from "lucide-react";
import { cn } from "@/lib/utils";

export type StaffChipProps = {
  /** Optional label shown left of the actions. Defaults to "STAFF". */
  label?: string;
  /** Inline action buttons / inputs slot. */
  actions?: ReactNode;
  /** Read-only data slot (small key/value pairs). Rendered above actions. */
  meta?: ReactNode;
  /** Deep-link target for "View in /admin". */
  viewInAdminHref?: string;
  /** When provided, an audit-trail clock icon links to /admin/audit?... */
  auditTarget?: { table: string; id: string } | null;
  /** Optional extra content rendered below actions (e.g. roster lists). */
  children?: ReactNode;
  className?: string;
};

/**
 * Small gold-bordered strip used to overlay inline admin actions on a
 * public surface. Subtle one-shot pulse on mount (reduced-motion safe).
 *
 * Visual: obsidian background, gold border, uses the existing --gold token.
 * Never hardcodes hex values.
 */
export function StaffChip({
  label = "STAFF",
  actions,
  meta,
  viewInAdminHref,
  auditTarget,
  children,
  className,
}: StaffChipProps) {
  const [pulse, setPulse] = useState(true);
  useEffect(() => {
    if (typeof window === "undefined") return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      setPulse(false);
      return;
    }
    const t = window.setTimeout(() => setPulse(false), 1100);
    return () => window.clearTimeout(t);
  }, []);

  const auditHref = auditTarget
    ? `/admin/audit?target_table=${encodeURIComponent(auditTarget.table)}&target_id=${encodeURIComponent(auditTarget.id)}`
    : null;

  return (
    <div
      role="region"
      aria-label="Staff lens actions"
      className={cn(
        "relative my-3 rounded-xl border border-gold/40 bg-black/70 px-3 py-2.5 text-[12px] text-pearl shadow-[0_0_0_1px_oklch(0.78_0.12_82/0.25),0_8px_24px_-12px_oklch(0.78_0.12_82/0.45)] backdrop-blur-md",
        pulse && "ring-1 ring-gold/40 transition-shadow duration-700",
        className,
      )}
    >
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-gold">
          <Shield className="h-3 w-3" aria-hidden />
          {label}
        </div>
        <div className="flex items-center gap-1.5">
          {auditHref && (
            <a
              href={auditHref}
              aria-label="View audit trail"
              title="View audit trail"
              className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-gold/30 text-gold/90 transition hover:border-gold/60 hover:text-gold"
            >
              <Clock className="h-3 w-3" />
            </a>
          )}
          {viewInAdminHref && (
            <a
              href={viewInAdminHref}
              className="inline-flex items-center gap-1 rounded-md border border-gold/30 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-gold/90 transition hover:border-gold/60 hover:text-gold"
            >
              View in /admin <ExternalLink className="h-2.5 w-2.5" />
            </a>
          )}
        </div>
      </div>

      {meta && <div className="mb-2 grid gap-1 text-[11px] text-mist">{meta}</div>}
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      {children}
    </div>
  );
}

/** Convenience row for meta key/value pairs inside StaffChip. */
export function StaffChipMetaRow({ k, v }: { k: string; v: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-[10px] uppercase tracking-wider text-mist/70">{k}</span>
      <span className="font-medium text-pearl">{v}</span>
    </div>
  );
}
