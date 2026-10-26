/**
 * The captain's match report (024 / US2 / T023, T025).
 *
 * A captain enters goals, own goals, assists, yellow and red cards for their
 * OWN team, for players named in this fixture's squad. The other captain sees
 * the same list before anyone signs. Once the sheet is submitted the entry form
 * closes, and the captains sign or object with the existing SheetSignOff.
 *
 * Every refusal comes from the server (or the shared validator with the same
 * sentences) and is shown as an alert. Nothing is shown as saved until it is.
 */
import { useId, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, Check, Loader2, PenLine, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useI18n } from "@/lib/i18n";
import { SheetSignOff } from "@/components/leagues/SheetSignOff";
import {
  addMatchEvent,
  listMatchEvents,
  removeMatchEvent,
} from "@/lib/league-match-events.functions";
import { getFixtureSquad, listTeamRoster } from "@/lib/league-roster.functions";
import {
  CAPTAIN_ENTRY_KINDS,
  MATCH_ENTRY_MINUTE_MAX,
  MATCH_ENTRY_MINUTE_MIN,
  MATCH_ENTRY_NOTE_MAX,
  validateMatchEntry,
  type CaptainEntryKind,
} from "@/lib/leagues/match-entry-validation";
import { pendingSideFor, type LeagueSheetStatus } from "@/lib/league-sheet";

type Props = {
  fixtureId: string;
  /** The captain's own team. Only this team's events are writable here. */
  teamId: string;
  homeTeamId: string;
  awayTeamId: string;
  homeName: string;
  awayName: string;
  myUserId: string | null | undefined;
  /** False for a fixture that has not been played: no entry form is offered. */
  matchPlayed: boolean;
};

const EVENT_KEY: Record<CaptainEntryKind, string> = {
  goal: "league.captain.kind.goal",
  own_goal: "league.captain.kind.own_goal",
  assist: "league.captain.kind.assist",
  yellow: "league.captain.kind.yellow",
  red: "league.captain.kind.red",
};

export function CaptainMatchReport({
  fixtureId,
  teamId,
  homeTeamId,
  awayTeamId,
  homeName,
  awayName,
  myUserId,
  matchPlayed,
}: Props) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const listFn = useServerFn(listMatchEvents);
  const addFn = useServerFn(addMatchEvent);
  const removeFn = useServerFn(removeMatchEvent);
  const squadFn = useServerFn(getFixtureSquad);
  const rosterFn = useServerFn(listTeamRoster);
  const ids = useId();
  const messageOf = (e: unknown) => (e instanceof Error && e.message) || t("league.captain.error");

  const [kind, setKind] = useState<CaptainEntryKind>("goal");
  const [playerId, setPlayerId] = useState("");
  const [minute, setMinute] = useState("");
  const [note, setNote] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const sheet = useQuery({
    queryKey: ["league-events", fixtureId],
    queryFn: () => listFn({ data: { fixture_id: fixtureId } }),
  });
  const squad = useQuery({
    queryKey: ["league-fixture-squad", fixtureId, teamId],
    queryFn: () => squadFn({ data: { fixture_id: fixtureId, team_id: teamId } }),
  });
  const roster = useQuery({
    queryKey: ["league-roster", teamId],
    queryFn: () => rosterFn({ data: { team_id: teamId } }),
  });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["league-events", fixtureId] });
    qc.invalidateQueries({ queryKey: ["league-fixtures"] });
    qc.invalidateQueries({ queryKey: ["league-team-fixtures"] });
  };

  const add = useMutation({
    mutationFn: (v: {
      kind: CaptainEntryKind;
      userId: string;
      minute: number | null;
      note: string | null;
    }) =>
      addFn({
        data: {
          fixture_id: fixtureId,
          team_id: teamId,
          user_id: v.userId,
          kind: v.kind,
          minute: v.minute,
          note: v.note,
        },
      }),
    onSuccess: () => {
      setMinute("");
      setNote("");
      setFormError(null);
      setSaved(true);
      refresh();
    },
    onError: (e: unknown) => {
      setSaved(false);
      setFormError(messageOf(e));
    },
  });

  const remove = useMutation({
    mutationFn: (eventId: string) =>
      removeFn({ data: { fixture_id: fixtureId, event_id: eventId } }),
    onSuccess: () => {
      setSaved(false);
      refresh();
    },
    onError: (e: unknown) => setFormError(messageOf(e)),
  });

  if (sheet.isLoading || squad.isLoading || roster.isLoading) {
    return (
      <div
        role="status"
        className="grid place-items-center rounded-2xl border border-border bg-card/40 py-10"
      >
        <Loader2
          className="size-5 animate-spin text-mist motion-reduce:animate-none"
          aria-hidden="true"
        />
        <span className="sr-only">{t("league.captain.loading")}</span>
      </div>
    );
  }

  if (sheet.isError || squad.isError || roster.isError || !sheet.data) {
    return (
      <div
        role="alert"
        className="rounded-2xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
      >
        {t("league.captain.loadFailed")}
      </div>
    );
  }

  const data = sheet.data;
  const fixture = data.fixture;
  const status = (fixture.sheetStatus ?? "draft") as LeagueSheetStatus;
  const frozen = status === "pending_confirm" || status === "confirmed";
  const squadIds = (squad.data?.squad ?? []).map((s) => s.user_id);
  const names = new Map<string, string>();
  for (const p of roster.data?.players ?? []) {
    if (p.profiles?.display_name) names.set(p.user_id, p.profiles.display_name);
  }
  const nameOf = (userId: string, fallback?: string | null) =>
    fallback || names.get(userId) || t("league.captain.player");
  const sideName = (team: string) => (team === homeTeamId ? homeName : awayName);

  const mySide = pendingSideFor({
    status,
    userId: myUserId,
    homeCaptainId: fixture.homeCaptainId,
    awayCaptainId: fixture.awayCaptainId,
    homeConfirmedAt: fixture.homeSheetConfirmedAt,
    awayConfirmedAt: fixture.awaySheetConfirmedAt,
  });
  const iAmHome = myUserId != null && myUserId === fixture.homeCaptainId;
  const iHaveSigned = iAmHome
    ? !!fixture.homeSheetConfirmedAt
    : myUserId != null && myUserId === fixture.awayCaptainId
      ? !!fixture.awaySheetConfirmedAt
      : false;

  let banner: { tone: "gold" | "emerald" | "destructive"; title: string; body: string } | null =
    null;
  if (status === "confirmed") {
    banner = { tone: "emerald", title: t("league.captain.signed"), body: "" };
  } else if (status === "disputed") {
    banner = {
      tone: "destructive",
      title: t("league.captain.dispute.title"),
      body: t("league.captain.dispute.body"),
    };
  } else if (status === "pending_confirm" && mySide) {
    banner = {
      tone: "gold",
      title: t("league.captain.confirm.title"),
      body: t("league.captain.confirm.body"),
    };
  } else if (status === "pending_confirm" && iHaveSigned) {
    banner = { tone: "gold", title: t("league.captain.awaiting"), body: "" };
  }

  const squadState: "notPlayed" | "locked" | "squadFirst" | "open" = !matchPlayed
    ? "notPlayed"
    : frozen
      ? "locked"
      : squadIds.length === 0
        ? "squadFirst"
        : "open";

  const submit = () => {
    setSaved(false);
    if (!playerId) {
      setFormError(t("league.captain.pickPlayer"));
      return;
    }
    const checked = validateMatchEntry({
      kind,
      userId: playerId,
      minute,
      note,
      squadUserIds: squadIds,
    });
    if (!checked.ok) {
      setFormError(checked.error);
      return;
    }
    setFormError(null);
    add.mutate(checked.value);
  };

  const bannerTone = {
    gold: "border-gold/40 bg-gold/10 text-gold",
    emerald: "border-emerald-glow/40 bg-emerald-glow/10 text-emerald-glow",
    destructive: "border-destructive/40 bg-destructive/10 text-destructive",
  } as const;

  return (
    <section aria-labelledby={`${ids}-title`} className="space-y-3">
      <header>
        <p className="text-[10px] uppercase tracking-[0.3em] text-emerald-glow">
          {t("league.captain.eyebrow")}
        </p>
        <h2 id={`${ids}-title`} className="font-display text-lg text-pearl">
          {t("league.captain.title")}
        </h2>
        <p className="text-[12px] text-mist">
          {homeName} · {awayName}
        </p>
      </header>

      {banner && (
        <div
          role="status"
          aria-live="polite"
          className={`rounded-2xl border px-4 py-3 ${bannerTone[banner.tone]}`}
        >
          <p className="text-[11px] font-bold uppercase tracking-[0.18em]">{banner.title}</p>
          {banner.body && <p className="mt-1 text-[12px] opacity-90">{banner.body}</p>}
        </div>
      )}

      <SheetSignOff
        fixtureId={fixtureId}
        status={status}
        homeConfirmedAt={fixture.homeSheetConfirmedAt}
        awayConfirmedAt={fixture.awaySheetConfirmedAt}
        disputeNote={fixture.sheetDisputeNote}
        homeCaptainId={fixture.homeCaptainId}
        awayCaptainId={fixture.awayCaptainId}
        homeName={homeName}
        awayName={awayName}
        myUserId={myUserId}
        canOrganize={false}
        onChanged={refresh}
      />

      {squad.data?.lock?.locked && (
        <p className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1 text-[11px] text-mist">
          <Check className="size-3.5 text-emerald-glow" aria-hidden="true" />
          {t("league.captain.squadLocked")}
        </p>
      )}

      {squadState === "notPlayed" && (
        <Notice
          title={t("league.captain.notPlayed.title")}
          body={t("league.captain.notPlayed.body")}
        />
      )}
      {squadState === "squadFirst" && (
        <Notice
          title={t("league.captain.squadFirst.title")}
          body={t("league.captain.squadFirst.body")}
        />
      )}
      {squadState === "locked" && (
        <Notice title={t("league.captain.locked.title")} body={t("league.captain.locked.body")} />
      )}

      {squadState === "open" && (
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
          className="space-y-3 rounded-2xl border border-border bg-card/40 p-4"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor={`${ids}-kind`}
                className="text-[11px] font-semibold uppercase tracking-[0.14em] text-mist"
              >
                {t("league.captain.kind")}
              </label>
              <select
                id={`${ids}-kind`}
                value={kind}
                onChange={(e) => setKind(e.target.value as CaptainEntryKind)}
                className="min-h-11 w-full rounded-xl border border-border bg-background px-3 text-sm text-pearl"
              >
                {CAPTAIN_ENTRY_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {t(EVENT_KEY[k])}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label
                htmlFor={`${ids}-player`}
                className="text-[11px] font-semibold uppercase tracking-[0.14em] text-mist"
              >
                {t("league.captain.player")}
              </label>
              <select
                id={`${ids}-player`}
                value={playerId}
                onChange={(e) => setPlayerId(e.target.value)}
                className="min-h-11 w-full rounded-xl border border-border bg-background px-3 text-sm text-pearl"
              >
                <option value="">{t("league.captain.pickPlayer")}</option>
                {squadIds.map((uid) => (
                  <option key={uid} value={uid}>
                    {nameOf(uid)}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label
                htmlFor={`${ids}-minute`}
                className="text-[11px] font-semibold uppercase tracking-[0.14em] text-mist"
              >
                {t("league.captain.minute")}
              </label>
              <input
                id={`${ids}-minute`}
                type="number"
                inputMode="numeric"
                min={MATCH_ENTRY_MINUTE_MIN}
                max={MATCH_ENTRY_MINUTE_MAX}
                value={minute}
                onChange={(e) => setMinute(e.target.value)}
                aria-describedby={`${ids}-minute-hint`}
                className="min-h-11 w-full rounded-xl border border-border bg-background px-3 text-sm text-pearl"
              />
              <p id={`${ids}-minute-hint`} className="text-[11px] text-mist">
                {t("league.captain.minuteHint")}
              </p>
            </div>
            <div className="space-y-1.5">
              <label
                htmlFor={`${ids}-note`}
                className="text-[11px] font-semibold uppercase tracking-[0.14em] text-mist"
              >
                {t("league.captain.note")}
              </label>
              <input
                id={`${ids}-note`}
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                aria-describedby={`${ids}-note-hint`}
                className="min-h-11 w-full rounded-xl border border-border bg-background px-3 text-sm text-pearl"
              />
              <p id={`${ids}-note-hint`} className="text-[11px] text-mist">
                {t("league.captain.noteHint")}
              </p>
            </div>
          </div>

          {formError && (
            <p role="alert" className="flex items-start gap-1.5 text-[12px] text-destructive">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
              {formError}
            </p>
          )}
          {saved && !formError && (
            <p role="status" aria-live="polite" className="text-[12px] text-emerald-glow">
              {t("league.captain.saved")}
            </p>
          )}

          <button
            type="submit"
            disabled={add.isPending}
            className="min-h-11 w-full rounded-xl bg-gradient-emerald px-4 text-[11px] font-bold uppercase tracking-[0.2em] text-primary-foreground disabled:opacity-50"
          >
            {add.isPending ? (
              <Loader2
                className="mx-auto size-4 animate-spin motion-reduce:animate-none"
                aria-hidden="true"
              />
            ) : (
              t("league.captain.record")
            )}
          </button>
        </form>
      )}

      <div className="space-y-2">
        <h3 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-mist">
          {t("league.captain.eyebrow")}
        </h3>
        {data.events.length === 0 ? (
          <p className="rounded-2xl border border-border bg-card/40 px-4 py-3 text-sm text-mist">
            {t("league.captain.noEvents")}
          </p>
        ) : (
          <ul className="space-y-2">
            {data.events.map((ev) => {
              const own = ev.team_id === teamId;
              const canRemove = own && squadState === "open";
              return (
                <li
                  key={ev.id ?? `${ev.team_id}-${ev.user_id}-${ev.kind}-${ev.minute ?? ""}`}
                  className="flex min-h-11 items-center gap-2 rounded-xl border border-border bg-card/40 px-3 py-2"
                >
                  <PenLine className="size-3.5 shrink-0 text-mist" aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate text-sm text-pearl">
                    {t(EVENT_KEY[ev.kind as CaptainEntryKind] ?? "league.captain.kind.goal")}
                    {" · "}
                    {nameOf(ev.user_id, ev.profiles?.display_name)}
                    {" · "}
                    {sideName(ev.team_id)}
                    {ev.minute != null ? ` · ${ev.minute}'` : ""}
                  </span>
                  {canRemove && ev.id && (
                    <button
                      type="button"
                      aria-label={t("league.captain.remove")}
                      disabled={remove.isPending}
                      onClick={() => remove.mutate(ev.id as string)}
                      className="grid min-h-11 min-w-11 place-items-center rounded-lg text-mist hover:text-destructive disabled:opacity-50"
                    >
                      <Trash2 className="size-4" aria-hidden="true" />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}

function Notice({ title, body }: { title: string; body: string }) {
  return (
    <div role="status" className="rounded-2xl border border-border bg-card/40 px-4 py-3">
      <p className="text-sm font-semibold text-pearl">{title}</p>
      <p className="mt-1 text-[12px] text-mist">{body}</p>
    </div>
  );
}
