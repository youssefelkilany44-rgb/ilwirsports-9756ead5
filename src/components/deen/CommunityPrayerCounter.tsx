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
    <section className="mx-5 mt-4 rounded-2xl border border-white/10 bg-gradient-to-br from-emerald-core/[0.06] to-gold/[0.06] p-4">
      <div className="mb-2 flex items-center gap-2 text-[11px] uppercase tracking-[0.18em] text-mist">
        <Heart aria-hidden className="size-3.5 text-emerald-glow" />
        {t("deen.community.togetherThisWeek")}
      </div>
      <div className="font-display text-2xl font-black tabular-nums text-pearl">
        {data.weekTotal.toLocaleString()}
      </div>
      <div className="mt-1 text-sm text-mist">
        {t("deen.community.prayersLogged", { count: data.weekTotal })}
      </div>
      <p className="mt-3 text-[11px] italic leading-relaxed text-mist/80">
        {t("deen.community.intentionReminder")}
      </p>
    </section>
  );
}
