export function CapacityBar({ taken, total }: { taken: number | null; total: number }) {
  if (taken === null) return <p className="text-xs text-mist" role="status">Capacity unavailable</p>;
  const pct = Math.min(100, (taken / Math.max(1, total)) * 100);
  const full = taken >= total;
  return (
    <div className="space-y-1">
      <div className="h-1.5 overflow-hidden rounded-full bg-muted">
        <div
          className={
            "h-full rounded-full transition-all " + (full ? "bg-gold" : "bg-gradient-emerald")
          }
          style={{ width: `${pct}%` }}
        />
      </div>
      <div className="flex justify-between text-[10px] uppercase tracking-[0.2em] text-mist">
        <span>
          Active roster · {taken}/{total}
        </span>
        <span className={full ? "text-gold" : "text-emerald-glow"}>
          {full ? "Full · waitlist" : `${total - taken} spots left`}
        </span>
      </div>
    </div>
  );
}
