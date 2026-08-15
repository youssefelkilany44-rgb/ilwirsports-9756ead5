/**
 * ReputationRadarError — empty / error state for the Reputation block.
 *
 * Shown when the canonical reputation compute fails or returns no data so
 * the UI never silently renders a blank space or partial/zero axes. Mirrors
 * the outer card chrome of ReputationRadarHero so the layout stays stable
 * if the user retries and the real radar swaps back in.
 */
import { AlertTriangle, RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";

export function ReputationRadarError({
  className,
  title = "Reputation unavailable",
  description = "We couldn't load this player's reputation right now.",
  onRetry,
}: {
  className?: string;
  title?: string;
  description?: string;
  onRetry?: () => void;
}) {
  const { t } = useI18n();
  return (
    <div
      role="alert"
      aria-live="polite"
      className={cn(
        "relative isolate overflow-hidden rounded-3xl border border-rose-500/30 p-5 text-center",
        className,
      )}
      style={{
        background:
          "radial-gradient(120% 70% at 50% 0%, oklch(0.55 0.18 25 / 0.10), transparent 60%)," +
          "linear-gradient(160deg, oklch(0.13 0.02 160 / 0.92) 0%, oklch(0.08 0.005 160 / 0.92) 100%)",
      }}
    >
      <div className="mx-auto mb-2 grid h-10 w-10 place-items-center rounded-2xl bg-rose-500/10 text-rose-400">
        <AlertTriangle className="h-5 w-5" aria-hidden />
      </div>
      <p className="font-display text-sm font-bold text-pearl">{title}</p>
      <p className="mt-1 text-[12px] text-mist">{description}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-emerald-glow/40 bg-emerald-core/10 px-3 py-1.5 font-display text-[11px] font-bold uppercase tracking-[0.2em] text-emerald-glow focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow/60"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden /> {t("profile.radar.tryAgain")}
        </button>
      )}
    </div>
  );
}
