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
};

export function LineupTeamTabs({ teams, active, onChange, className = "" }: LineupTeamTabsProps) {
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
        return (
          <button
            key={team.index}
            ref={(el) => {
              refs.current[position] = el;
            }}
            type="button"
            role="tab"
            aria-selected={isActive}
            tabIndex={isActive ? 0 : -1}
            onClick={() => onChange(team.index)}
            onKeyDown={(e) => onKeyDown(e, position)}
            className={`flex min-h-11 min-w-11 shrink-0 items-center gap-2 rounded-full border px-4 text-xs font-bold uppercase tracking-[0.18em] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold ${
              isActive
                ? `${tone.ring} ${tone.fill} text-pearl`
                : "border-border text-mist hover:text-pearl"
            }`}
          >
            <span aria-hidden="true" className={`h-2 w-2 rounded-full ${tone.dot}`} />
            {team.name || t("sessions.lineup.teamFallback", { n: position + 1 })}
          </button>
        );
      })}
    </div>
  );
}
