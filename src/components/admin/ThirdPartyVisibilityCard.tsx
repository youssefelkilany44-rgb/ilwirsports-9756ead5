import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Eye, EyeOff } from "lucide-react";
import { toast } from "sonner";
import { getThirdPartyVisibility, setThirdPartyVisibility } from "@/lib/visibility.functions";

/**
 * Admin-only card mirroring the StaffLensKillSwitchCard pattern.
 * Controls public visibility of community/club-organized competitions.
 */
export function ThirdPartyVisibilityCard() {
  const qc = useQueryClient();
  const getFn = useServerFn(getThirdPartyVisibility);
  const setFn = useServerFn(setThirdPartyVisibility);

  const { data, isLoading } = useQuery({
    queryKey: ["admin", "third-party-visibility"],
    queryFn: () => getFn(),
    staleTime: 30_000,
  });

  const [reason, setReason] = useState("");
  const visible = data?.visible !== false;

  const mut = useMutation({
    mutationFn: (next: boolean) =>
      setFn({ data: { visible: next, reason: next ? undefined : reason } }),
    onSuccess: (_d, next) => {
      qc.invalidateQueries({ queryKey: ["admin", "third-party-visibility"] });
      setReason("");
      toast.success(
        next ? "Community competitions are now VISIBLE" : "Community competitions are now HIDDEN",
      );
    },
    onError: (e: any) => toast.error(e?.message ?? "Failed to update visibility"),
  });

  return (
    <div className="rounded-2xl border border-emerald-glow/25 bg-black/60 p-4 shadow-[0_0_0_1px_oklch(0.72_0.16_160/0.15)]">
      <div className="mb-2 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-emerald-glow">
        {visible ? (
          <Eye className="h-3.5 w-3.5" aria-hidden />
        ) : (
          <EyeOff className="h-3.5 w-3.5" aria-hidden />
        )}
        Community competitions visibility
        <span
          className={`ml-auto rounded-full px-2 py-0.5 text-[10px] tracking-widest ${
            visible ? "bg-emerald-glow/15 text-emerald-glow" : "bg-red-500/15 text-red-400"
          }`}
        >
          {visible ? "ON" : "OFF"}
        </span>
      </div>

      <p className="mb-3 text-sm text-mist">
        {visible
          ? "Community/club-organized competitions are visible on /compete and Home. ILWIR-organized comps are always visible."
          : "Community/club-organized competitions are hidden on public browse paths. Organizers still see their own comps in /me/organizing."}
      </p>

      {data?.updatedAt && (
        <p className="mb-3 text-[10px] uppercase tracking-widest text-mist/60">
          Last changed: {new Date(data.updatedAt).toLocaleString()}
        </p>
      )}

      {visible ? (
        <button
          type="button"
          disabled={mut.isPending || isLoading}
          onClick={() => {
            if (!reason.trim()) {
              const r = window.prompt("Reason for disabling community competitions visibility?");
              if (!r?.trim()) return;
              setReason(r);
              setTimeout(() => mut.mutate(false), 0);
              return;
            }
            mut.mutate(false);
          }}
          className="inline-flex items-center gap-2 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-1.5 text-xs font-medium uppercase tracking-wider text-red-400 transition hover:bg-red-500/20 disabled:opacity-50"
        >
          {mut.isPending ? "Saving…" : "Toggle OFF"}
        </button>
      ) : (
        <button
          type="button"
          disabled={mut.isPending || isLoading}
          onClick={() => mut.mutate(true)}
          className="inline-flex items-center gap-2 rounded-lg border border-emerald-glow/40 bg-emerald-glow/10 px-3 py-1.5 text-xs font-medium uppercase tracking-wider text-emerald-glow transition hover:bg-emerald-glow/20 disabled:opacity-50"
        >
          {mut.isPending ? "Saving…" : "Toggle ON"}
        </button>
      )}
    </div>
  );
}
