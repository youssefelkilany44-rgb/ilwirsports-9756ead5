/**
 * The season roster — who is registered to a Team League team.
 *
 * A team was a name and a captain id until migration 20260831050000. This is
 * the surface where a captain builds the squad the whole matchday hangs off.
 */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, Loader2, Plus, Search, Shirt, Trash2, Crown } from "lucide-react";
import { toast } from "sonner";
import {
  addRosterPlayer,
  listTeamRoster,
  removeRosterPlayer,
  searchRosterCandidates,
  transferTeamCaptain,
  updateRosterPlayer,
} from "@/lib/league-roster.functions";
import { SQUAD_POSITIONS, type SquadPosition } from "@/lib/league-roster";
import { rosterDepthWarning } from "@/lib/play-format";
import { useI18n } from "@/lib/i18n";

type RosterPlayer = {
  id: string;
  user_id: string;
  shirt_number: number | null;
  position: string | null;
  profiles: { display_name: string | null; avatar_url: string | null } | null;
};

export function RosterBoard({ teamId }: { teamId: string }) {
  const qc = useQueryClient();
  const { t } = useI18n();
  const listFn = useServerFn(listTeamRoster);
  const addFn = useServerFn(addRosterPlayer);
  const updateFn = useServerFn(updateRosterPlayer);
  const removeFn = useServerFn(removeRosterPlayer);
  const searchFn = useServerFn(searchRosterCandidates);
  const transferFn = useServerFn(transferTeamCaptain);

  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<
    Array<{ id: string; display_name: string | null; username: string | null }>
  >([]);

  const roster = useQuery({
    queryKey: ["league-roster", teamId],
    queryFn: () => listFn({ data: { team_id: teamId } }),
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["league-roster", teamId] });
    qc.invalidateQueries({ queryKey: ["league-squad"] });
  };

  const add = useMutation({
    mutationFn: (userId: string) => addFn({ data: { team_id: teamId, user_id: userId } }),
    onSuccess: () => {
      setQuery("");
      setResults([]);
      invalidate();
      toast.success(t("league.roster.added"));
    },
    onError: (e: any) => toast.error(e?.message ?? t("league.roster.addFailed")),
  });

  const update = useMutation({
    mutationFn: (v: { user_id: string; shirt_number: number | null; position: SquadPosition | null }) =>
      updateFn({ data: { team_id: teamId, ...v } }),
    onSuccess: invalidate,
    onError: (e: any) => toast.error(e?.message ?? t("league.roster.saveFailed")),
  });

  const remove = useMutation({
    mutationFn: (userId: string) => removeFn({ data: { team_id: teamId, user_id: userId } }),
    onSuccess: () => {
      invalidate();
      toast.success(t("league.roster.removed"));
    },
    onError: (e: any) => toast.error(e?.message ?? t("league.roster.removeFailed")),
  });

  const transfer = useMutation({
    mutationFn: (userId: string) =>
      transferFn({ data: { team_id: teamId, new_captain_user_id: userId } }),
    onSuccess: () => {
      invalidate();
      toast.success(t("league.roster.captainTransferred"));
    },
    onError: (e: any) => toast.error(e?.message ?? t("league.roster.captainTransferFailed")),
  });

  async function runSearch() {
    if (query.trim().length < 2) return toast.error(t("league.roster.search.tooShort"));
    setSearching(true);
    try {
      const r = await searchFn({ data: { team_id: teamId, q: query.trim() } });
      setResults(r.players);
      if (r.players.length === 0) toast.info(t("league.roster.search.none"));
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSearching(false);
    }
  }

  if (roster.isLoading) {
    return (
      <div className="grid place-items-center rounded-2xl border border-border bg-card/40 py-10">
        <Loader2 className="size-5 animate-spin text-mist" />
      </div>
    );
  }

  const players = (roster.data?.players ?? []) as RosterPlayer[];
  const canManage = roster.data?.canManage ?? false;
  const captainId = roster.data?.captainUserId;
  // Silent until the league records a play_format — a Padel team has no
  // starting XI to be short of.
  const formatSpec = roster.data?.formatSpec ?? null;
  const depth = rosterDepthWarning(formatSpec, players.length);

  return (
    <div className="space-y-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-[11px] font-bold uppercase tracking-[0.22em] text-mist">
          {t("league.roster.title")}
        </h2>
        <span className="font-mono text-[11px] text-mist">
          {formatSpec
            ? t("league.roster.countFormat", { count: players.length, format: formatSpec.format })
            : t("league.roster.count", { count: players.length })}
        </span>
      </div>

      {depth ? (
        <p className="flex items-center gap-1.5 rounded-2xl border border-gold/25 bg-gold/5 px-3 py-2 text-[12px] text-gold">
          <AlertTriangle className="size-3.5 shrink-0" /> {depth}
        </p>
      ) : null}

      {canManage && (
        <div className="rounded-2xl border border-border bg-card/40 p-3">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-mist" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") runSearch();
                }}
                placeholder={t("league.roster.search.placeholder")}
                className="w-full rounded-xl border border-border bg-background py-2.5 pl-9 pr-3 text-sm outline-none focus:border-emerald-glow/50"
              />
            </div>
            <button
              type="button"
              onClick={runSearch}
              disabled={searching}
              className="shrink-0 rounded-xl border border-emerald-glow/40 bg-emerald-glow/10 px-4 text-[11px] font-bold uppercase tracking-[0.18em] text-emerald-glow disabled:opacity-50"
            >
              {searching ? <Loader2 className="size-4 animate-spin" /> : t("league.roster.search.action")}
            </button>
          </div>

          {results.length > 0 && (
            <ul className="mt-2 divide-y divide-border/60 overflow-hidden rounded-xl border border-border/60">
              {results.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-3 bg-card/60 px-3 py-2.5">
                  <span className="min-w-0 truncate text-sm">
                    {r.display_name ?? t("league.roster.player")}
                    {r.username && <span className="ml-1.5 text-xs text-mist">@{r.username}</span>}
                  </span>
                  <button
                    type="button"
                    onClick={() => add.mutate(r.id)}
                    disabled={add.isPending}
                    className="inline-flex shrink-0 items-center gap-1 rounded-full bg-gradient-emerald px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-primary-foreground disabled:opacity-50"
                  >
                    <Plus className="size-3" /> {t("league.roster.add")}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {players.length === 0 ? (
        <div className="rounded-2xl border border-border bg-card/40 p-6 text-center text-sm text-mist">
          {t("league.roster.empty")}
        </div>
      ) : (
        <ul className="divide-y divide-border/60 overflow-hidden rounded-2xl border border-border">
          {players.map((p) => (
            <li key={p.id} className="flex items-center gap-3 bg-card/60 px-3 py-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-border font-mono text-[13px] tabular-nums text-pearl">
                {p.shirt_number ?? "—"}
              </span>
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 truncate text-sm text-pearl">
                  {p.profiles?.display_name ?? t("league.roster.player")}
                  {p.user_id === captainId && (
                    <Crown className="size-3.5 shrink-0 text-gold" aria-label="Captain" />
                  )}
                </p>
                <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-mist">
                  {p.position ?? t("league.roster.noPosition")}
                </p>
              </div>

              {canManage && (
                <div className="flex shrink-0 items-center gap-1.5">
                  <select
                    value={p.position ?? ""}
                    onChange={(e) =>
                      update.mutate({
                        user_id: p.user_id,
                        shirt_number: p.shirt_number,
                        position: (e.target.value || null) as SquadPosition | null,
                      })
                    }
                    className="rounded-lg border border-border bg-background px-2 py-1.5 text-[11px] outline-none"
                    aria-label={t("league.roster.positionLabel")}
                  >
                    <option value="">—</option>
                    {SQUAD_POSITIONS.map((pos) => (
                      <option key={pos} value={pos}>
                        {pos}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    aria-label={t("league.roster.shirtNumberLabel")}
                    onClick={() => {
                      const raw = window.prompt(t("league.roster.shirtPrompt"), String(p.shirt_number ?? ""));
                      if (raw === null) return;
                      const trimmed = raw.trim();
                      const n = trimmed === "" ? null : Number(trimmed);
                      if (n !== null && (!Number.isInteger(n) || n < 0 || n > 99)) {
                        return toast.error(t("league.roster.shirtRange"));
                      }
                      update.mutate({ user_id: p.user_id, shirt_number: n, position: (p.position ?? null) as SquadPosition | null });
                    }}
                    className="grid size-8 place-items-center rounded-lg border border-border text-mist"
                  >
                    <Shirt className="size-3.5" />
                  </button>
                  {p.user_id !== captainId && (
                    <>
                      <button
                        type="button"
                        aria-label={t("league.roster.captainAria")}
                        title={t("league.roster.captainAria")}
                        onClick={() => {
                          const name = p.profiles?.display_name ?? t("league.roster.player");
                          if (window.confirm(t("league.roster.makeCaptain", { name })))
                            transfer.mutate(p.user_id);
                        }}
                        className="grid size-11 place-items-center rounded-lg border border-gold/40 text-gold"
                      >
                        <Crown className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={t("league.roster.removeAria")}
                        onClick={() => {
                          const name = p.profiles?.display_name ?? t("league.roster.player");
                          if (window.confirm(t("league.roster.removeConfirm", { name })))
                            remove.mutate(p.user_id);
                        }}
                        className="grid size-11 place-items-center rounded-lg border border-border text-destructive"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
