/**
 * PremiumSessionSkeleton — shimmer-loading placeholder that mirrors the
 * shape of a real PremiumSessionCard so the page feels stable while
 * sessions are being fetched. Honours prefers-reduced-motion via the
 * shared <Shimmer /> component.
 */
import { Shimmer } from "@/components/ui/Shimmer";
import { useI18n } from "@/lib/i18n";

export function PremiumSessionSkeleton({ delay = 0 }: { delay?: number }) {
  const { t } = useI18n();
  return (
    <div
      role="status"
      aria-label={t("sessions.results.loadingOne")}
      className="relative overflow-hidden rounded-[var(--radius-card)] border border-border bg-card p-4 shadow-depth-1"
    >
      <Shimmer delay={delay} tint={14} />
      <div className="flex items-start gap-3">
        <div
          className="h-12 w-12 shrink-0 rounded-2xl bg-muted/70"
          style={{ boxShadow: "inset 0 0 0 1px var(--hairline-strong, var(--border))" }}
        />
        <div className="min-w-0 flex-1 space-y-2">
          <div className="h-3.5 w-3/4 rounded-full bg-muted/80" />
          <div className="h-2.5 w-1/2 rounded-full bg-muted/60" />
        </div>
        <div className="flex flex-col items-end gap-1">
          <div className="h-3 w-10 rounded-full bg-muted/70" />
          <div className="h-3 w-12 rounded-full bg-muted/60" />
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {[44, 56, 64, 40].map((w) => (
          <div key={w} className="h-4 rounded-full bg-muted/60" style={{ width: w }} />
        ))}
      </div>
      <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-muted/60">
        <div
          className="h-full w-1/2 rounded-full"
          style={{ background: "linear-gradient(90deg, var(--emerald-core), var(--emerald-glow))" }}
        />
      </div>
      <div className="mt-4 h-11 w-full rounded-full bg-muted/70" />
    </div>
  );
}
