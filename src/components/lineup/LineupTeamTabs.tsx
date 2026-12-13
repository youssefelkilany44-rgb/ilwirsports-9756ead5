/**
 * Spec 023 T13 (FR-016): team switcher chips for the lineup, one team per tab.
 *
 * Roving tabindex: only the active tab sits in the tab order. Arrow keys, Home
 * and End move focus and select the team. Colour is used sparingly: a small dot
 * and the active border only.
 */
import { useRef } from "react";
import { TONE_CLASSES, teamTone, type LineupTeam } from "@/components/lineup/types";
import { useI18n } from "@/lib/i18n";

export type LineupTeamTabsProps = {
  teams: LineupTeam[];
  /** The `index` of the active team. */
  active: number;
  onChange: (teamIndex: number) => void;
  className?: string;
  /**
   * Players drawn on each team, keyed by team `index`. Optional, so any other call site of this
   * component keeps working unchanged: with no `counts` the tab reads exactly as it does today.
   */
  counts?: Record<number, number>;
  /** Of those players, how many are awaiting payment, keyed by team `index`. */
  awaitingPayment?: Record<number, number>;
};

export function LineupTeamTabs({
  teams,
  active,
  onChange,
  className = "",
  counts,
  awaitingPayment,
}: LineupTeamTabsProps) {
  const { t } = useI18n();
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const count = teams.length;

  function focusAndSelect(position: number) {
    const team = teams[position];
    if (!team) return;
    refs.current[position]?.focus();
    onChange(team.index);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLButtonElement>, position: number) {
    switch (e.key) {
      case "ArrowRight":
      case "ArrowDown":
        e.preventDefault();
        focusAndSelect((position + 1) % count);
        break;
      case "ArrowLeft":
      case "ArrowUp":
        e.preventDefault();
        focusAndSelect((position - 1 + count) % count);
        break;
      case "Home":
        e.preventDefault();
        focusAndSelect(0);
        break;
      case "End":
        e.preventDefault();
        focusAndSelect(count - 1);
        break;
      default:
        break;
    }
  }

  return (
    <div
      role="tablist"
      aria-label={t("sessions.lineup.teamsLabel")}
      className={`flex gap-2 overflow-x-auto pb-1 ${className}`}
    >
      {teams.map((team, position) => {
        const isActive = team.index === active;
        const tone = TONE_CLASSES[teamTone(team.color)];
        const teamName = team.name || t("sessions.lineup.teamFallback", { n: position + 1 });
        // Undefined means "this call site passes no counts": keep today's bare dot, no badge.
        const playerCount = counts?.[team.index];
        const awaitingCount = awaitingPayment?.[team.index] ?? 0;
        return (
          <button
            key={team.index}
            ref={(el) => {
              refs.current[position] = el;
            }}
            type="button"
            role="tab"
            aria-selected={isActive}
            aria-label={
              playerCount === undefined
                ? undefined
                : `${teamName}, ${t("sessions.lineup.joined", { count: playerCount })}`
            }
            tabIndex={isActive ? 0 : -1}
            onClick={() => onChange(team.index)}
            onKeyDown={(e) => onKeyDown(e, position)}
            className={`flex min-h-11 min-w-11 shrink-0 items-center gap-2 rounded-full border px-4 text-xs font-bold uppercase tracking-[0.18em] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold ${
              isActive
                ? `${tone.ring} ${tone.fill} text-pearl`
                : "border-border text-mist hover:text-pearl"
            }`}
          >
            {/* The colour dot becomes the count: same footprint, no extra width on a 320px phone.
                A gold ring means someone on this team is still awaiting payment. */}
            {playerCount === undefined ? (
              <span aria-hidden="true" className={`h-2 w-2 rounded-full ${tone.dot}`} />
            ) : (
              <span
                aria-hidden="true"
                data-team-count={playerCount}
                data-team-awaiting={awaitingCount > 0 ? awaitingCount : undefined}
                className={`grid h-[18px] min-w-[18px] place-items-center rounded-full px-1 text-[10px] font-bold leading-none tabular-nums text-onyx ${tone.dot}${
                  awaitingCount > 0 ? " ring-1 ring-gold" : ""
                }`}
              >
                {playerCount}
              </span>
            )}
            {teamName}
          </button>
        );
      })}
    </div>
  );
}
