import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Zap } from "lucide-react";
import { useEffect, useState } from "react";
import { getMyActiveBoost } from "@/lib/store-boosts.functions";
import { useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";

function formatRemaining(ms: number, t: (key: string, values?: Record<string, string | number>) => string) {
  if (ms <= 0) return t("store.boost.expired");
  const totalSec = Math.floor(ms / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  let time = `${secs}s`;
  if (days > 0) time = `${days}d ${hours}h`;
  else if (hours > 0) time = `${hours}h ${mins}m`;
  else if (mins > 0) time = `${mins}m ${secs}s`;
  return t("store.boost.timeLeft", { time });
}

export function BoostBanner({ className = "" }: { className?: string }) {
  const { t } = useI18n();
  const fn = useServerFn(getMyActiveBoost);
  const { user } = useAuth();
  const qc = useQueryClient();
  const { data, refetch } = useQuery({
    queryKey: ["my-active-boost"],
    queryFn: () => fn().catch(() => null),
    enabled: !!user,
    retry: false,
    refetchInterval: 60_000,
    staleTime: 30_000,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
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

  // Re-sync immediately when the tab regains focus or becomes visible
  // so the countdown never drifts after a background pause.
  useEffect(() => {
    const resync = () => {
      setNow(Date.now());
      refetch();
    };
    const onVis = () => {
      if (document.visibilityState === "visible") resync();
    };
    window.addEventListener("focus", resync);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener("focus", resync);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [refetch]);

  if (!data) return null;
  const remaining = Math.max(0, new Date(data.expiresAt).getTime() - now);
  if (remaining <= 0) return null;

  const sourceLabel = data.source === "membership" ? t("store.boost.membership") : t("store.boost.store");

  return (
    <div
      className={`flex items-center gap-2 rounded-full border border-amber-400/40 bg-gradient-to-r from-amber-500/20 to-yellow-500/10 px-3 py-1.5 text-xs text-amber-100 shadow-[0_0_20px_rgba(251,191,36,0.25)] ${className}`}
      aria-label={t("store.boost.bannerAria", { multiplier: data.multiplier, source: sourceLabel })}
    >
      <Zap className="h-3.5 w-3.5 text-amber-300" />
      <span className="font-display font-semibold tracking-widest">{t("store.boost.boosted", { multiplier: data.multiplier })}</span>
      <span className="text-amber-100/80">· {formatRemaining(remaining, t)}</span>
      <span className="rounded-full border border-amber-400/30 bg-amber-400/10 px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-amber-200/90">
        {sourceLabel}
      </span>
    </div>
  );
}
