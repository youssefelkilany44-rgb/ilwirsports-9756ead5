import { cn } from "@/lib/utils";

export function Spinner({ className }: { className?: string }) {
  return (
    <div
      role="status"
      aria-label="Loading"
      className={cn(
        "h-6 w-6 animate-spin rounded-full border-2 border-emerald-core/20 border-t-emerald-glow",
        className,
      )}
    />
  );
}

export function FullPageLoader({ label = "Loading" }: { label?: string }) {
  return (
    <div className="grid min-h-[60vh] place-items-center">
      <div className="flex flex-col items-center gap-3">
        <Spinner className="h-8 w-8" />
        <p className="text-[10px] uppercase tracking-[0.3em] text-mist">{label}</p>
      </div>
    </div>
  );
}

export function CardSkeleton() {
  return (
    <div className="space-y-3 rounded-2xl border border-border bg-card p-4">
      <div className="h-4 w-1/3 animate-pulse rounded bg-graphite" />
      <div className="h-3 w-2/3 animate-pulse rounded bg-graphite" />
      <div className="h-24 w-full animate-pulse rounded-xl bg-graphite" />
    </div>
  );
}
