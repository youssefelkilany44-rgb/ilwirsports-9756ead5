import { Trophy, Award, Flame } from "lucide-react";
import { PlayerChip } from "@/components/identity/PlayerChip";
import { SectionStateView } from "./SectionStateView";
import type { SectionState, UnavailableReason } from "@/lib/club-sections";
import { useI18n } from "@/lib/i18n";

export interface RankingItem {
  user_id: string;
  points: number;
  wins?: number | null;
  losses?: number | null;
  mvp_count?: number | null;
  current_division?: string | null;
  profiles?: { display_name?: string | null; avatar_url?: string | null } | null;
}

export interface RankingsProps {
  rankings: RankingItem[];
  currentDivision?: string | null;
  state: SectionState;
  reason?: UnavailableReason;
  onRetry?: () => void;
}

/**
 * FR-013 — Club Rankings Component.
 * Uses real club_rankings fields: points, wins, losses, mvp_count, current_division.
 * Honest empty state with no fake action.
 */
export function Rankings({
  rankings,
  currentDivision,
  state,
  reason,
  onRetry,
}: RankingsProps) {
  const { t } = useI18n();
  return (
    <SectionStateView
      title="Club rankings & standings"
      state={state}
      reason={reason}
      emptyTitle="No ranking data yet"
      emptyDescription="Rankings update automatically as club members participate in competitive sessions and leagues."
      emptyIcon={Trophy}
      onRetry={onRetry}
    >
      <div className="space-y-4">
        {currentDivision && (
          <div className="flex items-center justify-between rounded-2xl border border-gold/30 bg-gold/5 p-3.5">
            <div className="flex items-center gap-2">
              <Trophy className="h-4 w-4 text-gold" />
              <span className="text-xs font-bold uppercase tracking-[0.2em] text-pearl">
                Current Division
              </span>
            </div>
            <span className="rounded-full bg-gold/20 px-3 py-0.5 text-xs font-bold uppercase tracking-[0.2em] text-gold">
              {currentDivision}
            </span>
          </div>
        )}

        {rankings.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border bg-card/30 p-4 text-center text-xs text-mist">
            No player point records recorded yet.
          </div>
        ) : (
          <ul className="space-y-2">
            {rankings.map((r, idx) => (
              <li
                key={r.user_id}
                className="flex items-center justify-between rounded-2xl border border-border bg-card p-3"
              >
                <div className="flex items-center gap-3">
                  <span
                    className={`grid h-6 w-6 place-items-center rounded-full text-[11px] font-bold ${
                      idx === 0
                        ? "bg-gold text-black"
                        : idx === 1
                          ? "bg-pearl/30 text-pearl"
                          : idx === 2
                            ? "bg-amber-700/50 text-pearl"
                            : "text-mist"
                    }`}
                  >
                    {idx + 1}
                  </span>
                  <PlayerChip
                    userId={r.user_id}
                    displayName={r.profiles?.display_name ?? "Player"}
                    avatarUrl={r.profiles?.avatar_url}
                    size="sm"
                  />
                </div>

                <div className="flex items-center gap-3 text-right">
                  <div className="text-[11px] text-mist">
                    <span>{r.wins ?? 0}W - {r.losses ?? 0}L</span>
                    {typeof r.mvp_count === "number" && r.mvp_count > 0 && (
                      <span className="ml-2 inline-flex items-center gap-0.5 text-gold">
                        <Award className="h-3 w-3" />
                        {r.mvp_count} MVP
                      </span>
                    )}
                  </div>
                  <div className="rounded-full bg-emerald-glow/15 px-2.5 py-1 text-[11px] font-bold text-emerald-glow">
                    {t("common.count.points", { count: r.points })}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </SectionStateView>
  );
}
