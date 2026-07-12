/**
 * SessionDetailSkeleton — layout-mirroring placeholder for the session
 * detail page. Mirrors the real hero (gradient panel + chips + title +
 * host row), the meta rows, capacity bar, roster (circle + two text
 * lines × 4), and the primary CTA. Reuses <Shimmer /> for the tinted
 * wash — no per-row animation, no spinners. Honours prefers-reduced-
 * motion via <Shimmer />.
 */
import { Shimmer } from "@/components/ui/Shimmer";

function ShimmerBlock({ className, delay = 0 }: { className?: string; delay?: number }) {
  return (
    <div
      suppressHydrationWarning
      className={`relative overflow-hidden rounded-2xl bg-muted/60 ${className ?? ""}`}
    >
      <Shimmer delay={delay} tint={14} />
    </div>
  );
}

export function SessionDetailSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading session"
      data-session-detail-skeleton
      className="min-h-screen pb-32"
    >
      {/* Hero header — mirrors the gradient panel */}
      <div className="px-5 pt-6">
        <ShimmerBlock className="h-7 w-7 rounded-xl" />
        <div className="relative mt-5 overflow-hidden rounded-3xl border border-border bg-gradient-onyx p-5 shadow-elegant">
          <div className="flex flex-wrap gap-1.5">
            {[52, 44, 60, 40].map((w) => (
              <div
                key={w}
                suppressHydrationWarning
                className="h-5 rounded-full bg-muted/60"
                style={{ width: w }}
              />
            ))}
          </div>
          <ShimmerBlock className="mt-3 h-7 w-3/4 rounded-full" delay={0.05} />
          <ShimmerBlock className="mt-2 h-3 w-1/2 rounded-full" delay={0.1} />
          {/* host row */}
          <div className="mt-3 flex items-center gap-2.5 rounded-2xl border border-border/60 bg-background/30 px-3 py-2">
            <ShimmerBlock className="h-8 w-8 rounded-full" delay={0.12} />
            <div className="flex-1 space-y-1.5">
              <ShimmerBlock className="h-2.5 w-16 rounded-full" delay={0.14} />
              <ShimmerBlock className="h-3 w-32 rounded-full" delay={0.16} />
            </div>
          </div>
          {/* meta rows */}
          <div className="mt-5 space-y-3">
            {[0, 1, 2].map((i) => (
              <div key={i} suppressHydrationWarning className="flex items-center gap-3">
                <ShimmerBlock className="h-8 w-8 rounded-2xl" delay={0.18 + i * 0.04} />
                <ShimmerBlock className="h-3 w-2/3 rounded-full" delay={0.2 + i * 0.04} />
              </div>
            ))}
          </div>
          {/* capacity bar */}
          <ShimmerBlock className="mt-5 h-2 w-full rounded-full" delay={0.32} />
        </div>
      </div>

      {/* Roster section — pill layout mirrors ParticipantsSection (avatar 24 + name) at 375px */}
      <div className="mt-6 px-5">
        <div className="rounded-3xl border border-border bg-card/60 p-5 shadow-elegant">
          <ShimmerBlock className="mb-3 h-3 w-32 rounded-full" delay={0.28} />
          <div className="flex flex-wrap gap-2">
            {[72, 88, 64, 96, 76, 84, 68, 92].map((w, i) => (
              <div
                key={i}
                suppressHydrationWarning
                className="flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1.5"
              >
                <div suppressHydrationWarning className="h-6 w-6 rounded-full bg-muted/70" />
                <div
                  suppressHydrationWarning
                  className="h-2.5 rounded-full bg-muted/60"
                  style={{ width: w }}
                />
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Primary CTA */}
      <div className="mt-8 px-5">
        <ShimmerBlock className="h-12 w-full rounded-full" delay={0.42} />
      </div>
    </div>
  );
}
