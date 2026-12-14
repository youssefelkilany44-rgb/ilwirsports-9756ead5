import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  ShieldCheck,
  Check,
  X,
  ExternalLink,
  ZoomIn,
  AlertTriangle,
  Trophy,
  RefreshCw,
} from "lucide-react";
import {
  listManualReviewQueue,
  approveManualPayment,
  rejectManualPayment,
} from "@/lib/payments-flow.functions";
import { createSafeChannel } from "@/integrations/supabase/safe-channel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { AsyncButton } from "@/components/ui/async-button";
import {
  REJECTION_REASON_CODES,
  REJECTION_REASON_LABEL,
  REJECTION_REASON_SENTENCE,
  type RejectionReasonCode,
} from "@/lib/store/payment-rejection-reasons";

export interface ManualPaymentItem {
  id: string;
  order_id: string | null;
  user_id: string | null;
  provider: string;
  amount_cents: number;
  currency: string;
  provider_ref: string | null;
  status: string;
  created_at: string;
  receipt_ocr?: Record<string, unknown> | null;
  receipt_confidence: string | null;
  receipt_analyzed_at: string | null;
  receipt_status: string | null;
  receipt_url: string | null;
  member_tier: string;
  competition_binding: {
    kind: string;
    target_id: string;
    division_code: string | null;
  } | null;
  approve_confirm_token: string | null;
  reject_confirm_token: string | null;
  orders?: {
    id: string;
    status: string;
    member_tier_snapshot: string | null;
    payment_mode?: string | null;
    shipping_name: string | null;
    shipping_phone: string | null;
    shipping_address: string | null;
    shipping_city: string | null;
    shipping_postcode: string | null;
    shipping_country: string | null;
    total_cents: number;
    currency: string;
    notes: string | null;
    created_at: string;
    order_items?: Array<{
      id: string;
      quantity: number;
      product_title: string;
      variant_label: string | null;
      unit_price_cents: number;
    }>;
  } | null;
}

const REVIEW_QUEUE_QUERY_KEY = ["admin-manual-review-queue"] as const;

function formatCurrency(cents: number, currency = "MYR"): string {
  return new Intl.NumberFormat("en-MY", {
    style: "currency",
    currency,
  }).format(cents / 100);
}

export function ManualReviewQueue() {
  const qc = useQueryClient();
  const listQueue = useServerFn(listManualReviewQueue);
  const approvePayment = useServerFn(approveManualPayment);
  const rejectPayment = useServerFn(rejectManualPayment);

  const [zoomReceiptUrl, setZoomReceiptUrl] = useState<string | null>(null);
  const [approveItem, setApproveItem] = useState<ManualPaymentItem | null>(null);
  const [rejectItem, setRejectItem] = useState<ManualPaymentItem | null>(null);
  const [rejectNote, setRejectNote] = useState("");
  const [rejectReason, setRejectReason] = useState<RejectionReasonCode | "">("");
  const [rejectCustomerNote, setRejectCustomerNote] = useState("");

  const { data, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: REVIEW_QUEUE_QUERY_KEY,
    queryFn: async () => {
      const items = await listQueue();
      return (items ?? []) as ManualPaymentItem[];
    },
    refetchInterval: false,
    refetchOnReconnect: "always",
    refetchOnWindowFocus: "always",
  });

  useEffect(() => {
    const cleanup = createSafeChannel(
      "admin-manual-review-queue-sync",
      (ch) => {
        ch.on(
          "postgres_changes",
          { event: "*", schema: "public", table: "payments" },
          () => {
            void qc.invalidateQueries({ queryKey: REVIEW_QUEUE_QUERY_KEY });
          },
        ).on(
          "postgres_changes",
          { event: "*", schema: "public", table: "orders" },
          () => {
            void qc.invalidateQueries({ queryKey: REVIEW_QUEUE_QUERY_KEY });
          },
        );
      },
      (status) => {
        if (status === "SUBSCRIBED") {
          void qc.invalidateQueries({ queryKey: REVIEW_QUEUE_QUERY_KEY });
        }
      },
    );

    return cleanup;
  }, [qc]);

  const approveMutation = useMutation({
    mutationFn: async (item: ManualPaymentItem) => {
      if (!item.approve_confirm_token) {
        throw new Error("Missing approval authorization token. Refresh and try again.");
      }
      return approvePayment({
        data: {
          payment_id: item.id,
          confirm_token: item.approve_confirm_token,
        },
      });
    },
    onSuccess: (_result,item) => {
      toast.success(item.orders?.payment_mode==="sandbox"?"Sandbox payment approved — no real fulfilment.":"Payment approved and order recorded.");
      setApproveItem(null);
      void qc.invalidateQueries({ queryKey: REVIEW_QUEUE_QUERY_KEY });
      void qc.invalidateQueries({ queryKey: ["admin-payments-stream"] });
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Approval failed");
    },
  });

  const rejectMutation = useMutation({
    mutationFn: async ({
      item,
      note,
      reasonCode,
      customerNote,
    }: {
      item: ManualPaymentItem;
      note: string;
      reasonCode: RejectionReasonCode;
      customerNote: string | null;
    }) => {
      if (!item.reject_confirm_token) {
        throw new Error("Missing rejection authorization token. Refresh and try again.");
      }
      return rejectPayment({
        data: {
          payment_id: item.id,
          note,
          confirm_token: item.reject_confirm_token,
          reason_code: reasonCode,
          ...(customerNote ? { customer_note: customerNote } : {}),
        },
      });
    },
    onSuccess: () => {
      toast.success("Payment rejected with customer notice");
      setRejectItem(null);
      setRejectNote("");
      setRejectReason("");
      setRejectCustomerNote("");
      void qc.invalidateQueries({ queryKey: REVIEW_QUEUE_QUERY_KEY });
      void qc.invalidateQueries({ queryKey: ["admin-payments-stream"] });
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Rejection failed");
    },
  });

  const handleConfirmApprove = async () => {
    if (!approveItem) return;
    await approveMutation.mutateAsync(approveItem);
  };

  const handleOpenReject = (item: ManualPaymentItem) => {
    setRejectItem(item);
    setRejectNote("");
    setRejectReason("");
    setRejectCustomerNote("");
  };

  const handleConfirmReject = async () => {
    if (!rejectItem) return;
    if (rejectNote.trim().length < 5) {
      const msg = "Rejection note must be at least 5 characters long";
      toast.error(msg);
      throw new Error(msg);
    }
    if (!rejectReason) {
      const msg = "Pick the reason the customer will read";
      toast.error(msg);
      throw new Error(msg);
    }
    await rejectMutation.mutateAsync({
      item: rejectItem,
      note: rejectNote.trim(),
      reasonCode: rejectReason,
      customerNote: rejectCustomerNote.trim() || null,
    });
  };

  const items = data ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-display text-2xl font-bold tracking-tight text-foreground">
              Pending Manual Receipts
            </h2>
            <span className="inline-flex items-center rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 font-mono text-xs font-semibold text-amber-300">
              {items.length} Awaiting Review
            </span>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Prioritized by athlete honour tier (Elite &rarr; Pro &rarr; Standard &rarr; Oldest).
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={() => refetch()}
          disabled={isFetching}
          className="min-h-11 gap-1.5 self-start px-3 text-xs sm:self-auto"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${isFetching ? "animate-spin motion-reduce:animate-none" : ""}`}
          />
          <span>Refresh Queue</span>
        </Button>
      </div>

      {isLoading ? (
        <div className="rounded-2xl border border-border bg-card p-12 text-center text-xs text-muted-foreground">
          Loading manual review queue…
        </div>
      ) : isError ? (
        <div
          role="alert"
          className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-6 text-center text-xs text-rose-300"
        >
          <p className="font-semibold">Review queue could not be loaded.</p>
          <Button variant="outline" size="sm" onClick={() => refetch()} className="mt-3 min-h-11">
            Retry
          </Button>
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border/80 bg-card p-12 text-center">
          <ShieldCheck className="mx-auto h-10 w-10 text-emerald-400/80" />
          <h3 className="mt-3 font-display text-base font-bold text-foreground">All Clear</h3>
          <p className="mt-1 text-xs text-muted-foreground">
            No DuitNow or WhatsApp receipts currently waiting for manual staff approval.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {items.map((item) => {
            const o = item.orders;
            const isElite = item.member_tier === "elite";
            const isPro = item.member_tier === "pro";
            const isLeague = Boolean(item.competition_binding);
            const ocrAmount =
              item.receipt_ocr && typeof item.receipt_ocr.amount_cents === "number"
                ? item.receipt_ocr.amount_cents
                : item.receipt_ocr && typeof item.receipt_ocr.amount_cents === "string"
                  ? Number(item.receipt_ocr.amount_cents)
                  : null;
            const ocrTxnId =
              item.receipt_ocr && typeof item.receipt_ocr.txn_id === "string"
                ? item.receipt_ocr.txn_id
                : null;

            return (
              <div
                key={item.id}
                className="relative overflow-hidden rounded-2xl border border-border/80 bg-card p-5 shadow-sm transition-all hover:border-border"
              >
                {/* Elite/Pro Gold Accent Bar */}
                {isElite && (
                  <div className="absolute left-0 top-0 h-full w-1.5 bg-gradient-to-b from-amber-400 via-yellow-400 to-amber-600 shadow-[0_0_8px_rgba(245,158,11,0.5)]" />
                )}
                {isPro && !isElite && (
                  <div className="absolute left-0 top-0 h-full w-1 bg-amber-500/80" />
                )}

                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  {/* Left Column: Order & Customer Details */}
                  <div className="min-w-0 flex-1 space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-muted-foreground">
                        Order #{o?.id ? o.id.slice(0, 8) : item.order_id?.slice(0, 8) ?? "N/A"}
                      </span>

                      {isElite && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/50 bg-gradient-to-r from-amber-500/20 via-yellow-500/30 to-amber-500/20 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-amber-300 shadow-[0_0_12px_rgba(245,158,11,0.25)]">
                          Elite Member
                        </span>
                      )}
                      {isPro && !isElite && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/10 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-amber-400">
                          Pro Member
                        </span>
                      )}

                      {isLeague && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-400">
                          <Trophy className="h-3 w-3" />
                          League Entry ({item.competition_binding?.kind.replace(/_/g, " ")})
                        </span>
                      )}

                      <span className="font-mono text-[11px] text-muted-foreground">
                        {new Date(item.created_at).toLocaleString("en-MY", {
                          dateStyle: "medium",
                          timeStyle: "short",
                        })}
                      </span>
                    </div>

                    <div>
                      <p className="font-display text-base font-bold text-foreground">
                        {o?.shipping_name || "Customer"}
                      </p>
                      {o?.shipping_phone && (
                        <p className="text-xs text-muted-foreground">{o.shipping_phone}</p>
                      )}
                      {o?.shipping_address && (
                        <p className="text-[11px] text-muted-foreground">
                          {o.shipping_address}, {o.shipping_postcode} {o.shipping_city},{" "}
                          {o.shipping_country}
                        </p>
                      )}
                    </div>

                    <div className="flex items-baseline gap-2">
                      <span className="font-mono text-xl font-bold tabular-nums text-foreground">
                        {formatCurrency(item.amount_cents, item.currency)}
                      </span>
                      <span className="text-[11px] font-semibold uppercase text-muted-foreground">
                        Via {item.provider} {item.orders?.payment_mode === "sandbox" ? "· Sandbox" : item.orders?.payment_mode === "live" ? "· Live" : ""}
                      </span>
                    </div>

                    {/* OCR Analysis Strip */}
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {item.receipt_confidence && (
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ring-1 ${
                            item.receipt_confidence === "high_confidence"
                              ? "bg-emerald-500/15 text-emerald-200 ring-emerald-400/40"
                              : item.receipt_confidence === "mismatch"
                                ? "bg-rose-500/15 text-rose-200 ring-rose-400/40"
                                : "bg-amber-500/15 text-amber-200 ring-amber-400/40"
                          }`}
                        >
                          OCR {item.receipt_confidence.replace(/_/g, " ")}
                        </span>
                      )}

                      {ocrAmount != null && !Number.isNaN(ocrAmount) && (
                        <span className="font-mono text-[11px] text-muted-foreground">
                          Receipt reads {formatCurrency(ocrAmount, item.currency)}
                          {ocrTxnId ? ` · Ref: ${ocrTxnId}` : ""}
                        </span>
                      )}
                    </div>

                    {o?.order_items && o.order_items.length > 0 && (
                      <div className="rounded-xl border border-white/[0.04] bg-surface-2 p-3 text-xs">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                          Order Items
                        </span>
                        <ul className="mt-1 space-y-1">
                          {o.order_items.map((it) => (
                            <li
                              key={it.id}
                              className="flex items-center justify-between text-muted-foreground"
                            >
                              <span>
                                {it.quantity} &times; {it.product_title}
                                {it.variant_label ? ` (${it.variant_label})` : ""}
                              </span>
                              <span className="font-mono text-foreground">
                                {formatCurrency(it.unit_price_cents * it.quantity, item.currency)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>

                  {/* Right Column: Receipt Image Thumbnail */}
                  {item.receipt_url && (
                    <div className="shrink-0 self-center sm:self-start">
                      <button
                        type="button"
                        aria-label="Zoom receipt image"
                        onClick={() => setZoomReceiptUrl(item.receipt_url)}
                        className="group relative block cursor-pointer overflow-hidden rounded-xl border border-border/80 bg-black/40 shadow-sm transition-all hover:border-emerald-500/50"
                      >
                        <img
                          src={item.receipt_url}
                          alt="Receipt thumbnail"
                          className="h-36 w-32 object-cover transition-transform duration-200 group-hover:scale-105"
                        />
                        <div className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 transition-opacity group-hover:opacity-100">
                          <span className="inline-flex items-center gap-1 rounded bg-black/80 px-2 py-1 text-[10px] font-semibold text-white">
                            <ZoomIn className="h-3 w-3" /> Zoom
                          </span>
                        </div>
                      </button>
                      <a
                        href={item.receipt_url}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-1.5 flex min-h-9 items-center justify-center gap-1 text-[11px] text-emerald-400 underline-offset-4 hover:underline"
                      >
                        <span>Open Full</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  )}
                </div>

                {/* Actions Footer */}
                <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-border/50 pt-4">
                  <Button
                    size="sm"
                    onClick={() => setApproveItem(item)}
                    disabled={approveMutation.isPending && approveMutation.variables?.id === item.id}
                    className="min-h-11 bg-emerald-600/90 px-4 text-xs font-semibold text-white shadow-sm hover:bg-emerald-600"
                  >
                    <Check className="mr-1.5 h-4 w-4" />
                    Approve &amp; Fulfil
                  </Button>

                  <Button
                    variant="destructive"
                    size="sm"
                    onClick={() => handleOpenReject(item)}
                    disabled={rejectMutation.isPending}
                    className="min-h-11 px-4 text-xs font-semibold"
                  >
                    <X className="mr-1.5 h-4 w-4" />
                    Reject with Note
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Approve & Fulfil Confirmation Dialog */}
      <Dialog
        open={Boolean(approveItem)}
        onOpenChange={(open) => {
          if (!open) setApproveItem(null);
        }}
      >
        <DialogContent className="max-w-md border-border bg-[#11151D] text-foreground">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-bold text-emerald-400">
              <ShieldCheck className="h-4 w-4" />
              <span>Confirm Receipt Approval</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              {approveItem
                ? approveItem.orders?.payment_mode==="sandbox" ? "Approve this Sandbox test payment? No real stock, delivery or entitlement will be affected." : `Mark ${formatCurrency(approveItem.amount_cents, approveItem.currency)} (${approveItem.provider.toUpperCase()}) for Order #${approveItem.order_id?.slice(0, 8) ?? "N/A"} as PAID and immediately trigger fulfilment / entitlements?`
                : "Approve manual payment and fulfil order?"}
            </DialogDescription>
          </DialogHeader>

          <DialogFooter className="mt-4 flex flex-row justify-end gap-2">
            <Button
              variant="outline"
              size="sm"
              className="min-h-11 px-4"
              onClick={() => setApproveItem(null)}
            >
              Cancel
            </Button>
            <AsyncButton
              size="sm"
              onClick={handleConfirmApprove}
              loading={approveMutation.isPending}
              className="min-h-11 bg-emerald-600/90 px-4 text-xs font-semibold text-white hover:bg-emerald-600"
            >
              <Check className="mr-1.5 h-4 w-4" />
              Approve &amp; Fulfil
            </AsyncButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Lightbox Receipt Zoom Dialog */}
      <Dialog
        open={Boolean(zoomReceiptUrl)}
        onOpenChange={(open) => !open && setZoomReceiptUrl(null)}
      >
        <DialogContent className="max-w-2xl border-border bg-[#0B0E14] p-3 text-foreground">
          <DialogHeader>
            <DialogTitle className="text-sm font-semibold">Payment Receipt Inspection</DialogTitle>
          </DialogHeader>
          {zoomReceiptUrl && (
            <div className="mt-2 flex max-h-[75vh] items-center justify-center overflow-auto rounded-xl bg-black/80 p-2">
              <img
                src={zoomReceiptUrl}
                alt="Receipt Inspection"
                className="max-h-[70vh] w-auto rounded object-contain"
              />
            </div>
          )}
          <DialogFooter className="mt-2 flex justify-between sm:justify-between">
            {zoomReceiptUrl && (
              <a
                href={zoomReceiptUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-11 items-center gap-1 text-xs text-emerald-400 hover:underline"
              >
                <span>Open original in new window</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
            <Button
              size="sm"
              variant="outline"
              className="min-h-11 px-4"
              onClick={() => setZoomReceiptUrl(null)}
            >
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Reject With Note Dialog */}
      <Dialog
        open={Boolean(rejectItem)}
        onOpenChange={(open) => {
          if (!open) {
            setRejectItem(null);
            setRejectNote("");
          }
        }}
      >
        <DialogContent className="max-w-md border-border bg-[#11151D] text-foreground">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-bold text-rose-400">
              <AlertTriangle className="h-4 w-4" />
              <span>Reject Manual Payment</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              The internal note is recorded in the audit log and stays internal. The customer sees
              the reason below, plus your optional line, on their order.
            </DialogDescription>
          </DialogHeader>

          <div className="mt-3 space-y-3">
            <div>
              <Label htmlFor="rej-reason" className="text-xs font-semibold text-foreground">
                Reason the customer reads
              </Label>
              <select
                id="rej-reason"
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value as RejectionReasonCode | "")}
                className="mt-1.5 min-h-11 w-full rounded-md border border-input bg-background px-3 text-xs"
              >
                <option value="">Choose a reason…</option>
                {REJECTION_REASON_CODES.map((code) => (
                  <option key={code} value={code}>
                    {REJECTION_REASON_LABEL[code]} — “{REJECTION_REASON_SENTENCE[code]}”
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label htmlFor="rej-customer-note" className="text-xs font-semibold text-foreground">
                Optional line for the customer (max 280)
              </Label>
              <Input
                id="rej-customer-note"
                value={rejectCustomerNote}
                onChange={(e) => setRejectCustomerNote(e.target.value.slice(0, 280))}
                placeholder="e.g. Please upload the bank transfer screenshot with the reference visible"
                className="mt-1.5 min-h-11 text-xs"
              />
              <p className="mt-1 text-[11px] text-muted-foreground">
                The customer reads this. Characters: {rejectCustomerNote.trim().length} / 280
              </p>
            </div>
            <div>
              <Label htmlFor="rej-note" className="text-xs font-semibold text-foreground">
                Internal note (minimum 5 characters, not shown to the customer)
              </Label>
              <Input
                id="rej-note"
                value={rejectNote}
                onChange={(e) => setRejectNote(e.target.value)}
                placeholder="e.g. Transaction reference not found on bank statement"
                className="mt-1.5 min-h-11 text-xs"
              />
              <p className="mt-1 text-[11px] text-muted-foreground">
                Characters: {rejectNote.trim().length} / 5 required
              </p>
            </div>
          </div>

          <DialogFooter className="mt-4 flex flex-row justify-end gap-2">
            <Button
              variant="outline"
              size="sm"
              className="min-h-11 px-4"
              onClick={() => {
                setRejectItem(null);
                setRejectNote("");
              }}
            >
              Cancel
            </Button>
            <AsyncButton
              variant="destructive"
              size="sm"
              className="min-h-11 px-4"
              onClick={handleConfirmReject}
              loading={rejectMutation.isPending}
              disabled={rejectNote.trim().length < 5 || !rejectReason}
            >
              Confirm Rejection
            </AsyncButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
