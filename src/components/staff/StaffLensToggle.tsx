import { Shield } from "lucide-react";
import { useStaffLens } from "@/hooks/use-staff-lens";
import { cn } from "@/lib/utils";

/**
 * Small switch — visible only to staff users. Click to toggle Staff Lens
 * for the current browser. Persists in localStorage.
 */
export function StaffLensToggle({ className }: { className?: string }) {
  const { isStaff, enabled, toggle, actionsToday } = useStaffLens();

  if (!isStaff) return null;

  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={enabled}
      title={enabled ? "Disable Staff Lens" : "Enable Staff Lens"}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] transition",
        enabled
          ? "border-gold/60 bg-gold/15 text-gold shadow-[0_0_0_1px_oklch(0.78_0.12_82/0.30)]"
          : "border-gold/25 bg-black/40 text-gold/70 hover:border-gold/45 hover:text-gold",
        className,
      )}
    >
      <Shield className="h-3 w-3" aria-hidden />
      Lens {enabled ? "ON" : "OFF"}
      {enabled && actionsToday > 0 && (
        <span className="ml-1 rounded-full bg-gold/25 px-1.5 py-[1px] text-[9px] text-gold">
          {actionsToday}
        </span>
      )}
    </button>
  );
}
