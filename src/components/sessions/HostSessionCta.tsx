/**
 * 023 — the Sessions "Host" call to action (CREATE-BTN lane).
 *
 * - HostSessionCta: the premium block used in every non-error empty state on
 *   /sessions. It asks the visitor to host and links to /sessions/new.
 * - HostSessionPill: a compact pill in the title row. It stays visible even
 *   when the FAB hides on scroll.
 *
 * All motion is motion-safe. Under reduced motion the button stays static
 * with a steady soft glow.
 */
import { Link } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import {
  PREMIUM_ACTION_SURFACE,
  PREMIUM_PLUS_CLASS,
  PremiumActionGlow,
  PremiumActionSweep,
} from "@/components/layout/FloatingActionButton";

export function HostSessionCta({
  label,
  headline,
  testId,
  className,
}: {
  label: string;
  headline?: string;
  testId?: string;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center gap-3", className)}>
      {headline ? (
        <p className="font-display text-sm font-semibold text-pearl">{headline}</p>
      ) : null}
      <span className="relative inline-flex">
        <PremiumActionGlow />
        <Link
          to="/sessions/new"
          aria-label={label}
          data-testid={testId}
          className={`group relative inline-flex min-h-[48px] items-center gap-2.5 overflow-visible rounded-full py-3 pe-6 ps-3 text-[11px] font-bold uppercase tracking-[0.22em] ${PREMIUM_ACTION_SURFACE}`}
        >
          <PremiumActionSweep />
          <span className="relative grid h-7 w-7 shrink-0 place-items-center rounded-full bg-black/15">
            <span className={PREMIUM_PLUS_CLASS}>
              <Plus className="h-4 w-4" strokeWidth={2.6} aria-hidden="true" />
            </span>
          </span>
          <span className="relative">{label}</span>
        </Link>
      </span>
    </div>
  );
}

export function HostSessionPill() {
  const { t } = useI18n();
  return (
    <Link
      to="/sessions/new"
      aria-label={t("sessions.empty.fallback.cta")}
      data-testid="sessions-host-pill"
      className="group relative inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-full bg-gradient-emerald px-4 font-display text-[11px] font-bold uppercase tracking-[0.2em] text-[oklch(0.13_0_0)] shadow-[0_8px_22px_-10px_color-mix(in_oklab,var(--emerald-core)_75%,transparent)] transition-[transform] duration-500 ease-[cubic-bezier(0.34,1.56,0.64,1)] motion-safe:active:duration-150 motion-safe:active:ease-out motion-safe:active:scale-[0.96] focus-visible:ring-2 focus-visible:ring-pearl focus-visible:outline-none"
    >
      <span className={PREMIUM_PLUS_CLASS}>
        <Plus className="h-3.5 w-3.5" strokeWidth={2.6} aria-hidden="true" />
      </span>
      <span>{t("sessions.host.label")}</span>
    </Link>
  );
}
