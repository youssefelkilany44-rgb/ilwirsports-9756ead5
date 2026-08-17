import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Zap, Clock, Store, Crown } from "lucide-react";
import { useEffect, useState } from "react";
import { getMyActiveBoost } from "@/lib/store-boosts.functions";
import { useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";

function fmt(ms: number) {
  if (ms <= 0) return "Expired";
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m ${sec}s`;
  if (m > 0) return `${m}m ${sec}s`;
  return `${sec}s`;
}

/**
 * Rich boost card for the rewards / profile area — shows multiplier,
 * live remaining time, and source (store or membership) alongside
 * existing XP / reward info.
 */
export function BoostDetailsCard({ className = "" }: { className?: string }) {
  const { t } = useI18n();
  const fn = useServerFn(getMyActiveBoost);
  const { user } = useAuth();
  const qc = useQueryClient();
  const { data } = useQuery({
    queryKey: ["my-active-boost"],
    queryFn: () => fn().catch(() => null),
    enabled: !!user,
    retry: false,
    refetchInterval: 60_000,
    staleTime: 30_000,
  });

  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!data) return;
    const expiresAt = new Date(data.expiresAt).getTime();
    const t = setInterval(() => {
      const n = Date.now();
      setNow(n);
      if (n >= expiresAt) {
        clearInterval(t);
        qc.invalidateQueries({ queryKey: ["my-active-boost"] });
      }
    }, 1000);
    return () => clearInterval(t);
  }, [data, qc]);

  if (!data) return null;
  const remaining = Math.max(0, new Date(data.expiresAt).getTime() - now);
  if (remaining <= 0) return null;

  const isMembership = data.source === "membership";
  const SourceIcon = isMembership ? Crown : Store;
  const sourceLabel = isMembership ? t("store.boost.membershipPerk") : t("store.boost.storePowerUp");
  const expiresText = new Date(data.expiresAt).toLocaleString();

  return (
    <div
      className={`relative overflow-hidden rounded-2xl border border-amber-400/30 bg-gradient-to-br from-amber-500/15 via-amber-500/5 to-yellow-500/10 p-4 shadow-[0_0_28px_rgba(251,191,36,0.15)] ${className}`}
      aria-label={t("store.boost.activeAria", { multiplier: data.multiplier, source: sourceLabel })}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="grid h-9 w-9 place-items-center rounded-full bg-amber-400/20 text-amber-200">
            <Zap className="h-4 w-4" />
          </span>
          <div>
            <div className="font-display text-lg font-semibold tracking-wide text-amber-100">
              {t("store.boost.boost", { multiplier: data.multiplier })}
            </div>
            <div className="flex items-center gap-1 text-[11px] uppercase tracking-wider text-amber-200/80">
              <SourceIcon className="h-3 w-3" />
              {sourceLabel}
            </div>
          </div>
        </div>
        <span className="rounded-full border border-amber-400/30 bg-black/30 px-2 py-1 text-[10px] uppercase tracking-wider text-amber-200">
          {t("store.boost.active")}
        </span>
      </div>

      <div className="mt-3 flex items-center gap-2 text-sm text-amber-100">
        <Clock className="h-3.5 w-3.5 text-amber-300" />
        <span className="font-mono tabular-nums">{fmt(remaining)}</span>
        <span className="text-amber-200/60">{t("store.boost.remaining")}</span>
      </div>
      <div className="mt-1 text-[11px] text-amber-200/60">{t("store.boost.ends", { date: expiresText })}</div>
    </div>
  );
}
