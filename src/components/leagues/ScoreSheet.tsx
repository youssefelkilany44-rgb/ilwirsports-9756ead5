/**
 * The matchday score sheet — who scored, who assisted, who was booked.
 *
 * A fixture carried two integers and nothing else, so a season could tell you
 * 3-1 and never who scored. Events are attribution only: the scoreline still
 * comes from the organizer's result entry, because `league_standings` is
 * derived from it and a mis-attributed goal must not move a table. When the
 * two disagree this screen says so rather than quietly picking one.
 */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  addMatchEvent,
  listMatchEvents,
  removeMatchEvent,
} from "@/lib/league-match-events.functions";
import { listTeamRoster } from "@/lib/league-roster.functions";
import { SheetSignOff } from "@/components/leagues/SheetSignOff";
import {
  MATCH_EVENT_KINDS,
  MATCH_EVENT_LABEL,
  disciplineWarnings,
  goalsByTeam,
  playerLineLabel,
  playerLines,
  scoreSheetMismatch,
  type MatchEventKind,
} from "@/lib/league-match-events";

const KIND_TONE: Record<MatchEventKind, string> = {
  goal: "border-emerald-glow/40 bg-emerald-glow/10 text-emerald-glow",
  own_goal: "border-destructive/40 bg-destructive/10 text-destructive",
  assist: "border-border bg-card text-mist",
  yellow: "border-gold/45 bg-gold/10 text-gold",
  red: "border-destructive/45 bg-destructive/15 text-destructive",
  substitution: "border-primary/40 bg-primary/10 text-primary",
};

export function ScoreSheet({
  fixtureId,
  homeTeamId,
  awayTeamId,
  homeName,
  awayName,
}: {
  fixtureId: string;
  homeTeamId: string;
  awayTeamId: string;
  homeName: string;
  awayName: string;
}) {
  const qc = useQueryClient();
  const listFn = useServerFn(listMatchEvents);
  const addFn = useServerFn(addMatchEvent);
  const removeFn = useServerFn(removeMatchEvent);
  const rosterFn = useServerFn(listTeamRoster);

  const [side, setSide] = useState<"home" | "away">("home");
  const [kind, setKind] = useState<MatchEventKind>("goal");
  const [playerId, setPlayerId] = useState("");
  const [minute, setMinute] = useState("");
  const [subNote, setSubNote] = useState("");

  const teamId = side === "home" ? homeTeamId : awayTeamId;

  const sheet = useQuery({
    queryKey: ["league-events", fixtureId],
    queryFn: () => listFn({ data: { fixture_id: fixtureId } }),
  });
  const roster = useQuery({
    queryKey: ["league-roster", teamId],
    queryFn: () => rosterFn({ data: { team_id: teamId } }),
  });

  const add = useMutation({
    mutationFn: () =>
      addFn({
        data: {
          fixture_id: fixtureId,
          team_id: teamId,
          user_id: playerId,
          kind,
          minute: minute.trim() === "" ? null : Number(minute),
          note: kind === "substitution" ? subNote.trim() || undefined : undefined,
        },
      }),
    onSuccess: () => {
      setMinute("");
      setSubNote("");
      qc.invalidateQueries({ queryKey: ["league-events", fixtureId] });
      toast.success(`${MATCH_EVENT_LABEL[kind]} recorded`);
    },
    onError: (e: any) => toast.error(e?.message ?? "Could not record that"),
  });

  const remove = useMutation({
    mutationFn: (eventId: string) =>
      removeFn({ data: { fixture_id: fixtureId, event_id: eventId } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["league-events", fixtureId] }),
    onError: (e: any) => toast.error(e?.message ?? "Could not remove that"),
  });

  if (sheet.isLoading) {
    return (
      <div className="grid place-items-center rounded-2xl border border-border bg-card/40 py-10">
        <Loader2 className="size-5 animate-spin text-mist" />
      </div>
    );
  }

  const events = sheet.data?.events ?? [];
  const fixture = sheet.data?.fixture;
  const canManage = sheet.data?.canManage ?? false;
  // Once a sheet is submitted the trigger refuses every write to its events, so
  // the editor closes with it rather than offering a button that will fail.
  const sheetFrozen =
    fixture?.sheetStatus === "pending_confirm" || fixture?.sheetStatus === "confirmed";
  const canEdit = canManage && !sheetFrozen;
  const goals = goalsByTeam(events, homeTeamId, awayTeamId);
  const mismatch = scoreSheetMismatch({
    events,
    homeTeamId,
    awayTeamId,
    homeScore: fixture?.homeScore,
    awayScore: fixture?.awayScore,
  });
  const lines = playerLines(events);
  const doubleYellows = disciplineWarnings(lines);
  const nameOf = (userId: string) =>
    events.find((e) => e.user_id === userId)?.profiles?.display_name ?? "Player";

  return (
    <div className="space-y-3">
      <div className="rounded-2xl border border-border bg-card/40 px-4 py-3">
        <div className="flex items-baseline justify-between gap-3">
          <span className="min-w-0 truncate text-sm text-pearl">{homeName}</span>
          <span className="shrink-0 font-mono text-lg tabular-nums text-pearl">
            {goals.home}–{goals.away}
          </span>
          <span className="min-w-0 truncate text-right text-sm text-pearl">{awayName}</span>
        </div>
        <p className="mt-1 text-center font-mono text-[10px] uppercase tracking-[0.18em] text-mist">
          From the score sheet
        </p>
        {mismatch && (
          <p className="mt-2 flex items-start gap-1.5 text-[12px] text-gold">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0" /> {mismatch} The result is what
            counts for the table.
          </p>
        )}
        {doubleYellows.map((l) => (
          <p key={l.userId} className="mt-1.5 flex items-center gap-1.5 text-[12px] text-gold">
            <AlertTriangle className="size-3.5 shrink-0" /> {nameOf(l.userId)} has two yellows.
          </p>
        ))}
      </div>

      {fixture && fixture.status === "played" && (
        <SheetSignOff
          fixtureId={fixtureId}
          status={fixture.sheetStatus}
          homeConfirmedAt={fixture.homeSheetConfirmedAt}
          awayConfirmedAt={fixture.awaySheetConfirmedAt}
          disputeNote={fixture.sheetDisputeNote}
          homeCaptainId={fixture.homeCaptainId}
          awayCaptainId={fixture.awayCaptainId}
          homeName={homeName}
          awayName={awayName}
          myUserId={sheet.data?.myUserId}
          canOrganize={canManage}
        />
      )}

      {canEdit && (
        <div className="space-y-2 rounded-2xl border border-border bg-card/40 p-3">
          <div className="flex overflow-hidden rounded-full border border-border">
            {(
              [
                ["home", homeName],
                ["away", awayName],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setSide(key);
                  setPlayerId("");
                }}
                className={`flex-1 truncate px-3 py-2 text-[11px] font-bold uppercase tracking-[0.16em] ${
                  side === key ? "bg-emerald-glow/15 text-emerald-glow" : "text-mist"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {MATCH_EVENT_KINDS.map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setKind(k)}
                className={`rounded-full border px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.16em] ${
                  kind === k ? KIND_TONE[k] : "border-border text-mist"
                }`}
              >
                {MATCH_EVENT_LABEL[k]}
              </button>
            ))}
          </div>

          {kind === "substitution" && (
            <input
              value={subNote}
              onChange={(e) => setSubNote(e.target.value.slice(0, 200))}
              placeholder="Player going off (optional)"
              aria-label="Player going off"
              className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-pearl placeholder:text-mist outline-none focus:border-primary/50"
            />
          )}

          <div className="flex gap-2">
            <select
              value={playerId}
              onChange={(e) => setPlayerId(e.target.value)}
              className="min-w-0 flex-1 rounded-xl border border-border bg-background px-3 py-2.5 text-sm outline-none"
              aria-label={kind === "substitution" ? "Player coming on" : "Player"}
            >
              <option value="">
                {kind === "substitution" ? "Player coming on…" : "Choose a player…"}
              </option>
              {(roster.data?.players ?? []).map((p) => (
                <option key={p.user_id} value={p.user_id}>
                  {p.shirt_number != null ? `${p.shirt_number} · ` : ""}
                  {p.profiles?.display_name ?? "Player"}
                </option>
              ))}
            </select>
            <input
              value={minute}
              onChange={(e) => setMinute(e.target.value.replace(/\D/g, "").slice(0, 3))}
              placeholder="min"
              inputMode="numeric"
              aria-label="Minute"
              className="w-16 rounded-xl border border-border bg-background px-3 py-2.5 text-center font-mono text-sm tabular-nums outline-none"
            />
            <button
              type="button"
              disabled={!playerId || add.isPending}
              onClick={() => add.mutate()}
              className="grid size-11 shrink-0 place-items-center rounded-xl bg-gradient-emerald text-primary-foreground disabled:opacity-50"
              aria-label="Record"
            >
              {add.isPending ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Plus className="size-4" />
              )}
            </button>
          </div>
          {roster.data?.players.length === 0 && (
            <p className="text-[12px] text-gold">
              This team has no roster yet — add players in Team HQ before recording a score sheet.
            </p>
          )}
        </div>
      )}

      {events.length === 0 ? (
        <div className="rounded-2xl border border-border bg-card/40 p-6 text-center text-sm text-mist">
          Nothing recorded yet.
        </div>
      ) : (
        <ul className="divide-y divide-border/60 overflow-hidden rounded-2xl border border-border">
          {events.map((e) => (
            <li key={e.id} className="flex items-center gap-3 bg-card/60 px-3 py-2.5">
              <span className="w-9 shrink-0 text-right font-mono text-[13px] tabular-nums text-mist">
                {e.minute != null ? `${e.minute}'` : "—"}
              </span>
              <span
                className={`shrink-0 rounded-full border px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.14em] ${KIND_TONE[e.kind]}`}
              >
                {MATCH_EVENT_LABEL[e.kind]}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm text-pearl">
                  {e.profiles?.display_name ?? "Player"}
                </p>
                <p className="truncate font-mono text-[10px] uppercase tracking-[0.14em] text-mist">
                  {e.team_id === homeTeamId ? homeName : awayName}
                  {e.kind === "substitution" && e.note ? ` · for ${e.note}` : ""}
                </p>
              </div>
              {canEdit && (
                <button
                  type="button"
                  aria-label="Remove"
                  onClick={() => remove.mutate(e.id!)}
                  className="grid size-8 shrink-0 place-items-center rounded-lg border border-border text-destructive"
                >
                  <Trash2 className="size-3.5" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {lines.length > 0 && (
        <div className="rounded-2xl border border-border bg-card/40 p-3">
          <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.22em] text-mist">
            Contributions
          </p>
          <ul className="space-y-1.5">
            {lines.map((l) => (
              <li key={`${l.teamId}:${l.userId}`} className="flex items-baseline gap-2 text-[13px]">
                <span className="min-w-0 flex-1 truncate text-pearl">{nameOf(l.userId)}</span>
                <span className="shrink-0 font-mono text-[11px] text-mist">
                  {playerLineLabel(l)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
