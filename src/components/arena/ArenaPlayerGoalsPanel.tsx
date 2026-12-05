/** Optional, offline-only Arena roster and goal attribution.
 * The original team +/- buttons remain usable without creating a roster.
 */
import { useState } from "react";
import { useI18n } from "@/lib/i18n";
import { Check, Pencil, Plus, Trash2, UserRoundPlus, X } from "lucide-react";
import type { ArenaGoal, ArenaPlayer } from "@/lib/arena-player-goals";
import type { ArenaSide } from "@/lib/arena-local-events";

type Props = {
  side: ArenaSide;
  teamName: string;
  players: readonly ArenaPlayer[];
  goals: readonly ArenaGoal[];
  disabled: boolean;
  onAdd: (side: ArenaSide, name: string) => boolean;
  onRename: (side: ArenaSide, id: string, name: string) => boolean;
  onRemovePlayer: (side: ArenaSide, id: string) => void;
  onScore: (side: ArenaSide, playerId: string) => void;
  onAssign: (goalId: string, playerId: string | null) => void;
  onRemoveGoal: (goalId: string) => void;
};

export function ArenaPlayerGoalsPanel({
  side, teamName, players, goals, disabled,
  onAdd, onRename, onRemovePlayer, onScore, onAssign, onRemoveGoal,
}: Props) {
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [rename, setRename] = useState("");
  const [confirmPlayer, setConfirmPlayer] = useState<string | null>(null);
  const [confirmGoal, setConfirmGoal] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const { t } = useI18n();
  const teamGoals = goals.filter(g => g.side === side);

  return (
    <details
      className="w-full min-w-0 overflow-hidden rounded-2xl border border-amber-300/25 bg-black/25 text-white"
      aria-label={t("asa.players.aria", { team: teamName })}
    >
      <summary className="flex min-h-11 cursor-pointer select-none items-center justify-between gap-1 px-2.5 py-2 text-[11px] font-bold text-amber-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 sm:px-3">
        <span className="inline-flex min-w-0 items-center gap-1.5"><UserRoundPlus className="h-4 w-4 shrink-0" aria-hidden /><span className="truncate">{t("asa.players.title")}</span></span>
        <span className="shrink-0 text-[10px] tabular-nums text-white/65">{t("asa.players.count", { players: players.length, goals: teamGoals.length })}</span>
      </summary>
      <div className="space-y-2.5 border-t border-white/10 px-2 py-3 sm:px-3">
        <p className="text-[11px] leading-relaxed text-white/65">{t("asa.players.hint")}</p>
        <form
          className="flex min-w-0 gap-1.5"
          onSubmit={(event) => {
            event.preventDefault();
            if (!onAdd(side, draft)) {
              setNotice(t("asa.players.errUnique"));
              return;
            }
            setDraft("");
            setNotice(t("asa.players.added"));
          }}
        >
          <input
            type="text"
            maxLength={24}
            disabled={disabled || players.length >= 24}
            aria-label={t("asa.players.addAria", { team: teamName })}
            autoComplete="off"
            value={draft}
            onChange={e => setDraft(e.target.value)}
            placeholder={t("asa.players.placeholder")}
            className="min-w-0 flex-1 rounded-lg border border-white/20 bg-[#142330] px-2 py-2 text-xs text-white placeholder:text-white/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 disabled:opacity-40"
          />
          <button
            type="submit" disabled={disabled || !draft.trim() || players.length >= 24}
            className="inline-flex min-h-10 shrink-0 items-center gap-1 rounded-lg bg-emerald-300 px-2.5 text-xs font-black text-[#061a13] disabled:opacity-40"
            aria-label={t("asa.players.saveAria", { team: teamName })}
          ><Plus className="h-4 w-4" aria-hidden /> {t("asa.players.add")}</button>
          {draft && <button type="button" onClick={() => { setDraft(""); setNotice(""); }} aria-label={t("asa.players.clearAria")} className="min-h-10 shrink-0 rounded-lg border border-white/20 px-2 text-white"><X className="h-4 w-4" aria-hidden /></button>}
        </form>
        {notice && <p role="status" className="text-[11px] text-emerald-200">{notice}</p>}
        <div className="max-h-60 space-y-1.5 overflow-y-auto">
          {players.map((player) => (
            <div key={player.id} className="rounded-lg border border-white/10 bg-white/[0.04] p-1.5">
              {editing === player.id ? (
                <form className="flex min-w-0 gap-1" onSubmit={e => {
                  e.preventDefault();
                  if (onRename(side, player.id, rename)) { setEditing(null); setNotice(t("asa.players.renamed")); }
                  else setNotice(t("asa.players.errRename"));
                }}>
                  <input
                    aria-label={t("asa.players.renameAria", { name: player.name })} autoFocus autoComplete="off"
                    maxLength={24} value={rename} onChange={e => setRename(e.target.value)}
                    className="min-w-0 flex-1 rounded-md border border-emerald-300/50 bg-[#142330] px-2 py-1.5 text-xs text-white"
                  />
                  <button type="submit" aria-label={t("asa.players.saveNameAria")} className="min-h-9 rounded-md bg-emerald-300 px-2 text-black"><Check className="h-4 w-4" /></button>
                  <button type="button" aria-label={t("asa.players.cancelRenameAria")} onClick={() => setEditing(null)} className="min-h-9 rounded-md border border-white/20 px-2"><X className="h-4 w-4" /></button>
                </form>
              ) : confirmPlayer === player.id ? (
                <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
                  <span className="min-w-0 truncate text-amber-100">{t("asa.players.removeConfirm", { name: player.name })}</span>
                  <button type="button" disabled={disabled} onClick={() => { onRemovePlayer(side, player.id); setConfirmPlayer(null); setNotice(t("asa.players.removed")); }} className="min-h-9 rounded-md border border-red-300/40 px-2 text-red-200">{t("asa.players.remove")}</button>
                  <button type="button" onClick={() => setConfirmPlayer(null)} className="min-h-9 rounded-md px-2 text-white">{t("asa.players.cancel")}</button>
                </div>
              ) : (
                <div className="flex min-w-0 flex-wrap items-center gap-1">
                  <span className="min-w-0 flex-1 truncate pl-1 text-left text-xs font-semibold" title={player.name}>{player.name}</span>
                  <button type="button" disabled={disabled}
                    onClick={() => onScore(side, player.id)}
                    aria-label={t("asa.players.goalAria", { name: player.name })}
                    className="min-h-9 rounded-lg border border-amber-300/40 bg-amber-300/10 px-2 text-[11px] font-bold text-amber-100 disabled:opacity-40">{t("asa.players.goal")}</button>
                  <button type="button" disabled={disabled}
                    onClick={() => { setEditing(player.id); setRename(player.name); setNotice(""); }}
                    aria-label={t("asa.players.editAria", { name: player.name })}
                    className="grid h-9 w-9 place-items-center rounded-lg border border-white/15 text-white/80 disabled:opacity-40"><Pencil className="h-3.5 w-3.5" /></button>
                  <button type="button" disabled={disabled}
                    onClick={() => setConfirmPlayer(player.id)}
                    aria-label={t("asa.players.removeAria", { name: player.name })}
                    className="grid h-9 w-9 place-items-center rounded-lg border border-red-300/20 text-red-200 disabled:opacity-40"><Trash2 className="h-3.5 w-3.5" /></button>
                </div>
              )}
            </div>
          ))}
        </div>
        {teamGoals.length > 0 && (
          <div className="space-y-1.5 border-t border-amber-300/15 pt-2">
            <h4 className="text-left text-[10px] font-black uppercase tracking-[0.12em] text-amber-200">{t("asa.players.goalLog")}</h4>
            <div className="max-h-56 space-y-1.5 overflow-y-auto">
              {[...teamGoals].reverse().map((goal, index) => (
                <div key={goal.id} className="rounded-lg border border-white/10 bg-[#11202b] p-1.5">
                  {confirmGoal === goal.id ? (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] text-red-200">{t("asa.players.deleteGoalConfirm")}</span>
                      <button type="button" disabled={disabled} onClick={() => { onRemoveGoal(goal.id); setConfirmGoal(null); }} className="min-h-9 rounded-md border border-red-300/40 px-2 text-[11px] text-red-200">{t("asa.players.delete")}</button>
                      <button type="button" onClick={() => setConfirmGoal(null)} className="min-h-9 rounded-md px-2 text-[11px]">{t("asa.players.cancel")}</button>
                    </div>
                  ) : (
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span aria-hidden className="shrink-0 text-[11px] font-bold text-amber-300">#{teamGoals.length - index}</span>
                      <select
                        aria-label={t("asa.players.assignAria", { n: teamGoals.length - index, team: teamName })}
                        value={goal.playerId ?? ""} disabled={disabled}
                        onChange={e => onAssign(goal.id, e.target.value || null)}
                        className="min-h-9 min-w-0 flex-1 rounded-md border border-white/20 bg-[#142330] px-1 text-[11px] text-white disabled:opacity-40"
                      >
                        <option value="">{t("asa.players.unassigned")}</option>
                        {players.map(player => <option key={player.id} value={player.id}>{player.name}</option>)}
                      </select>
                      <button type="button" disabled={disabled} onClick={() => setConfirmGoal(goal.id)}
                        aria-label={t("asa.players.removeGoalAria", { n: teamGoals.length - index, team: teamName })}
                        className="grid h-9 w-9 shrink-0 place-items-center rounded-md border border-red-300/25 text-red-200 disabled:opacity-40"
                      ><Trash2 className="h-3.5 w-3.5" /></button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </details>
  );
}
