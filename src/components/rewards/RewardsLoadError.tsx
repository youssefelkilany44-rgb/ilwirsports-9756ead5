import { AlertTriangle } from "lucide-react";

/**
 * Spec 026 T072 — a failed rewards read is stated, not hidden.
 *
 * Keeping the last numbers on screen is the right behaviour; letting them look
 * current is not. `stale` is the difference between the two honest sentences.
 */
export function RewardsLoadError({ stale, onRetry }: { stale: boolean; onRetry: () => void }) {
  return (
    <div
      role="alert"
      className="mt-3 flex flex-wrap items-center gap-3 rounded-2xl border border-amber-300/30 bg-amber-300/5 px-4 py-3 text-sm text-mist"
    >
      <AlertTriangle className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
      <span>
        {stale
          ? "Couldn't refresh your rewards. Showing the last numbers we loaded."
          : "Couldn't load your rewards."}
      </span>
      <button
        type="button"
        onClick={onRetry}
        className="ml-auto inline-flex min-h-11 items-center rounded-full border border-border px-4 text-xs font-semibold text-pearl"
      >
        Try again
      </button>
    </div>
  );
}
