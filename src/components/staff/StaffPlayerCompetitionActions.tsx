import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CompetitionSeasonStaffActions } from "@/components/admin/CompetitionSeasonStaffActions";
import { staffListPlayerCompetitionSeasons } from "@/lib/admin-league-lifecycle.functions";
import { useI18n } from "@/lib/i18n";

type PlayerSeasons = Array<{
  seasonId: string;
  seasonName: string;
  leagueName: string;
  hasFlexEntry: boolean;
}>;

export function StaffPlayerCompetitionActions({ userId }: { userId: string }) {
  const { t } = useI18n();
  const loadSeasons = useServerFn(staffListPlayerCompetitionSeasons);
  const seasons = useQuery<PlayerSeasons>({
    queryKey: ["staff-player-competition-seasons", userId],
    queryFn: () => loadSeasons({ data: { userId } }),
    staleTime: 30_000,
    retry: false,
  });

  if (seasons.isLoading) {
    return <p role="status" className="px-2 text-xs text-muted-foreground">{t("league.admin.playerActions.loading")}</p>;
  }
  if (seasons.isError) {
    const restricted = /forbidden|staff access/i.test(String(seasons.error?.message ?? ""));
    return (
      <div role="alert" className="px-2 text-xs text-rose-200">
        <p>{restricted ? t("league.admin.playerActions.restricted") : t("league.admin.playerActions.loadFailed")}</p>
        <button type="button" onClick={() => void seasons.refetch()} className="mt-1 min-h-[44px] underline">
          {t("league.admin.playerActions.retry")}
        </button>
      </div>
    );
  }
  if (!seasons.data?.length) return null;

  return (
    <div className="space-y-3 px-2" data-testid="staff-player-competition-actions">
      {seasons.data.map((season) => (
        <section key={season.seasonId} className="space-y-2 rounded-xl border border-gold/20 bg-black/30 p-3">
          <p className="text-xs font-medium text-pearl">
            {[season.leagueName, season.seasonName].filter(Boolean).join(" · ")}
          </p>
          <CompetitionSeasonStaffActions
            seasonId={season.seasonId}
            targetUserId={userId}
            profileFlexEligible={season.hasFlexEntry}
          />
        </section>
      ))}
    </div>
  );
}
