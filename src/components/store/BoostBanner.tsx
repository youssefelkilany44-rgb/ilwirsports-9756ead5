import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Zap } from "lucide-react";
import { useEffect, useState } from "react";
import { getMyActiveBoost } from "@/lib/store-boosts.functions";

function formatRemaining(ms: number) {
  if (ms <= 0) return "expired";
  const totalMin = Math.floor(ms / 60000);
  const days = Math.floor(totalMin / (60 * 24));
  const hours = Math.floor((totalMin % (60 * 24)) / 60);
  const mins = totalMin % 60;
  if (days > 0) return `${days}d ${hours}h left`;
  if (hours > 0) return `${hours}h ${mins}m left`;
  return `${mins}m left`;
}

export function BoostBanner({ className = "" }: { className?: string }) {
  const fn = useServerFn(getMyActiveBoost);
  const { data } = useQuery({
    queryKey: ["my-active-boost"],
    queryFn: () => fn(),
    refetchInterval: 60_000,
    staleTime: 30_000,
  });

  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!data) return;
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, [data]);

  if (!data) return null;
  const remaining = Math.max(0, new Date(data.expiresAt).getTime() - now);
  if (remaining <= 0) return null;

  return (
    <div
      className={`flex items-center gap-2 rounded-full border border-amber-400/40 bg-gradient-to-r from-amber-500/20 to-yellow-500/10 px-3 py-1.5 text-xs text-amber-100 shadow-[0_0_20px_rgba(251,191,36,0.25)] ${className}`}
      aria-label={`XP boosted ${data.multiplier}x`}
    >
      <Zap className="h-3.5 w-3.5 text-amber-300" />
      <span className="font-display font-semibold tracking-widest">
        BOOSTED x{data.multiplier}
      </span>
      <span className="text-amber-100/80">· {formatRemaining(remaining)}</span>
    </div>
  );
}
