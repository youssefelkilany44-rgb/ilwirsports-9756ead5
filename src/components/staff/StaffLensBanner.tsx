import { Link } from "@tanstack/react-router";
import { Shield } from "lucide-react";
import { useStaffLens } from "@/hooks/use-staff-lens";

/**
 * Thin gold strip rendered at the very top of every page when Staff Lens
 * is enabled. Sits in normal document flow (relative, not sticky) so it
 * never overlaps route-level sticky headers, back buttons, avatars, or
 * titles. On small screens secondary chips collapse to keep the primary
 * "open /admin" tap target visible.
 *
 * Mounted in src/routes/__root.tsx — appears on every route, above the
 * AppShell TopBar in DOM order so stacking is deterministic.
 */
export function StaffLensBanner() {
  const { enabled, actionsToday } = useStaffLens();
  if (!enabled) return null;

  return (
    <Link
      to="/admin"
      aria-label="Open Mission Control"
      data-staff-lens-banner
      data-testid="staff-lens-banner"
      className="relative z-[60] flex min-h-9 w-full flex-wrap items-center justify-center gap-x-2 gap-y-0.5 bg-gradient-to-r from-black via-[oklch(0.20_0.04_82)] to-black px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.22em] text-gold ring-1 ring-gold/40 sm:h-7 sm:min-h-7 sm:flex-nowrap sm:py-0 sm:tracking-[0.28em]"
    >
      <Shield className="h-3 w-3 shrink-0" aria-hidden />
      <span className="whitespace-nowrap">STAFF LENS</span>
      <span className="hidden text-gold/60 sm:inline">·</span>
      <span className="hidden whitespace-nowrap sm:inline">
        {actionsToday} action{actionsToday === 1 ? "" : "s"} today
      </span>
      <span className="text-gold/60">·</span>
      <span className="whitespace-nowrap underline-offset-2 hover:underline">open /admin</span>
    </Link>
  );
}
