import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { RefreshCw } from "lucide-react";
import { getMyAchievements } from "@/lib/achievements.functions";
import { useAuthReady } from "@/hooks/use-user-id";
import { logQueryError } from "@/lib/query-logger";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";
import { useI18n } from "@/lib/i18n";
import { achievementArtForCode } from "@/components/profile/achievement-art";

/**
 * Profile section: top 3 most recently unlocked badges from the real
 * achievements engine. Click-through opens the full /rewards/achievements grid.
 *
 * Gated on confirmed auth: getMyAchievements() uses requireSupabaseAuth and
 * throws a raw Response(401) when called without a bearer token. The parent
 * `/_tabs` layout admits users via `hasOptimisticUser()` (stale session
 * possible), so this component MUST verify a real session before firing.
 */
export function ProfileTopAchievements() {
  const { t } = useI18n();
  const { user, isReady } = useAuthReady();
  const fn = useServerFn(getMyAchievements);
  const { data, error, isError, isFetching, refetch } = useQuery({
    queryKey: ["achievements-rewards", user?.id ?? null],
    queryFn: () => fn(),
    enabled: isReady && !!user,
    retry: false,
    throwOnError: false,
    staleTime: 60_000,
  });

  React.useEffect(() => {
    if (!isError || !error) return;
    logQueryError(["achievements-rewards", user?.id ?? null], error, {
      source: "profile-top-achievements",
      extra: { route: "/_tabs/profile" },
    });
  }, [error, isError, user?.id]);

  const top = React.useMemo(() => {
    const earned = (data?.achievements ?? []).filter((a: any) => a.unlocked);
    const pinned = earned.filter((a: any) => a.pinned);
    if (pinned.length > 0) return pinned.slice(0, 3);
    earned.sort((a: any, b: any) => {
      const ta = a.unlocked_at ? new Date(a.unlocked_at).getTime() : 0;
      const tb = b.unlocked_at ? new Date(b.unlocked_at).getTime() : 0;
      return tb - ta;
    });
    return earned.slice(0, 3);
  }, [data?.achievements]);

  if (!isReady || !user) return null;

  if (isError) {
    return (
      <section className="mx-5 mt-4 rounded-2xl border border-border bg-card p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.28em] text-gold">
              {t("profile.section.topBadges")}
            </p>
            <p className="mt-1 text-[12px] text-mist">{t("profile.achievements.loadError")}</p>
          </div>
          <button
            type="button"
            onClick={() => refetch()}
            disabled={isFetching}
            className="inline-flex items-center gap-1 rounded-full border border-border bg-background px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-pearl disabled:opacity-60"
          >
            <RefreshCw className={`h-3 w-3 ${isFetching ? "animate-spin" : ""}`} />
            {t("profile.action.retry")}
          </button>
        </div>
      </section>
    );
  }

  if (!top.length) return null;

  return (
    <section className="mx-5 mt-4">
      <div className="mb-2 flex items-center justify-between">
        <p className="text-[10px] font-bold uppercase tracking-[0.28em] text-gold">{t("profile.section.topBadges")}</p>
        <Link
          to="/rewards/achievements"
          className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.22em] text-emerald-glow"
        >
          {t("profile.ranks.viewAll")}
        </Link>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {top.map((a: any) => (
          <div
            key={a.code}
            className="relative overflow-hidden rounded-2xl border border-[var(--border-active-gold)] bg-gradient-onyx p-3"
            title={a.description}
          >
            <div className="flex flex-col items-start gap-2">
              {achievementArtForCode(a.code) ? (
                <img src={achievementArtForCode(a.code)} alt="" aria-hidden draggable={false} className="h-10 w-10" />
              ) : (
                <div className="grid h-8 w-8 place-items-center rounded-xl bg-gold/20 text-gold">
                  <DiamondIcon className="h-4 w-4" />
                </div>
              )}
              <div className="min-w-0 w-full">
                <p className="font-display text-[12px] font-bold leading-tight text-pearl [overflow-wrap:anywhere] hyphens-auto">{a.title}</p>
                {a.tier && (
                  <p className="text-[8px] font-bold uppercase tracking-[0.22em] text-gold">
                    {a.tier}
                  </p>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
