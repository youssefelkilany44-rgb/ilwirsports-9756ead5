import { toast } from "sonner";
import { copyTextWithFallback } from "@/lib/clipboard";

/**
 * Standard error toast for any profile/plan serverFn failure. Surfaces the
 * server-provided message and correlationId/failedStep, and exposes a
 * "Copy ref" control so the ref can be pasted into support/debug.
 */
export function showServerFnErrorToast(opts: {
  title: string;
  error?: string | null;
  correlationId?: string | null;
  failedStep?: string | null;
  onRetry?: () => void;
}) {
  const { title, error, correlationId: cid, failedStep: step, onRetry } = opts;
  const msg = error ?? "Something went wrong";
  const refTag = cid ? `${cid}${step ? `@${step}` : ""}` : null;

  toast.error(title, {
    description: refTag ? `${msg} (ref: ${refTag})` : msg,
    action: onRetry ? { label: "Retry", onClick: onRetry } : undefined,
    cancel: refTag
      ? {
          label: "Copy ref",
          onClick: async () => {
            const ok = await copyTextWithFallback(refTag);
            if (ok) toast.success("Reference copied");
            else toast.error("Copy failed");
          },
        }
      : undefined,
  });
}
