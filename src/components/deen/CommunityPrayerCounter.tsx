import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Heart } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { getDeenCommunityCounter } from "@/lib/leaderboards.functions";
import { useI18n } from "@/lib/i18n";

/**
 * Anonymous, aggregate community prayer counter. No names, no ranking.
 * The only "social" treatment Deen receives — by design.
 */
export function CommunityPrayerCounter() {
  const { t } = useI18n();
  const { user } = useAuth();
  const fn = useServerFn(getDeenCommunityCounter);
  const { data } = useQuery({
    queryKey: ["deen-community-counter"],
    queryFn: () => fn({}),
    enabled: !!user,
    staleTime: 5 * 60_000,
  });

  if (!data || data.weekTotal === 0) return null;

  return (
    <section className="mx-5 mt-4 rounded-2xl border border-border bg-gradient-to-br from-emerald-500/5 to-amber-500/5 p-4">
      <div className="flex items-center gap-2 text-xs uppercase tracking-[0.18em] text-muted-foreground mb-2">
        <Heart className="size-3.5 text-emerald-500" />
        {t("deen.community.togetherThisWeek")}
      </div>
      <div className="text-2xl font-bold tabular-nums">{data.weekTotal.toLocaleString()} 🤲</div>
      <div className="text-sm text-muted-foreground mt-1">
        {t("deen.community.prayersLogged", { count: data.weekTotal })}
      </div>
      <p className="text-[11px] text-muted-foreground/80 mt-3 italic leading-relaxed">
        {t("deen.community.intentionReminder")}
      </p>
    </section>
  );
}
