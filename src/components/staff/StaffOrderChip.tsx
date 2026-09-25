import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { ChevronDown, ChevronRight } from "lucide-react";
import { StaffOnly } from "@/components/staff/StaffOnly";
import { StaffChip, StaffChipMetaRow } from "@/components/staff/StaffChip";
import { getStaffOrderDetail, getStaffOrderRefundStatus, initiateOrderRefund } from "@/lib/staff-surfaces.functions";
import { replayHitpayCompletedWebhook } from "@/lib/hitpay-replay.functions";
import { useIsAdmin } from "@/lib/use-is-admin";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

function Inner({ orderId }: { orderId: string }) {
  const canIssueRefund = useIsAdmin() === true;
  const qc = useQueryClient();
  const fetchDetail = useServerFn(getStaffOrderDetail);
  const callRefund = useServerFn(initiateOrderRefund);
  const callReplay = useServerFn(replayHitpayCompletedWebhook);

  const { data } = useQuery({
    queryKey: ["staff-order-detail", orderId],
    queryFn: () => fetchDetail({ data: { orderId } }),
    staleTime: 30_000,
    retry: false,
  });

  const fetchRefundStatus = useServerFn(getStaffOrderRefundStatus);
  // Isolated query: a refund-ledger failure must never take down the chip.
  const { data: refundStatus } = useQuery({
    queryKey: ["staff-order-refund-status", orderId],
    queryFn: () => fetchRefundStatus({ data: { orderId } }),
    staleTime: 30_000,
    retry: false,
  });

  const [open, setOpen] = useState(false);
  const [refundOpen, setRefundOpen] = useState(false);
  const [reason, setReason] = useState("");

  const refundMut = useMutation({
    mutationFn: () => callRefund({ data: { orderId, reason } }),
    onSuccess: (result) => {
      if (result.status === "refunded") toast.success("Refund confirmed");
      else toast.warning("Refund outcome needs reconciliation; do not retry with a new key.");
      setRefundOpen(false);
      setReason("");
      qc.invalidateQueries({ queryKey: ["staff-order-detail", orderId] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Failed"),
  });

  const replayMut = useMutation({
    mutationFn: async () => callReplay({ data: { orderId } as any }),
    onSuccess: () => {
      toast.success("Webhook replayed");
      qc.invalidateQueries({ queryKey: ["staff-order-detail", orderId] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Failed"),
  });

  if (!data) return null;
  const order = (data as any).order;
  const events: any[] = (data as any).events ?? [];

  return (
    <StaffChip
      label="STAFF · Order"
      viewInAdminHref={`/admin/orders?focus=${orderId}`}
      auditTarget={{ table: "orders", id: orderId }}
      meta={
        <>
          <StaffChipMetaRow k="Status" v={order?.status ?? "—"} />
          <StaffChipMetaRow k="Provider ref" v={order?.provider_ref ?? "—"} />
          <StaffChipMetaRow
            k="Refund"
            v={
              refundStatus
                ? `${(refundStatus as any).state} — ${(refundStatus as any).message}`
                : "—"
            }
          />
          <StaffChipMetaRow k="HitPay events" v={String(events.length)} />
          <button
            onClick={() => setOpen((o) => !o)}
            className="mt-1 inline-flex items-center gap-1 text-[10px] uppercase tracking-wider text-gold hover:underline"
          >
            {open ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
            {open ? "Hide" : "Show"} event chain
          </button>
          {open && (
            <div className="mt-1 max-h-40 overflow-auto rounded-md border border-gold/20 bg-black/40 p-2 font-mono text-[10px] text-mist">
              {events.length === 0 ? (
                <div className="text-mist">No events recorded.</div>
              ) : (
                events.map((e) => (
                  <div key={e.id} className="border-b border-gold/10 py-1 last:border-0">
                    <div className="text-gold/80">
                      {e.event_type ?? e.type ?? "event"} ·{" "}
                      {new Date(e.created_at).toLocaleString()}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </>
      }
      actions={
        <>
          {canIssueRefund && <Dialog open={refundOpen} onOpenChange={setRefundOpen}>
            <DialogTrigger asChild>
              <button className="rounded-md border border-red-400/40 bg-red-500/10 px-2.5 py-1 text-[11px] font-medium text-red-200 hover:bg-red-500/20">
                Issue refund
              </button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Issue full refund</DialogTitle>
              </DialogHeader>
              <textarea
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Reason (required)"
                rows={3}
                className="w-full rounded-md border border-border bg-card/40 p-2 text-sm text-pearl"
              />
              <DialogFooter>
                <button
                  disabled={reason.trim().length < 3 || refundMut.isPending}
                  onClick={() => refundMut.mutate()}
                  className="rounded-md bg-red-500/80 px-3 py-1.5 text-[12px] font-semibold text-pearl disabled:opacity-50"
                >
                  Confirm
                </button>
              </DialogFooter>
            </DialogContent>
          </Dialog>}

          <button
            disabled={replayMut.isPending}
            onClick={() => replayMut.mutate()}
            className="rounded-md border border-gold/40 bg-gold/10 px-2.5 py-1 text-[11px] font-medium text-gold hover:bg-gold/20 disabled:opacity-50"
          >
            Replay webhook
          </button>
        </>
      }
    />
  );
}

export function StaffOrderChip({ orderId }: { orderId: string }) {
  return (
    <StaffOnly>
      <div className="px-4 pt-3">
        <Inner orderId={orderId} />
      </div>
    </StaffOnly>
  );
}
