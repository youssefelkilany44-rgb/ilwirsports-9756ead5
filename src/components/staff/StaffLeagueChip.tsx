import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { StaffOnly } from "@/components/staff/StaffOnly";
import { StaffChip, StaffChipMetaRow } from "@/components/staff/StaffChip";
import { getStaffLeagueDetail } from "@/lib/staff-surfaces.functions";
import { adminUpdateSeason } from "@/lib/admin-leagues.functions";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

function fmtMoney(cents: number, currency = "MYR") {
  return new Intl.NumberFormat(undefined, { style: "currency", currency }).format(cents / 100);
}

function Inner({ leagueId }: { leagueId: string }) {
  const qc = useQueryClient();
  const fetchDetail = useServerFn(getStaffLeagueDetail);
  const callUpdate = useServerFn(adminUpdateSeason);

  const { data } = useQuery({
    queryKey: ["staff-league-detail", leagueId],
    queryFn: () => fetchDetail({ data: { leagueId } }),
    staleTime: 30_000,
    retry: false,
  });

  const seasons: any[] = (data as any)?.seasons ?? [];
  const active = seasons[0] ?? null;
  const [open, setOpen] = useState(false);
  const [rm, setRm] = useState("");

  const updateMut = useMutation({
    mutationFn: () =>
      callUpdate({
        data: {
          season_id: active.id,
          entry_fee_cents: Math.round(parseFloat(rm) * 100),
        } as any,
      }),
    onSuccess: () => {
      toast.success("Price updated");
      setOpen(false);
      qc.invalidateQueries({ queryKey: ["staff-league-detail", leagueId] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Failed"),
  });

  if (!data) return null;

  return (
    <StaffChip
      label="STAFF · League"
      viewInAdminHref={`/admin/leagues?focus=${leagueId}`}
      auditTarget={{ table: "leagues", id: leagueId }}
      meta={
        <>
          <StaffChipMetaRow k="Total entries" v={String(data.entries ?? 0)} />
          <StaffChipMetaRow k="Revenue (paid)" v={fmtMoney(data.revenueCents ?? 0)} />
          {active && (
            <StaffChipMetaRow
              k="Active season price"
              v={fmtMoney(active.entry_fee_cents ?? 0)}
            />
          )}
        </>
      }
      actions={
        active && (
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <button
                onClick={() => setRm(((active.entry_fee_cents ?? 0) / 100).toFixed(2))}
                className="rounded-md border border-gold/40 bg-gold/10 px-2.5 py-1 text-[11px] font-medium text-gold hover:bg-gold/20"
              >
                Edit price
              </button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Edit entry fee — {active.name ?? "season"}</DialogTitle>
              </DialogHeader>
              <div className="flex items-center gap-2">
                <span className="text-sm text-mist">RM</span>
                <input
                  type="number"
                  step="0.01"
                  value={rm}
                  onChange={(e) => setRm(e.target.value)}
                  className="w-32 rounded-md border border-border bg-card/40 p-2 text-pearl"
                />
              </div>
              <DialogFooter>
                <button
                  disabled={updateMut.isPending}
                  onClick={() => updateMut.mutate()}
                  className="rounded-md bg-gold/80 px-3 py-1.5 text-[12px] font-semibold text-onyx disabled:opacity-50"
                >
                  Save
                </button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        )
      }
    />
  );
}

export function StaffLeagueChip({ leagueId }: { leagueId: string }) {
  return (
    <StaffOnly>
      <div className="px-4 pt-3">
        <Inner leagueId={leagueId} />
      </div>
    </StaffOnly>
  );
}
