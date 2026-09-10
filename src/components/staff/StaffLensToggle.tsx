import { Shield } from "lucide-react";
import { useStaffLens } from "@/hooks/use-staff-lens";
import { cn } from "@/lib/utils";

/**
 * Small switch — visible only to staff users. Click to toggle Staff Lens
 * for the current browser. Persists in localStorage. Disabled when the
 * global admin kill-switch is OFF.
 */
export function StaffLensToggle({ className }: { className?: string }) {
  const { isStaff, enabled, toggle, actionsToday, killSwitchEnabled } = useStaffLens();

  if (!isStaff) return null;

  const disabled = !killSwitchEnabled;
  const title = disabled
    ? "Staff Lens disabled by admin"
    : enabled
      ? "Disable Staff Lens"
      : "Enable Staff Lens";

  return (
    <button
      type="button"
      onClick={disabled ? undefined : toggle}
      aria-pressed={enabled}
      aria-disabled={disabled}
      disabled={disabled}
      title={title}
      className={cn(
        "tap-44 inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] transition",
        disabled
          ? "cursor-not-allowed border-gold/15 bg-black/30 text-gold"
          : enabled
            ? "border-gold/60 bg-gold/15 text-gold shadow-[0_0_0_1px_oklch(0.78_0.12_82/0.30)]"
            : "border-gold/25 bg-black/40 text-gold/70 hover:border-gold/45 hover:text-gold",
        className,
      )}
    >
      <Shield className="h-3 w-3" aria-hidden />
      Lens {disabled ? "OFF" : enabled ? "ON" : "OFF"}
      {!disabled && enabled && actionsToday > 0 && (
        <span className="ml-1 rounded-full bg-gold/25 px-1.5 py-[1px] text-[9px] text-gold">
          {actionsToday}
        </span>
      )}
    </button>
  );
}
