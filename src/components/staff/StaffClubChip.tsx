import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Star, Ban, ArrowRightLeft } from "lucide-react";
import { StaffOnly } from "@/components/staff/StaffOnly";
import { StaffChip, StaffChipMetaRow } from "@/components/staff/StaffChip";
import { useStaffPermissions } from "@/hooks/use-staff-permissions";
import {
  getStaffClubDetail,
  featureStaffClub,
  suspendStaffClub,
  transferStaffClubOwnership,
} from "@/lib/staff-surfaces.functions";

function fmt(cents: number) {
  return `RM ${(cents / 100).toFixed(0)}`;
}

export function StaffClubChip({ clubId }: { clubId: string }) {
  return (
    <StaffOnly>
      <StaffClubChipInner clubId={clubId} />
    </StaffOnly>
  );
}

function StaffClubChipInner({ clubId }: { clubId: string }) {
  const fetchDetail = useServerFn(getStaffClubDetail);
  const featureFn = useServerFn(featureStaffClub);
  const suspendFn = useServerFn(suspendStaffClub);
  const transferFn = useServerFn(transferStaffClubOwnership);
  const qc = useQueryClient();
  const perms = useStaffPermissions();

  const { data } = useQuery({
    queryKey: ["staff-club", clubId],
    queryFn: () => fetchDetail({ data: { clubId } }),
    staleTime: 30_000,
    retry: false,
  });

  const [mode, setMode] = useState<null | "suspend" | "transfer">(null);
  const [reason, setReason] = useState("");
  const [newOwnerId, setNewOwnerId] = useState("");

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["staff-club", clubId] });
    qc.invalidateQueries({ queryKey: ["club", clubId] });
  };

  const featureMut = useMutation({
    mutationFn: (next: boolean) => featureFn({ data: { clubId, featured: next } }),
    onSuccess: (_d, next) => {
      toast.success(next ? "Club featured" : "Removed from featured");
      invalidate();
    },
    onError: (e: any) => toast.error(e?.message ?? "Feature toggle failed"),
  });

  const suspendMut = useMutation({
    mutationFn: (vars: { suspended: boolean; reason: string }) =>
      suspendFn({ data: { clubId, ...vars } }),
    onSuccess: () => {
      toast.success("Club suspension updated");
      invalidate();
      setMode(null);
      setReason("");
    },
    onError: (e: any) => toast.error(e?.message ?? "Suspend failed"),
  });

  const transferMut = useMutation({
    mutationFn: (vars: { newOwnerId: string; reason: string }) =>
      transferFn({ data: { clubId, ...vars } }),
    onSuccess: () => {
      toast.success("Ownership transferred");
      invalidate();
      setMode(null);
      setNewOwnerId("");
      setReason("");
    },
    onError: (e: any) => toast.error(e?.message ?? "Transfer failed"),
  });

  if (!data) return null;
  const c = data.club as any;

  return (
    <StaffChip
      label="STAFF · CLUB"
      auditTarget={{ table: "clubs", id: clubId }}
      viewInAdminHref={`/admin/audit?target_table=clubs&target_id=${clubId}`}
      meta={
        <>
          <StaffChipMetaRow
            k="Owner"
            v={data.owner?.display_name ?? data.owner?.username ?? "—"}
          />
          <StaffChipMetaRow k="Members" v={data.memberCount} />
          {data.planCount > 0 && (
            <StaffChipMetaRow k="Revenue" v={fmt(data.revenueCents)} />
          )}
          <StaffChipMetaRow
            k="Status"
            v={
              <span className="flex items-center gap-2">
                {c.featured && (
                  <span className="rounded bg-gold/20 px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-gold">
                    Featured
                  </span>
                )}
                {c.suspended && (
                  <span className="rounded bg-rose-500/25 px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-rose-100">
                    Suspended
                  </span>
                )}
                {!c.featured && !c.suspended && <span className="text-mist/60">active</span>}
              </span>
            }
          />
        </>
      }
      actions={
        <>
          {mode === null && (
            <>
              <button
                type="button"
                disabled={!perms.canFeatureContent || featureMut.isPending}
                onClick={() => featureMut.mutate(!c.featured)}
                title={perms.reasonFor("canFeatureContent") ?? "Toggle featured"}
                className="inline-flex items-center gap-1 rounded-md border border-gold/40 bg-gold/10 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-gold transition hover:bg-gold/20 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Star className="h-3 w-3" />
                {c.featured ? "Unfeature" : "Feature"}
              </button>
              <button
                type="button"
                disabled={!perms.canSuspend}
                onClick={() => setMode("suspend")}
                title={perms.reasonFor("canSuspend") ?? (c.suspended ? "Unsuspend" : "Suspend")}
                className="inline-flex items-center gap-1 rounded-md border border-rose-400/40 bg-rose-500/10 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-rose-200 transition hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Ban className="h-3 w-3" /> {c.suspended ? "Unsuspend" : "Suspend"}
              </button>
              <button
                type="button"
                disabled={!perms.canTransferOwnership}
                onClick={() => setMode("transfer")}
                title={perms.reasonFor("canTransferOwnership") ?? "Transfer ownership (admin only)"}
                className="inline-flex items-center gap-1 rounded-md border border-gold/30 bg-black/40 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-mist transition hover:text-pearl disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ArrowRightLeft className="h-3 w-3" /> Transfer
              </button>
            </>
          )}
          {mode === "suspend" && (
            <div className="flex w-full flex-wrap items-center gap-2">
              <input
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Reason (required)"
                className="min-w-0 flex-1 rounded-md border border-gold/30 bg-black/40 px-2 py-1 text-[12px] text-pearl placeholder:text-mist/40"
              />
              <button
                type="button"
                disabled={suspendMut.isPending || reason.trim().length < 3}
                onClick={() =>
                  suspendMut.mutate({ suspended: !c.suspended, reason: reason.trim() })
                }
                className="rounded-md border border-rose-400/50 bg-rose-500/20 px-2.5 py-1 text-[11px] font-semibold text-rose-100 disabled:opacity-40"
              >
                {suspendMut.isPending ? "Saving…" : "Confirm"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode(null);
                  setReason("");
                }}
                className="rounded-md border border-gold/20 px-2.5 py-1 text-[11px] text-mist"
              >
                Back
              </button>
            </div>
          )}
          {mode === "transfer" && (
            <div className="flex w-full flex-wrap items-center gap-2">
              <input
                type="text"
                value={newOwnerId}
                onChange={(e) => setNewOwnerId(e.target.value)}
                placeholder="New owner user id (UUID)"
                className="min-w-0 flex-[2] rounded-md border border-gold/30 bg-black/40 px-2 py-1 text-[12px] text-pearl placeholder:text-mist/40"
              />
              <input
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Reason"
                className="min-w-0 flex-1 rounded-md border border-gold/30 bg-black/40 px-2 py-1 text-[12px] text-pearl placeholder:text-mist/40"
              />
              <button
                type="button"
                disabled={
                  transferMut.isPending ||
                  newOwnerId.trim().length < 10 ||
                  reason.trim().length < 3
                }
                onClick={() =>
                  transferMut.mutate({
                    newOwnerId: newOwnerId.trim(),
                    reason: reason.trim(),
                  })
                }
                className="rounded-md border border-gold/50 bg-gold/20 px-2.5 py-1 text-[11px] font-semibold text-gold disabled:opacity-40"
              >
                {transferMut.isPending ? "Transferring…" : "Confirm transfer"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode(null);
                  setNewOwnerId("");
                  setReason("");
                }}
                className="rounded-md border border-gold/20 px-2.5 py-1 text-[11px] text-mist"
              >
                Back
              </button>
            </div>
          )}
        </>
      }
    />
  );
}
