import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { retryOrderCompetitionFulfilment } from "@/lib/payments-flow.functions";

type Preview = {
  confirm_token: string | null;
  summary: { eligible: boolean; reason: string; status: string; binding_kind: string | null };
};

/** A preview is required for every retry; the server remains the authority. */
export function OrderFulfilmentRecovery({ orderId }: { orderId: string }) {
  const retry = useServerFn(retryOrderCompetitionFulfilment);
  const qc = useQueryClient();
  const [reason, setReason] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [completed, setCompleted] = useState<{ fulfilled: boolean; skipped: boolean } | null>(null);
  const inFlight = useRef(false);
  const action = useMutation({
    mutationFn: (confirmToken?: string) =>
      retry({
        data: {
          order_id: orderId,
          reason: reason.trim(),
          ...(confirmToken ? { confirm_token: confirmToken } : {}),
        },
      }),
    onSuccess: (result) => {
      if (result.phase === "preview") {
        setPreview({ confirm_token: result.confirm_token, summary: result.summary });
      } else {
        setPreview(null);
        setCompleted({ fulfilled: result.fulfilled, skipped: result.skipped });
        void qc.invalidateQueries({ queryKey: ["admin-order-detail", orderId] });
      }
    },
    onError: () => setPreview(null),
  });
  const run = async (token?: string) => {
    if (inFlight.current) return;
    inFlight.current = true;
    try {
      await action.mutateAsync(token);
    } catch {
      toast.error("Could not check or retry fulfilment. Check the order, then run a new check.");
    } finally {
      inFlight.current = false;
    }
  };

  return (
    <section
      aria-label="Competition fulfilment recovery"
      className="space-y-3 rounded-xl border border-amber-500/30 bg-card p-3"
    >
      <div>
        <p className="text-xs font-semibold text-foreground">Competition fulfilment</p>
        <p className="mt-1 text-xs text-muted-foreground">
          Check whether this paid order needs a fulfilment retry. This does not charge the customer.
        </p>
      </div>
      <label
        htmlFor={`fulfilment-reason-${orderId}`}
        className="block text-xs text-muted-foreground"
      >
        Reason for checking or retrying
      </label>
      <textarea
        id={`fulfilment-reason-${orderId}`}
        value={reason}
        maxLength={500}
        disabled={action.isPending}
        onChange={(event) => {
          setReason(event.target.value);
          setPreview(null);
          setCompleted(null);
          action.reset();
        }}
        rows={2}
        className="w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
        aria-describedby={`fulfilment-help-${orderId}`}
      />
      <p id={`fulfilment-help-${orderId}`} className="text-xs text-muted-foreground">
        Enter at least 8 characters. A fresh check is required after changing the reason.
      </p>
      {action.isError && (
        <p role="alert" className="text-xs text-amber-200">
          The check or retry could not be completed. Check the order and your connection, then run a
          new check.
        </p>
      )}
      {preview && (
        <div
          role="status"
          className="space-y-1 rounded-lg border border-border p-3 text-xs text-muted-foreground"
        >
          <p className="font-semibold text-foreground">
            {preview.summary.eligible ? "Eligible for retry" : "No retry available"}
          </p>
          <p>{preview.summary.reason}</p>
          <p>
            Status: {preview.summary.status}
            {preview.summary.binding_kind ? ` · ${preview.summary.binding_kind}` : ""}
          </p>
        </div>
      )}
      {completed && (
        <p role="status" className="text-xs text-emerald-300">
          {completed.fulfilled
            ? "Fulfilment completed."
            : completed.skipped
              ? "No fulfilment action was needed."
              : "The retry completed without confirming fulfilment. Check the order before trying again."}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={reason.trim().length < 8 || action.isPending}
          onClick={() => {
            setPreview(null);
            setCompleted(null);
            void run();
          }}
          className="min-h-11 rounded-lg border border-amber-400/40 px-3 text-xs font-semibold text-amber-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-300 disabled:opacity-40"
        >
          {action.isPending ? (action.variables ? "Retrying…" : "Checking…") : "Check fulfilment"}
        </button>
        {preview?.summary.eligible && preview.confirm_token && (
          <button
            type="button"
            disabled={action.isPending}
            onClick={() => void run(preview.confirm_token!)}
            className="min-h-11 rounded-lg bg-emerald-500/20 px-3 text-xs font-semibold text-emerald-200 ring-1 ring-emerald-400/30 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300 disabled:opacity-40"
          >
            Confirm fulfilment retry
          </button>
        )}
      </div>
    </section>
  );
}
