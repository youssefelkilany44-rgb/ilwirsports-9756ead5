import { toast } from "sonner";
import { copyTextWithFallback } from "@/lib/clipboard";

/**
 * Copies a tracking number. Shown when the order has no safe courier link to
 * send the customer to, so the number is still one tap away from the courier's
 * own site. A failed copy says so; it never fails silently.
 */
export function TrackingNumberCopy({ value, orderRef }: { value: string; orderRef: string }) {
  return (
    <button
      type="button"
      aria-label={`Copy tracking number ${value} for order ${orderRef}`}
      onClick={async () => {
        const copied = await copyTextWithFallback(value);
        if (copied) toast.success("Tracking number copied");
        else toast.error("Could not copy. Select the number and copy it by hand.");
      }}
      className="ml-auto inline-flex min-h-11 items-center gap-1 rounded-full border border-border px-3 text-[10px] font-bold uppercase tracking-[0.18em] text-pearl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
    >
      Copy
    </button>
  );
}
