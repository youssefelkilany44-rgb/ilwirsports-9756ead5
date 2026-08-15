/**
 * ClubXpStandings — live XP totals for members of a club, shown inside the
 * club detail "Rankings" tab. Complements the existing match-rankings list
 * (wins/losses/MVPs) with an XP standings view so members can see who is
 * earning the most across the platform.
 */
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { Trophy, Share2 } from "lucide-react";
import { getClubXpStandings } from "@/lib/leaderboards.functions";
import { PlayerChip } from "@/components/identity/PlayerChip";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";

export function ClubXpStandings({ clubId }: { clubId: string }) {
  const { t } = useI18n();
  const fn = useServerFn(getClubXpStandings);
  const { data, isLoading } = useQuery({
    queryKey: ["club-xp-standings", clubId],
    queryFn: () => fn({ data: { clubId } }),
    staleTime: 60_000,
  });
  const rows = data ?? [];

  return (
    <section className="rounded-2xl border border-border bg-card p-4">
      <header className="mb-3 flex items-center gap-2">
        <Trophy className="h-4 w-4 text-gold" />
        <h3 className="font-display text-sm font-bold text-pearl">{t("clubs.xp.title")}</h3>
        <span className="ml-auto text-[10px] uppercase tracking-[0.18em] text-mist">{t("clubs.xp.allTime")}</span>
      </header>
      {isLoading && <p className="text-center text-xs text-mist py-4">{t("clubs.xp.loading")}</p>}
      {!isLoading && rows.length === 0 && (
        <p className="text-center text-xs text-mist py-4">{t("clubs.xp.empty")}</p>
      )}
      <ul className="space-y-1.5">
        {rows.slice(0, 10).map((r) => (
          <li
            key={r.user_id}
            className={cn(
              "flex items-center gap-3 rounded-xl border border-border/40 bg-onyx/40 p-2.5",
              r.is_self && "ring-1 ring-gold/50",
            )}
          >
            <span
              className={cn(
                "grid h-6 w-6 place-items-center rounded-full text-[10px] font-bold tabular-nums",
                r.rank === 1
                  ? "bg-gold/20 text-gold"
                  : r.rank === 2
                    ? "bg-zinc-300/20 text-zinc-200"
                    : r.rank === 3
                      ? "bg-amber-600/20 text-amber-500"
                      : "bg-onyx text-mist",
              )}
            >
              {r.rank}
            </span>
            <div className="min-w-0 flex-1">
              <PlayerChip
                userId={r.user_id}
                avatarUrl={r.avatar_url}
                displayName={r.display_name ?? t("clubs.members.player")}
                tier={r.display_tier}
                size="xs"
                subline={
                  r.is_self ? (
                    <span className="text-[9px] uppercase tracking-wider text-gold">{t("clubs.members.you")}</span>
                  ) : null
                }
              />
            </div>
            <span className="font-display text-sm font-bold tabular-nums text-emerald-glow">
              {Math.round(r.total_xp).toLocaleString()}
            </span>
          </li>
        ))}
      </ul>
      <Link
        to="/leaderboards"
        className="mt-3 flex items-center justify-center gap-1.5 rounded-xl border border-border bg-onyx/40 py-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-mist transition hover:text-pearl"
      >
        <Share2 className="h-3 w-3" />
        {t("clubs.xp.openLeaderboards")}
      </Link>
    </section>
  );
}
