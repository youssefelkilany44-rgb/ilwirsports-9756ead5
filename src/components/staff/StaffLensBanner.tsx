import { Link } from "@tanstack/react-router";
import { Shield } from "lucide-react";
import { useStaffLens } from "@/hooks/use-staff-lens";

/**
 * Thin gold strip rendered at the very top of every page when Staff Lens
 * is enabled. Click anywhere to jump to /admin.
 *
 * Mounted in src/routes/__root.tsx so it appears on every route.
 */
export function StaffLensBanner() {
  const { enabled, actionsToday } = useStaffLens();
  if (!enabled) return null;

  return (
    <Link
      to="/admin"
      aria-label="Open Mission Control"
      className="sticky top-0 z-50 flex h-7 w-full items-center justify-center gap-2 bg-gradient-to-r from-black via-[oklch(0.20_0.04_82)] to-black text-[10px] font-semibold uppercase tracking-[0.28em] text-gold ring-1 ring-gold/40"
    >
      <Shield className="h-3 w-3" aria-hidden />
      <span>STAFF LENS</span>
      <span className="text-gold/60">·</span>
      <span>{actionsToday} action{actionsToday === 1 ? "" : "s"} today</span>
      <span className="text-gold/60">·</span>
      <span className="underline-offset-2 hover:underline">open /admin</span>
    </Link>
  );
}
