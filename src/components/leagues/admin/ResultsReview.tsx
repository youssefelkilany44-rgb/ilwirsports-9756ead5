/**
 * Spec 024 US3 (T027, FR-020, FR-021, SC-006, SC-009): staff sheet review (stage 4) and the shared
 * queue behind dispute resolution (stage 5, Disputes.tsx). Every decision calls
 * league_staff_decide_sheet (M2, T029) and carries a reason of at least 8 characters, checked live here
 * and again on the server. Copy is local English until it moves to i18n resources.
 */
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { decisionReasonMessage, validateDecisionReason } from "@/lib/leagues/decision-reason";
import {
  CAPTAIN_ENTRY_KINDS,
  KIND_MESSAGE,
  MATCH_ENTRY_MINUTE_MAX,
  MATCH_ENTRY_NOTE_MAX,
  MINUTE_MESSAGE,
  NOTE_MESSAGE,
} from "@/lib/leagues/match-entry-validation";

export type SheetMode = "review" | "disputes";
export type DecisionAction = "confirm" | "uphold" | "amend" | "void";

export interface SheetFixture {
  id: string;
  round: number;
  status: string;
  sheet_status: string | null;
  home_score: number | null;
  away_score: number | null;
  home_team_id: string;
  away_team_id: string;
  home_name: string;
  away_name: string;
  sheet_dispute_note: string | null;
}

export interface SheetEvent {
  id: string;
  team_id: string;
  user_id: string;
  kind: string;
  minute: number | null;
  note: string | null;
}

export interface SquadPlayer {
  team_id: string;
  user_id: string;
}

export interface AmendRow {
  key: number;
  side: "home" | "away";
  userId: string;
  kind: string;
  minute: string;
  note: string;
}

export interface AmendPayload {
  home_score: number;
  away_score: number;
  events: Array<{
    side: "home" | "away";
    user_id: string;
    kind: string;
    minute: number | null;
    note: string | null;
  }>;
}

// i18n: move to resources
const COPY = {
  review: {
    title: "Results review",
    intro:
      "Captains enter their own events. Confirm a sheet, amend anything in it, or void the match. Only confirmed sheets change the table.",
    listLabel: "Matches to review",
    emptyTitle: "Nothing to review",
    emptyBody: "No played match is waiting for a sheet decision.",
  },
  disputes: {
    title: "Disputes",
    intro:
      "A captain disputed a sheet. Uphold the submitted sheet, amend it, or void the match. Each decision needs a reason.",
    listLabel: "Disputed sheets",
    emptyTitle: "No open disputes",
    emptyBody: "Every sheet in this league is settled.",
  },
  loading: "Loading sheets…",
  loadError: "Could not load the sheets. Check your connection and try again.",
  retry: "Try again",
  reasonLabel: "Reason for this decision",
  reasonHint: "At least 8 characters. Saved with the decision in the audit log.",
  actionsLabel: "Decisions",
  confirm: "Confirm sheet",
  uphold: "Uphold submitted sheet",
  amend: "Amend sheet",
  amendSave: "Save amendment",
  amendCancel: "Cancel amendment",
  voidMatch: "Void match",
  addEvent: "Add event",
  saveFailed: "Could not save this decision. Nothing changed.",
  noEvents: "No events recorded yet.",
  captainNote: "Captain's note",
  eventsLabel: "Recorded events",
  pickPlayer: "Choose a player",
  noSquad: "No squad named for this side yet",
  scoreMessage: "Scores must be whole numbers from 0 to 99.",
  playerMessage: "Choose a player for every event.",
  success: {
    confirm: "Sheet confirmed. The table is updated from this scoreline.",
    uphold: "Dispute upheld. The submitted sheet is confirmed.",
    amend: "Amendment saved. The sheet is confirmed.",
    void: "Match voided. It counts for neither team.",
  } as Record<DecisionAction, string>,
  kinds: {
    goal: "Goal",
    own_goal: "Own goal",
    assist: "Assist",
    yellow: "Yellow card",
    red: "Red card",
  } as Record<string, string>,
};

// ---------------------------------------------------------------------------
// Pure rules
// ---------------------------------------------------------------------------

/** Review lists every played match. Disputes lists only disputed sheets. */
export function sheetsForMode(fixtures: readonly SheetFixture[], mode: SheetMode): SheetFixture[] {
  return fixtures.filter((f) =>
    mode === "disputes" ? f.sheet_status === "disputed" : f.status === "played",
  );
}

/** Which decisions a staff member may take on one sheet. A confirmed sheet cannot be confirmed again. */
export function actionsFor(
  mode: SheetMode,
  fixture: Pick<SheetFixture, "sheet_status">,
): DecisionAction[] {
  if (mode === "disputes") return ["uphold", "amend", "void"];
  return fixture.sheet_status === "confirmed" ? ["amend", "void"] : ["confirm", "amend", "void"];
}

function parseScore(text: string): number | null {
  const trimmed = text.trim();
  if (!/^\d{1,2}$/.test(trimmed)) return null;
  const n = Number(trimmed);
  return n <= 99 ? n : null;
}

function parseMinute(text: string): number | null | "invalid" {
  const trimmed = text.trim();
  if (trimmed === "") return null;
  if (!/^\d{1,3}$/.test(trimmed)) return "invalid";
  const n = Number(trimmed);
  return n <= MATCH_ENTRY_MINUTE_MAX ? n : "invalid";
}

/**
 * The amend payload for league_staff_decide_sheet. Refuses what the server would refuse, with the same
 * English messages, so the first refusal the staff member sees is the one the server would give.
 */
export function buildAmendPayload(input: {
  homeScore: string;
  awayScore: string;
  rows: readonly AmendRow[];
}): { ok: true; value: AmendPayload } | { ok: false; error: string } {
  const home = parseScore(input.homeScore);
  const away = parseScore(input.awayScore);
  if (home === null || away === null) return { ok: false, error: COPY.scoreMessage };

  const events: AmendPayload["events"] = [];
  for (const row of input.rows) {
    if (!row.userId) return { ok: false, error: COPY.playerMessage };
    if (!(CAPTAIN_ENTRY_KINDS as readonly string[]).includes(row.kind)) {
      return { ok: false, error: KIND_MESSAGE };
    }
    const minute = parseMinute(row.minute);
    if (minute === "invalid") return { ok: false, error: MINUTE_MESSAGE };
    const note = row.note.trim();
    if (Array.from(note).length > MATCH_ENTRY_NOTE_MAX) return { ok: false, error: NOTE_MESSAGE };
    events.push({
      side: row.side,
      user_id: row.userId,
      kind: row.kind,
      minute,
      note: note === "" ? null : note,
    });
  }
  return { ok: true, value: { home_score: home, away_score: away, events } };
}

function statusLabel(f: SheetFixture): string {
  switch (f.sheet_status ?? "confirmed") {
    case "disputed":
      return "Disputed";
    case "pending_confirm":
      return "Awaiting captain confirmation";
    case "draft":
      return "Not submitted";
    default:
      return "Confirmed";
  }
}

function scoreText(f: SheetFixture): string {
  return f.home_score === null || f.away_score === null
    ? "vs"
    : `${f.home_score} — ${f.away_score}`;
}

// ---------------------------------------------------------------------------
// Data: typed loosely, because the M2 RPC and the staff reads are not in the generated types yet.
// ---------------------------------------------------------------------------

type Result<T> = { data: T | null; error: { message: string } | null };

interface Chain extends PromiseLike<Result<unknown>> {
  select(columns: string): Chain;
  eq(column: string, value: unknown): Chain;
  in(column: string, values: unknown[]): Chain;
  order(column: string, options: { ascending: boolean }): Chain;
}

interface LooseClient {
  from(table: string): Chain;
  rpc(name: string, args: Record<string, unknown>): PromiseLike<Result<unknown>>;
}

const db = supabase as unknown as LooseClient;

interface RawFixture {
  id: string;
  round: number;
  status: string;
  sheet_status: string | null;
  home_score: number | null;
  away_score: number | null;
  home_team_id: string;
  away_team_id: string;
  sheet_dispute_note: string | null;
  home: { name: string } | null;
  away: { name: string } | null;
}

const FIXTURE_COLUMNS =
  "id, season_id, round, status, sheet_status, home_score, away_score, home_team_id, away_team_id, sheet_dispute_note, home:home_team_id(name), away:away_team_id(name)";

function sheetsKey(leagueId: string) {
  return ["league-staff", "sheets", leagueId] as const;
}

async function loadSheetFixtures(leagueId: string): Promise<SheetFixture[]> {
  const seasons = (await db
    .from("league_seasons")
    .select("id")
    .eq("league_id", leagueId)) as Result<Array<{ id: string }>>;
  if (seasons.error) throw new Error(seasons.error.message);
  const seasonIds = (seasons.data ?? []).map((s) => s.id);
  if (seasonIds.length === 0) return [];

  const res = (await db
    .from("league_fixtures")
    .select(FIXTURE_COLUMNS)
    .in("season_id", seasonIds)
    .order("round", { ascending: true })) as Result<RawFixture[]>;
  if (res.error) throw new Error(res.error.message);

  return (res.data ?? []).map((r) => ({
    id: r.id,
    round: r.round,
    status: r.status,
    sheet_status: r.sheet_status,
    home_score: r.home_score,
    away_score: r.away_score,
    home_team_id: r.home_team_id,
    away_team_id: r.away_team_id,
    home_name: r.home?.name ?? "Home",
    away_name: r.away?.name ?? "Away",
    sheet_dispute_note: r.sheet_dispute_note,
  }));
}

interface SheetDetail {
  events: SheetEvent[];
  squad: SquadPlayer[];
  names: Record<string, string>;
}

async function loadSheetDetail(fixtureId: string): Promise<SheetDetail> {
  const [eventsRes, squadRes] = await Promise.all([
    db
      .from("league_match_events")
      .select("id, team_id, user_id, kind, minute, note")
      .eq("fixture_id", fixtureId)
      .order("minute", { ascending: true }),
    db.from("league_fixture_squads").select("team_id, user_id").eq("fixture_id", fixtureId),
  ]);
  const events = eventsRes as Result<SheetEvent[]>;
  const squad = squadRes as Result<SquadPlayer[]>;
  if (events.error) throw new Error(events.error.message);
  if (squad.error) throw new Error(squad.error.message);

  const userIds = [
    ...new Set([
      ...(events.data ?? []).map((e) => e.user_id),
      ...(squad.data ?? []).map((p) => p.user_id),
    ]),
  ];
  const names: Record<string, string> = {};
  if (userIds.length > 0) {
    const profiles = (await db
      .from("profiles")
      .select("id, display_name")
      .in("id", userIds)) as Result<Array<{ id: string; display_name: string | null }>>;
    // Names are best effort: a failed name read shows "Player", it never hides the sheet.
    if (!profiles.error) {
      for (const p of profiles.data ?? []) names[p.id] = p.display_name ?? "Player";
    }
  }

  return { events: events.data ?? [], squad: squad.data ?? [], names };
}

export interface DecideResult {
  ok: boolean;
  sheetStatus: string | null;
  error: string | null;
}

/** One decision through the M2 RPC. A refusal comes back as ok:false with the server's safe message. */
export async function decideSheet(input: {
  fixtureId: string;
  action: DecisionAction;
  reason: string;
  events: AmendPayload | null;
}): Promise<DecideResult> {
  const res = await db.rpc("league_staff_decide_sheet", {
    p_fixture_id: input.fixtureId,
    p_action: input.action,
    p_reason: input.reason,
    p_events: input.events,
  });
  if (res.error) return { ok: false, sheetStatus: null, error: res.error.message };
  const data = (res.data ?? {}) as { sheet_status?: string };
  return { ok: true, sheetStatus: data.sheet_status ?? null, error: null };
}

function rowsFromEvents(events: readonly SheetEvent[], fixture: SheetFixture): AmendRow[] {
  return events.map((e, index) => ({
    key: index + 1,
    side: e.team_id === fixture.home_team_id ? "home" : "away",
    userId: e.user_id,
    kind: e.kind,
    minute: e.minute === null ? "" : String(e.minute),
    note: e.note ?? "",
  }));
}

// ---------------------------------------------------------------------------
// Components
// ---------------------------------------------------------------------------

export function SheetQueue({ leagueId, mode }: { leagueId: string; mode: SheetMode }) {
  const query = useQuery({
    queryKey: sheetsKey(leagueId),
    queryFn: () => loadSheetFixtures(leagueId),
  });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const headingId = useId();
  const copy = COPY[mode];

  let body: ReactNode;
  if (query.isPending) {
    body = (
      <p
        role="status"
        className="rounded-2xl border border-border bg-card p-4 text-sm text-muted-foreground"
      >
        {COPY.loading}
      </p>
    );
  } else if (query.isError) {
    body = (
      <div
        role="alert"
        className="space-y-3 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-100"
      >
        <p>{COPY.loadError}</p>
        <Button
          type="button"
          variant="outline"
          className="min-h-[44px] motion-reduce:transition-none"
          onClick={() => void query.refetch()}
        >
          {COPY.retry}
        </Button>
      </div>
    );
  } else {
    const rows = sheetsForMode(query.data ?? [], mode);
    if (rows.length === 0) {
      body = (
        <div className="rounded-2xl border border-border bg-card/40 p-6 text-center">
          <p className="text-sm font-medium text-foreground">{copy.emptyTitle}</p>
          <p className="mt-1 text-sm text-muted-foreground">{copy.emptyBody}</p>
        </div>
      );
    } else {
      const selected = rows.find((r) => r.id === selectedId) ?? null;
      body = (
        <>
          <ul aria-label={copy.listLabel} className="space-y-2">
            {rows.map((f) => (
              <li key={f.id}>
                <button
                  type="button"
                  aria-pressed={selected?.id === f.id}
                  onClick={() => {
                    setSelectedId(f.id);
                    setNotice(null);
                  }}
                  className="flex min-h-[44px] w-full items-center justify-between gap-3 rounded-xl border border-border bg-card px-3 py-2 text-left text-sm motion-reduce:transition-none aria-[pressed=true]:border-primary"
                >
                  <span className="min-w-0">
                    <span className="block truncate font-medium text-foreground">
                      {`Round ${f.round}: ${f.home_name} ${scoreText(f)} ${f.away_name}`}
                    </span>
                    <span className="block text-xs text-muted-foreground">{statusLabel(f)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {selected && (
            <DecisionPanel
              key={selected.id}
              leagueId={leagueId}
              mode={mode}
              fixture={selected}
              onDecided={(message) => setNotice(message)}
            />
          )}
        </>
      );
    }
  }

  return (
    <section aria-labelledby={headingId} className="space-y-4">
      <header className="space-y-1">
        <h2 id={headingId} className="text-base font-semibold text-foreground">
          {copy.title}
        </h2>
        <p className="text-sm text-muted-foreground">{copy.intro}</p>
      </header>
      {notice && (
        <p
          role="status"
          className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-100"
        >
          {notice}
        </p>
      )}
      {body}
    </section>
  );
}

function DecisionPanel({
  leagueId,
  mode,
  fixture,
  onDecided,
}: {
  leagueId: string;
  mode: SheetMode;
  fixture: SheetFixture;
  onDecided: (message: string) => void;
}) {
  const queryClient = useQueryClient();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const baseId = useId();
  const reasonId = `${baseId}-reason`;
  const reasonHintId = `${baseId}-reason-hint`;
  const reasonErrorId = `${baseId}-reason-error`;
  const homeScoreId = `${baseId}-home-score`;
  const awayScoreId = `${baseId}-away-score`;

  const detail = useQuery({
    queryKey: ["league-staff", "sheet-detail", fixture.id],
    queryFn: () => loadSheetDetail(fixture.id),
  });

  const [reason, setReason] = useState("");
  const [editing, setEditing] = useState(false);
  const [rows, setRows] = useState<AmendRow[] | null>(null);
  const [homeScore, setHomeScore] = useState(String(fixture.home_score ?? 0));
  const [awayScore, setAwayScore] = useState(String(fixture.away_score ?? 0));
  const [formError, setFormError] = useState<string | null>(null);

  // Editor rows are seeded once, from the recorded events, when they arrive.
  useEffect(() => {
    if (detail.data && rows === null) setRows(rowsFromEvents(detail.data.events, fixture));
  }, [detail.data, rows, fixture]);

  // The decision panel takes focus when it opens, so keyboard and screen reader users land on it.
  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  const reasonCheck = validateDecisionReason(reason);
  const reasonError =
    reason.trim().length > 0 && !reasonCheck.ok ? decisionReasonMessage(reasonCheck.error) : null;

  const decide = useMutation({
    mutationFn: (input: { action: DecisionAction; events: AmendPayload | null; reason: string }) =>
      decideSheet({ fixtureId: fixture.id, ...input }),
    onSuccess: (result, input) => {
      if (!result.ok) {
        setFormError(result.error ?? COPY.saveFailed);
        return;
      }
      void queryClient.invalidateQueries({ queryKey: sheetsKey(leagueId) });
      onDecided(COPY.success[input.action]);
    },
    onError: () => setFormError(COPY.saveFailed),
  });

  const run = (action: DecisionAction) => {
    setFormError(null);
    if (!reasonCheck.ok) {
      setFormError(decisionReasonMessage(reasonCheck.error));
      return;
    }
    let events: AmendPayload | null = null;
    if (action === "amend") {
      const built = buildAmendPayload({ homeScore, awayScore, rows: rows ?? [] });
      if (!built.ok) {
        setFormError(built.error);
        return;
      }
      events = built.value;
    }
    decide.mutate({ action, events, reason: reasonCheck.reason });
  };

  const actions = actionsFor(mode, fixture);
  const busy = decide.isPending;
  const canDecide = reasonCheck.ok && !busy;

  const updateRow = (key: number, patch: Partial<AmendRow>) =>
    setRows((current) => (current ?? []).map((r) => (r.key === key ? { ...r, ...patch } : r)));

  const squadFor = (side: "home" | "away") => {
    const teamId = side === "home" ? fixture.home_team_id : fixture.away_team_id;
    return (detail.data?.squad ?? []).filter((p) => p.team_id === teamId);
  };

  return (
    <section
      aria-labelledby={`${baseId}-title`}
      aria-busy={busy}
      className="space-y-4 rounded-2xl border border-border bg-card p-4"
    >
      <h3
        id={`${baseId}-title`}
        ref={headingRef}
        tabIndex={-1}
        className="text-sm font-semibold text-foreground focus:outline-none"
      >
        {`Round ${fixture.round}: ${fixture.home_name} ${scoreText(fixture)} ${fixture.away_name}`}
      </h3>

      {mode === "disputes" && fixture.sheet_dispute_note && (
        <div className="space-y-1">
          <p className="text-xs font-medium text-muted-foreground">{COPY.captainNote}</p>
          <p className="text-sm text-foreground">{fixture.sheet_dispute_note}</p>
        </div>
      )}

      {detail.isPending && (
        <p role="status" className="text-sm text-muted-foreground">
          {COPY.loading}
        </p>
      )}
      {detail.isError && (
        <p role="alert" className="text-sm text-rose-200">
          {COPY.loadError}
        </p>
      )}

      {detail.data && !editing && (
        <div className="space-y-2">
          <p className="text-xs font-medium text-muted-foreground">{COPY.eventsLabel}</p>
          {detail.data.events.length === 0 ? (
            <p className="text-sm text-muted-foreground">{COPY.noEvents}</p>
          ) : (
            <ul aria-label={COPY.eventsLabel} className="space-y-1 text-sm text-foreground">
              {detail.data.events.map((e) => (
                <li key={e.id}>
                  {`${e.minute === null ? "—" : `${e.minute}'`} · ${COPY.kinds[e.kind] ?? e.kind} · ${detail.data.names[e.user_id] ?? "Player"}`}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div className="space-y-2">
        <label htmlFor={reasonId} className="block text-sm font-medium text-foreground">
          {COPY.reasonLabel}
        </label>
        <Textarea
          id={reasonId}
          rows={3}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          aria-invalid={reasonError ? "true" : "false"}
          aria-describedby={reasonError ? `${reasonHintId} ${reasonErrorId}` : reasonHintId}
          className="min-h-[44px] text-sm"
        />
        <p id={reasonHintId} className="text-xs text-muted-foreground">
          {COPY.reasonHint}
        </p>
        {reasonError && (
          <p id={reasonErrorId} aria-live="polite" className="text-xs text-rose-200">
            {reasonError}
          </p>
        )}
      </div>

      <div role="group" aria-label={COPY.actionsLabel} className="flex flex-wrap gap-2">
        {actions.includes("confirm") && (
          <Button
            type="button"
            className="min-h-[44px] motion-reduce:transition-none"
            disabled={!canDecide}
            onClick={() => run("confirm")}
          >
            {COPY.confirm}
          </Button>
        )}
        {actions.includes("uphold") && (
          <Button
            type="button"
            className="min-h-[44px] motion-reduce:transition-none"
            disabled={!canDecide}
            onClick={() => run("uphold")}
          >
            {COPY.uphold}
          </Button>
        )}
        <Button
          type="button"
          variant="outline"
          className="min-h-[44px] motion-reduce:transition-none"
          aria-expanded={editing}
          onClick={() => setEditing((v) => !v)}
        >
          {COPY.amend}
        </Button>
        <Button
          type="button"
          variant="destructive"
          className="min-h-[44px] motion-reduce:transition-none"
          disabled={!canDecide}
          onClick={() => run("void")}
        >
          {COPY.voidMatch}
        </Button>
      </div>

      {formError && (
        <p role="alert" className="text-sm text-rose-200">
          {formError}
        </p>
      )}

      {editing && rows && (
        <fieldset className="space-y-3 rounded-xl border border-border p-3">
          <legend className="px-1 text-sm font-semibold text-foreground">{COPY.amend}</legend>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label
                htmlFor={homeScoreId}
                className="block text-xs font-medium text-muted-foreground"
              >
                Home score
              </label>
              <input
                id={homeScoreId}
                type="number"
                inputMode="numeric"
                min={0}
                max={99}
                value={homeScore}
                onChange={(event) => setHomeScore(event.target.value)}
                className="min-h-[44px] w-full rounded-md border border-border bg-background px-3 text-sm text-foreground"
              />
            </div>
            <div className="space-y-1">
              <label
                htmlFor={awayScoreId}
                className="block text-xs font-medium text-muted-foreground"
              >
                Away score
              </label>
              <input
                id={awayScoreId}
                type="number"
                inputMode="numeric"
                min={0}
                max={99}
                value={awayScore}
                onChange={(event) => setAwayScore(event.target.value)}
                className="min-h-[44px] w-full rounded-md border border-border bg-background px-3 text-sm text-foreground"
              />
            </div>
          </div>

          {rows.map((row, index) => {
            const n = index + 1;
            const id = `${baseId}-row-${row.key}`;
            const squad = squadFor(row.side);
            return (
              <div key={row.key} className="grid gap-2 rounded-lg border border-border/60 p-2">
                <div className="space-y-1">
                  <label
                    htmlFor={`${id}-side`}
                    className="block text-xs font-medium text-muted-foreground"
                  >
                    {`Event ${n} side`}
                  </label>
                  <select
                    id={`${id}-side`}
                    value={row.side}
                    onChange={(event) =>
                      updateRow(row.key, {
                        side: event.target.value as "home" | "away",
                        userId: "",
                      })
                    }
                    className="min-h-[44px] w-full rounded-md border border-border bg-background px-3 text-sm text-foreground"
                  >
                    <option value="home">{fixture.home_name}</option>
                    <option value="away">{fixture.away_name}</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor={`${id}-player`}
                    className="block text-xs font-medium text-muted-foreground"
                  >
                    {`Event ${n} player`}
                  </label>
                  <select
                    id={`${id}-player`}
                    value={row.userId}
                    onChange={(event) => updateRow(row.key, { userId: event.target.value })}
                    className="min-h-[44px] w-full rounded-md border border-border bg-background px-3 text-sm text-foreground"
                  >
                    <option value="">{squad.length === 0 ? COPY.noSquad : COPY.pickPlayer}</option>
                    {squad.map((p) => (
                      <option key={p.user_id} value={p.user_id}>
                        {detail.data?.names[p.user_id] ?? "Player"}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <label
                      htmlFor={`${id}-kind`}
                      className="block text-xs font-medium text-muted-foreground"
                    >
                      {`Event ${n} kind`}
                    </label>
                    <select
                      id={`${id}-kind`}
                      value={row.kind}
                      onChange={(event) => updateRow(row.key, { kind: event.target.value })}
                      className="min-h-[44px] w-full rounded-md border border-border bg-background px-3 text-sm text-foreground"
                    >
                      {CAPTAIN_ENTRY_KINDS.map((k) => (
                        <option key={k} value={k}>
                          {COPY.kinds[k]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label
                      htmlFor={`${id}-minute`}
                      className="block text-xs font-medium text-muted-foreground"
                    >
                      {`Event ${n} minute`}
                    </label>
                    <input
                      id={`${id}-minute`}
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={MATCH_ENTRY_MINUTE_MAX}
                      value={row.minute}
                      onChange={(event) => updateRow(row.key, { minute: event.target.value })}
                      className="min-h-[44px] w-full rounded-md border border-border bg-background px-3 text-sm text-foreground"
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor={`${id}-note`}
                    className="block text-xs font-medium text-muted-foreground"
                  >
                    {`Event ${n} note`}
                  </label>
                  <input
                    id={`${id}-note`}
                    value={row.note}
                    maxLength={MATCH_ENTRY_NOTE_MAX}
                    onChange={(event) => updateRow(row.key, { note: event.target.value })}
                    className="min-h-[44px] w-full rounded-md border border-border bg-background px-3 text-sm text-foreground"
                  />
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  className="min-h-[44px] justify-self-start motion-reduce:transition-none"
                  aria-label={`Remove event ${n}`}
                  onClick={() =>
                    setRows((current) => (current ?? []).filter((r) => r.key !== row.key))
                  }
                >
                  Remove
                </Button>
              </div>
            );
          })}

          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              className="min-h-[44px] motion-reduce:transition-none"
              onClick={() =>
                setRows((current) => {
                  const list = current ?? [];
                  const nextKey = Math.max(0, ...list.map((r) => r.key)) + 1;
                  return [
                    ...list,
                    { key: nextKey, side: "home", userId: "", kind: "goal", minute: "", note: "" },
                  ];
                })
              }
            >
              {COPY.addEvent}
            </Button>
            <Button
              type="button"
              className="min-h-[44px] motion-reduce:transition-none"
              disabled={!canDecide}
              onClick={() => run("amend")}
            >
              {COPY.amendSave}
            </Button>
            <Button
              type="button"
              variant="ghost"
              className="min-h-[44px] motion-reduce:transition-none"
              onClick={() => setEditing(false)}
            >
              {COPY.amendCancel}
            </Button>
          </div>
        </fieldset>
      )}
    </section>
  );
}

/** Stage 4: review played matches, confirm or amend their sheets, or void them. */
export function ResultsReview({ leagueId }: { leagueId: string }) {
  return <SheetQueue leagueId={leagueId} mode="review" />;
}
