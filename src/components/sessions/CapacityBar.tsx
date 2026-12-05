import { useI18n } from "@/lib/i18n";

export function CapacityBar({ taken, total }: { taken: number | null; total: number }) {
  const { t } = useI18n();
  if (taken === null) return <p className="text-xs text-mist" role="status">{t("cap.unavailable")}</p>;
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
          {t("cap.active", { taken, total })}
        </span>
        <span className={full ? "text-gold" : "text-emerald-glow"}>
          {full ? t("cap.full") : t("cap.left", { n: total - taken })}
        </span>
      </div>
    </div>
  );
}
