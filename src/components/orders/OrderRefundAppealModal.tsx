/**
 * R166 — In-app Customer & Guest Return / Refund Appeal Modal.
 *
 * Submits a structured appeal (`orders.status -> 'refund_requested'`) for
 * admin review inside `/admin/orders`. Never executes HitPay refunds directly.
 */
import { useState } from "react";
import { createPortal } from "react-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Receipt, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { submitStoreRefundAppeal } from "@/lib/store-refund-appeal.functions";
import { useI18n } from "@/lib/i18n";

const REASONS = [
  { value: "damaged", labelKey: "ord.appeal.reason.damaged" },
  { value: "wrong_item", labelKey: "ord.appeal.reason.wrongItem" },
  { value: "wrong_size", labelKey: "ord.appeal.reason.wrongSize" },
  { value: "not_received", labelKey: "ord.appeal.reason.notReceived" },
  { value: "billing_duplicate", labelKey: "ord.appeal.reason.duplicate" },
  { value: "other", labelKey: "ord.appeal.reason.other" },
] as const;

export function OrderRefundAppealModal({
  open,
  onClose,
  orderId,
  orderRef,
  guestToken,
  onSubmitted,
}: {
  open: boolean;
  onClose: () => void;
  orderId: string;
  orderRef: string;
  guestToken?: string | null;
  onSubmitted?: () => void;
}) {
  const { t } = useI18n();
  const submitFn = useServerFn(submitStoreRefundAppeal);
  const qc = useQueryClient();
  const [reason, setReason] = useState<(typeof REASONS)[number]["value"]>("damaged");
  const [details, setDetails] = useState("");

  const mutation = useMutation({
    mutationFn: () =>
      submitFn({
        data: {
          order_id: orderId,
          guest_token: guestToken ?? null,
          reason_category: reason,
          details: details.trim(),
        },
      }),
    onSuccess: () => {
      toast.success(t("ord.appeal.success"));
      qc.invalidateQueries({ queryKey: ["my-orders"] });
      qc.invalidateQueries({ queryKey: ["guest-receipt", orderId] });
      onSubmitted?.();
      onClose();
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : t("ord.appeal.error"));
    },
  });

  if (!open || typeof document === "undefined") return null;
  const cleanRef = orderRef.replace(/^#+/, "");

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="refund-appeal-title"
      data-testid="refund-appeal-modal"
    >
      <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-border bg-card p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <Receipt className="h-4 w-4 text-emerald-400" />
            <h2 id="refund-appeal-title" className="font-display text-base font-semibold text-foreground">
              Request Return / Refund — #{cleanRef}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("ord.appeal.closeAria")}
            className="rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
          Your request goes directly to our store team for review. Physical items follow our return
          policy; redeemed digital downloads, XP boosts, and competition entries are non-refundable
          except for duplicate billing errors.
        </p>

        <div className="mt-4 space-y-3">
          <div>
            <Label htmlFor="appeal-reason" className="text-xs">
              Reason
            </Label>
            <select
              id="appeal-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value as any)}
              className="mt-1.5 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
            >
              {REASONS.map((r) => (
                <option key={r.value} value={r.value}>
                  {t(r.labelKey)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <Label htmlFor="appeal-details" className="text-xs">
              Details
            </Label>
            <textarea
              id="appeal-details"
              rows={3}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder={t("ord.appeal.placeholder")}
              className="mt-1.5 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
            />
          </div>
        </div>

        <div className="mt-5 flex items-center justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={mutation.isPending}>
            Cancel
          </Button>
          <Button
            type="button"
            disabled={mutation.isPending || details.trim().length < 5}
            onClick={() => mutation.mutate()}
          >
            {mutation.isPending ? t("ord.appeal.submitting") : t("ord.appeal.submit")}
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
