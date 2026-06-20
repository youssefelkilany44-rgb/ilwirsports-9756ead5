import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { StaffOnly } from "@/components/staff/StaffOnly";
import { StaffChip } from "@/components/staff/StaffChip";
import { forceConfirmFlexMatch, voidFlexMatch } from "@/lib/staff-surfaces.functions";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

function Inner({ matchId }: { matchId: string }) {
  const callForce = useServerFn(forceConfirmFlexMatch);
  const callVoid = useServerFn(voidFlexMatch);
  const [openForce, setOpenForce] = useState(false);
  const [openVoid, setOpenVoid] = useState(false);
  const [reason, setReason] = useState("");

  const forceMut = useMutation({
    mutationFn: () => callForce({ data: { matchId, reason: reason || "Staff override" } }),
    onSuccess: () => {
      toast.success("Match force-confirmed");
      setOpenForce(false);
      setReason("");
    },
    onError: (e: any) => toast.error(e?.message ?? "Failed"),
  });

  const voidMut = useMutation({
    mutationFn: () => callVoid({ data: { matchId, reason } }),
    onSuccess: () => {
      toast.success("Match voided");
      setOpenVoid(false);
      setReason("");
    },
    onError: (e: any) => toast.error(e?.message ?? "Failed"),
  });

  return (
    <StaffChip
      label="STAFF · Flex match"
      auditTarget={{ table: "flex_matches", id: matchId }}
      actions={
        <>
          <Dialog open={openForce} onOpenChange={setOpenForce}>
            <DialogTrigger asChild>
              <button className="rounded-md border border-gold/40 bg-gold/10 px-2.5 py-1 text-[11px] font-medium text-gold hover:bg-gold/20">
                Force-confirm
              </button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Force-confirm result</DialogTitle>
              </DialogHeader>
              <textarea
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Reason (auto-prefixed 'staff override')"
                rows={3}
                className="w-full rounded-md border border-border bg-card/40 p-2 text-sm text-pearl"
              />
              <DialogFooter>
                <button
                  disabled={forceMut.isPending}
                  onClick={() => forceMut.mutate()}
                  className="rounded-md bg-gold/80 px-3 py-1.5 text-[12px] font-semibold text-onyx disabled:opacity-50"
                >
                  Confirm
                </button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          <Dialog open={openVoid} onOpenChange={setOpenVoid}>
            <DialogTrigger asChild>
              <button className="rounded-md border border-red-400/40 bg-red-500/10 px-2.5 py-1 text-[11px] font-medium text-red-200 hover:bg-red-500/20">
                Void match
              </button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Void this match</DialogTitle>
              </DialogHeader>
              <p className="text-xs text-mist">
                Reverses rating history and recomputes standings. Auditable + reversible.
              </p>
              <textarea
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Reason (required)"
                rows={3}
                className="w-full rounded-md border border-border bg-card/40 p-2 text-sm text-pearl"
              />
              <DialogFooter>
                <button
                  disabled={reason.trim().length < 3 || voidMut.isPending}
                  onClick={() => voidMut.mutate()}
                  className="rounded-md bg-red-500/80 px-3 py-1.5 text-[12px] font-semibold text-pearl disabled:opacity-50"
                >
                  Void
                </button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </>
      }
    />
  );
}

export function StaffFlexMatchChip({ matchId }: { matchId: string }) {
  return (
    <StaffOnly>
      <div className="px-4 pt-3">
        <Inner matchId={matchId} />
      </div>
    </StaffOnly>
  );
}
