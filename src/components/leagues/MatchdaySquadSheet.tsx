/**
 * The matchday squad for one fixture — the team sheet, and the lock.
 *
 * The captain names starters and bench from the season roster. Two hours
 * before kick-off the sheet freezes; they can also freeze it early. The lock
 * is enforced by a database trigger, so this screen shows the same rule rather
 * than being the rule.
 */
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, Check, Loader2, Lock, Users } from "lucide-react";
import { toast } from "sonner";
import {
  getFixtureSquad,
  lockFixtureSquad,
  listTeamRoster,
  setFixtureSquad,
} from "@/lib/league-roster.functions";
import { squadShape, squadShapeLabel, squadWarnings } from "@/lib/league-roster";
import { playFormatSummary, squadSizeWarnings } from "@/lib/play-format";
import { SquadLockChip, useSquadLock } from "@/components/leagues/SquadLockChip";
import { Football11v11Pitch } from "@/components/leagues/Football11v11Pitch";

type Selection = Map<string, boolean>; // user_id -> is_starter

export function MatchdaySquadSheet({
  fixtureId,
  teamId,
  opponentName,
}: {
  fixtureId: string;
  teamId: string;
  opponentName?: string | null;
}) {
  const qc = useQueryClient();
  const squadFn = useServerFn(getFixtureSquad);
  const rosterFn = useServerFn(listTeamRoster);
  const saveFn = useServerFn(setFixtureSquad);
  const lockFn = useServerFn(lockFixtureSquad);

  const squad = useQuery({
    queryKey: ["league-squad", fixtureId, teamId],
    queryFn: () => squadFn({ data: { fixture_id: fixtureId, team_id: teamId } }),
  });
  const roster = useQuery({
    queryKey: ["league-roster", teamId],
    queryFn: () => rosterFn({ data: { team_id: teamId } }),
  });

  const [selection, setSelection] = useState<Selection>(new Map());
  const [dirty, setDirty] = useState(false);

  // Server state is the source of truth until the captain touches the sheet.
  useEffect(() => {
    if (!squad.data || dirty) return;
    setSelection(new Map(squad.data.squad.map((s) => [s.user_id, s.is_starter])));
  }, [squad.data, dirty]);

  const lock = useSquadLock(squad.data?.scheduledAt, squad.data?.lockedAt);
  const canEdit = (squad.data?.canManage ?? false) && !lock.locked;

  const players = roster.data?.players ?? [];
  const named = useMemo(
    () =>
      players
        .filter((p) => selection.has(p.user_id))
        .map((p) => ({ position: p.position, isStarter: selection.get(p.user_id) !== false })),
    [players, selection],
  );
  const shape = squadShape(named);
  const starters = named.filter((n) => n.isStarter).length;
  // Shape warnings (no goalkeeper) and size warnings (nine named for an
  // eleven-a-side fixture) are different questions. The size half is silent
  // until the league records a play_format, so a sport with no squad shape —
  // and any league whose organizer has not chosen one — reads exactly as it
  // did before.
  const formatSpec = squad.data?.formatSpec ?? null;
  const warnings = [
    ...squadWarnings(shape, starters),
    ...squadSizeWarnings(formatSpec, { starters, bench: named.length - starters }),
  ];

  const save = useMutation({
    mutationFn: () =>
      saveFn({
        data: {
          fixture_id: fixtureId,
          team_id: teamId,
          players: Array.from(selection.entries()).map(([user_id, is_starter]) => ({
            user_id,
            is_starter,
          })),
        },
      }),
    onSuccess: (r: any) => {
      setDirty(false);
      qc.invalidateQueries({ queryKey: ["league-squad", fixtureId, teamId] });
      toast.success(`Team sheet saved — ${r.named} named`);
    },
    onError: (e: any) => toast.error(e?.message ?? "Could not save the team sheet"),
  });

  const doLock = useMutation({
    mutationFn: () => lockFn({ data: { fixture_id: fixtureId, team_id: teamId } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["league-squad", fixtureId, teamId] });
      toast.success("Squad locked");
    },
    onError: (e: any) => toast.error(e?.message ?? "Could not lock the squad"),
  });

  function toggle(userId: string) {
    if (!canEdit) return;
    setDirty(true);
    setSelection((prev) => {
      const next = new Map(prev);
      if (next.has(userId)) next.delete(userId);
      else next.set(userId, true);
      return next;
    });
  }

  function setStarter(userId: string, isStarter: boolean) {
    if (!canEdit) return;
    setDirty(true);
    setSelection((prev) => new Map(prev).set(userId, isStarter));
  }

  /** Exchange two players' sheet slots (start/bench/un-named) — the pitch's
   *  tap-to-swap. An absent key means "not named", so the exchange is null
   *  safe and works starter↔bench as well as starter↔not-named. */
  function swapPlayers(a: string, b: string) {
    if (!canEdit || a === b) return;
    const stateOf = (id: string) => (selection.has(id) ? selection.get(id)! : null);
    const sa = stateOf(a);
    const sb = stateOf(b);
    if (sa === null && sb === null) return;
    setDirty(true);
    setSelection((prev) => {
      const next = new Map(prev);
      for (const [id, state] of [
        [a, sb] as const,
        [b, sa] as const,
      ]) {
        if (state === null) next.delete(id);
        else next.set(id, state);
      }
      return next;
    });
  }

  if (squad.isLoading || roster.isLoading) {
    return (
      <div className="grid place-items-center rounded-2xl border border-border bg-card/40 py-10">
        <Loader2 className="size-5 animate-spin text-mist" />
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[11px] font-bold uppercase tracking-[0.22em] text-mist">
          Team sheet{opponentName ? ` · vs ${opponentName}` : ""}
        </h2>
        <SquadLockChip state={lock} />
      </div>

      <div className="rounded-2xl border border-border bg-card/40 px-4 py-3">
        <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.14em] text-mist">
          <Users className="size-3.5 shrink-0" />
          <span className="truncate">
            {formatSpec
              ? `${starters}/${formatSpec.starters} starting · ${named.length - starters}/${formatSpec.maxBench} bench`
              : `${starters} starting · ${named.length - starters} bench`}
          </span>
        </div>
        <p className="mt-1 font-mono text-[13px] tabular-nums text-pearl">{squadShapeLabel(shape)}</p>
        {formatSpec ? (
          <p className="mt-0.5 text-[11px] uppercase tracking-[0.14em] text-mist">
            {formatSpec.format} · {playFormatSummary(formatSpec)}
          </p>
        ) : null}
        {warnings.map((w) => (
          <p key={w} className="mt-1.5 flex items-center gap-1.5 text-[12px] text-gold">
            <AlertTriangle className="size-3.5 shrink-0" /> {w}
          </p>
        ))}
      </div>

      {players.length === 0 ? (
        <div className="rounded-2xl border border-border bg-card/40 p-6 text-center text-sm text-mist">
          Build the season roster first — a team sheet can only name registered players.
        </div>
      ) : (
        <>
          <Football11v11Pitch
            roster={players.map((p) => ({
              user_id: p.user_id,
              shirt_number: p.shirt_number ?? null,
              position: p.position ?? null,
              display_name: p.profiles?.display_name ?? "Player",
              avatar_url: p.profiles?.avatar_url ?? null,
            }))}
            selection={selection}
            canEdit={canEdit}
            onSwap={swapPlayers}
          />
          <ul className="divide-y divide-border/60 overflow-hidden rounded-2xl border border-border">
          {players.map((p) => {
            const isNamed = selection.has(p.user_id);
            const isStarter = selection.get(p.user_id) !== false;
            return (
              <li key={p.user_id} className="flex items-center gap-3 bg-card/60 px-3 py-2.5">
                <button
                  type="button"
                  onClick={() => toggle(p.user_id)}
                  disabled={!canEdit}
                  aria-pressed={isNamed}
                  className={`grid size-7 shrink-0 place-items-center rounded-md border transition-colors disabled:opacity-50 ${
                    isNamed
                      ? "border-emerald-glow bg-emerald-glow/20 text-emerald-glow"
                      : "border-border text-transparent"
                  }`}
                >
                  <Check className="size-4" />
                </button>

                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm text-pearl">
                    {p.shirt_number != null && (
                      <span className="mr-1.5 font-mono tabular-nums text-mist">
                        {p.shirt_number}
                      </span>
                    )}
                    {p.profiles?.display_name ?? "Player"}
                  </p>
                  <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-mist">
                    {p.position ?? "No position"}
                  </p>
                </div>

                {isNamed && (
                  <div className="flex shrink-0 overflow-hidden rounded-full border border-border">
                    {(["Start", "Bench"] as const).map((label) => {
                      const wantStarter = label === "Start";
                      const active = isStarter === wantStarter;
                      return (
                        <button
                          key={label}
                          type="button"
                          disabled={!canEdit}
                          onClick={() => setStarter(p.user_id, wantStarter)}
                          className={`px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.16em] disabled:opacity-50 ${
                            active ? "bg-emerald-glow/20 text-emerald-glow" : "text-mist"
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                )}
              </li>
            );
          })}
          </ul>
        </>
      )}

      {squad.data?.canManage && (
        <div className="flex gap-2">
          <button
            type="button"
            disabled={!canEdit || save.isPending || !dirty}
            onClick={() => save.mutate()}
            className="flex-1 rounded-xl bg-gradient-emerald py-2.5 text-[11px] font-bold uppercase tracking-[0.2em] text-primary-foreground shadow-emerald-soft disabled:opacity-50"
          >
            {save.isPending ? <Loader2 className="mx-auto size-4 animate-spin" /> : "Save team sheet"}
          </button>
          <button
            type="button"
            disabled={lock.locked || doLock.isPending || dirty || named.length === 0}
            onClick={() => {
              if (window.confirm("Lock this squad? It cannot be changed afterwards."))
                doLock.mutate();
            }}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-gold/40 bg-gold/10 px-4 text-[11px] font-bold uppercase tracking-[0.2em] text-gold disabled:opacity-50"
          >
            <Lock className="size-3.5" /> Lock
          </button>
        </div>
      )}

      {dirty && !lock.locked && (
        <p className="text-center text-[12px] text-gold">Unsaved changes — save before locking.</p>
      )}
      {lock.locked && (
        <p className="text-center text-[12px] text-mist">
          {lock.reason === "captain_locked"
            ? "You locked this squad. Ask the organizer to reopen it."
            : "Kick-off is close — squads are final."}
        </p>
      )}
    </div>
  );
}
