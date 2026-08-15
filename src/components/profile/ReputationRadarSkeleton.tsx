/**
 * ReputationRadarSkeleton — premium loading state for the Reputation block.
 *
 * Shown while the canonical reputation compute is loading so the UI never
 * flashes partial radar polygons, mismatched OVR numbers, or axis pills with
 * stale data. Mirrors the layout of `ReputationRadarHero` (radar + OVR +
 * 6-axis pill grid) so the page does not shift on swap-in.
 *
 * Static-premium: a single `<Shimmer/>` tint, no per-axis Framer animations.
 */
import { Shimmer } from "@/components/ui/Shimmer";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";

export function ReputationRadarSkeleton({ className }: { className?: string }) {
  const { t } = useI18n();
  return (
    <div
      aria-busy="true"
      aria-live="polite"
      aria-label={t("profile.radar.loading")}
      className={cn(
        "relative isolate overflow-hidden rounded-3xl border border-gold/25 p-4 sm:p-6",
        className,
      )}
      style={{
        background:
          "radial-gradient(120% 70% at 50% 0%, oklch(0.78 0.17 156 / 0.10), transparent 60%)," +
          "linear-gradient(160deg, oklch(0.13 0.02 160 / 0.92) 0%, oklch(0.08 0.005 160 / 0.92) 100%)",
      }}
    >
      <Shimmer />
      <div className="mb-3 flex items-center justify-between gap-3">
        <div className="h-3 w-24 rounded-full bg-white/10" />
        <div className="h-3 w-20 rounded-full bg-white/5" />
      </div>

      <div className="grid items-center gap-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-8">
        <div className="grid place-items-center">
          <div className="relative grid h-[244px] w-[244px] place-items-center">
            <div className="h-full w-full rounded-full border border-white/10 bg-white/[0.03]" />
            <div className="absolute h-[70%] w-[70%] rounded-full border border-white/10" />
            <div className="absolute h-[40%] w-[40%] rounded-full border border-white/10" />
          </div>
        </div>
        <div className="flex flex-col items-center sm:items-end">
          <div className="h-3 w-10 rounded-full bg-white/10" />
          <div className="mt-2 h-[64px] w-[110px] rounded-2xl bg-white/[0.06] sm:h-[80px] sm:w-[140px]" />
          <div className="mt-2 h-5 w-20 rounded-full bg-white/10" />
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div
            key={i}
            className="flex h-[58px] items-center justify-between rounded-xl border border-border bg-card/40 px-3"
          >
            <div className="space-y-1.5">
              <div className="h-2 w-8 rounded-full bg-white/10" />
              <div className="h-3 w-16 rounded-full bg-white/10" />
            </div>
            <div className="h-6 w-8 rounded-md bg-white/10" />
          </div>
        ))}
      </div>

      <div className="mt-3 h-4 w-2/3 mx-auto rounded-full bg-white/5" />
    </div>
  );
}
