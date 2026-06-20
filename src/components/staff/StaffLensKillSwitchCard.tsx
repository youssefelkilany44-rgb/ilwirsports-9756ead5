import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Shield } from "lucide-react";
import { toast } from "sonner";
import { useStaffLens } from "@/hooks/use-staff-lens";
import { setStaffLensKillSwitch } from "@/lib/staff-lens.functions";

/**
 * Admin-only card on the /admin hub for flipping the global Staff Lens
 * kill-switch. When OFF, no staff user (including admins) sees the lens
 * overlay until it's flipped back ON.
 */
export function StaffLensKillSwitchCard() {
  const { isAdmin, killSwitchEnabled, loading } = useStaffLens();
  const qc = useQueryClient();
  const setFn = useServerFn(setStaffLensKillSwitch);

  const mut = useMutation({
    mutationFn: (enabled: boolean) => setFn({ data: { enabled } }),
    onSuccess: (_d, enabled) => {
      qc.invalidateQueries({ queryKey: ["staff-lens", "status"] });
      toast.success(`Staff Lens ${enabled ? "enabled" : "disabled"} globally`);
    },
    onError: (e: any) => toast.error(e?.message ?? "Failed to update kill-switch"),
  });

  if (!isAdmin) return null;

  const next = !killSwitchEnabled;

  return (
    <div className="rounded-2xl border border-gold/30 bg-black/60 p-4 shadow-[0_0_0_1px_oklch(0.78_0.12_82/0.18)]">
      <div className="mb-2 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-gold">
        <Shield className="h-3.5 w-3.5" aria-hidden />
        Staff Lens master switch
      </div>
      <p className="mb-3 text-sm text-mist">
        {killSwitchEnabled
          ? "Staff Lens is ENABLED globally. Each staff member can toggle the overlay individually."
          : "Staff Lens is DISABLED globally. No staff user can see the overlay until you re-enable it."}
      </p>
      <button
        type="button"
        disabled={mut.isPending || loading}
        onClick={() => mut.mutate(next)}
        className="inline-flex items-center gap-2 rounded-lg border border-gold/40 bg-gold/10 px-3 py-1.5 text-xs font-medium uppercase tracking-wider text-gold transition hover:bg-gold/20 disabled:opacity-50"
      >
        {mut.isPending ? "Saving…" : next ? "Enable globally" : "Disable globally"}
      </button>
    </div>
  );
}
