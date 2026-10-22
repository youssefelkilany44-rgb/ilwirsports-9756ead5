/**
 * /admin/leagues/$leagueId — manage one league: seasons (with editable
 * RM entry fee), divisions, players summary, archive, close-season.
 */
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import {
  adminGetLeague,
  adminUpdateLeague,
  adminUpdateSeason,
  adminArchiveLeague,
} from "@/lib/admin-leagues.functions";
import { createFlexSeason, closeFlexSeason } from "@/lib/flex-leagues.functions";
import { closeLeagueSeason, createSeason } from "@/lib/leagues.functions";
// 022 / LG / T033 — the one autoConfirmStaleMatchSheets lives with the sheet
// functions; leagues.functions no longer carries a second copy.
import { autoConfirmStaleMatchSheets } from "@/lib/league-sheet-confirm.functions";
import {
  voidFixture,
  listPostponementRequests,
  decidePostponement,
  notifySeasonCaptains,
} from "@/lib/league-postponement.functions";
import {
  getSeasonCloseReadiness,
  recordSeasonCloseOverride,
  executeSeasonCloseWithReadiness,
} from "@/lib/season-close-readiness.functions";
import { AdminSurfaceGuide } from "@/components/admin/AdminSurfaceGuide";
import { leagueFormatLabel, leagueTier } from "@/lib/competition-format";
import { ArrowLeft, Plus, Archive, RefreshCw, Save, CircleCheck, CircleAlert } from "lucide-react";

export const Route = createFileRoute("/admin/leagues/$leagueId")({
  component: AdminLeagueDetail,
});

function rmFromCents(c: number | null | undefined) {
  if (!c || c <= 0) return "";
  return (c / 100).toFixed(2);
}
function centsFromRm(s: string): number {
  const n = Number(s);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.round(n * 100);
}

function AdminLeagueDetail() {
  const { leagueId } = Route.useParams();
  const get = useServerFn(adminGetLeague);
  const qc = useQueryClient();
  const { data, isLoading, refetch, isFetching } = useQuery({
    queryKey: ["admin", "league", leagueId],
    queryFn: () => get({ data: { leagueId } }),
  });
  const [showCreateSeason, setShowCreateSeason] = useState(false);

  const archive = useServerFn(adminArchiveLeague);
  const archiveMut = useMutation({
    mutationFn: () => archive({ data: { leagueId } }),
    onSuccess: () => {
      toast.success("League archived");
      refetch();
    },
    onError: (e: any) => toast.error(e?.message ?? "Archive failed"),
  });

  if (isLoading) return <div className="p-6 text-foreground/60">Loading…</div>;
  if (!data?.league) return <div className="p-6 text-rose-200">League not found</div>;

  const L = data.league;
  return (
    <div className="mx-auto max-w-5xl space-y-6 p-6 pb-24">
      <div className="flex items-center justify-between">
        <Link
          to="/admin/leagues"
          className="inline-flex items-center gap-1 text-xs text-emerald-300 hover:text-muted-foreground"
        >
          <ArrowLeft className="h-3 w-3" /> All leagues
        </Link>
        <button
          onClick={() => refetch()}
          disabled={isFetching}
          className="inline-flex items-center gap-2 rounded-md border border-emerald-500/20 px-3 py-1.5 text-xs text-foreground hover:border-emerald-400/40"
        >
          <RefreshCw className={`h-3 w-3 ${isFetching ? "animate-spin" : ""}`} /> Refresh
        </button>
      </div>

      <header>
        <h1 className="font-display text-3xl font-black text-foreground">{L.name}</h1>
        <p className="mt-1 text-xs text-foreground/50">
          {L.sport} · {leagueFormatLabel(L.format)} · {L.status} · {L.city || "—"}{" "}
          {L.region ? `· ${L.region}` : ""}
        </p>
      </header>

      <AdminSurfaceGuide entryId="leagues-detail" />

      <section className="rounded-2xl border border-emerald-500/15 bg-card p-5">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-bold text-foreground">Seasons</h2>
          <button
            onClick={() => setShowCreateSeason(true)}
            className="inline-flex items-center gap-2 rounded-md bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-emerald-950 hover:bg-emerald-400"
            data-testid="create-season-cta"
          >
            <Plus className="h-3 w-3" /> New season
          </button>
        </div>

        <div className="mt-4 space-y-3">
          {data.seasons.length === 0 && (
            <p className="text-sm text-foreground/50">No seasons yet.</p>
          )}
          {data.seasons.map((s: any) => (
            <SeasonRow
              key={s.id}
              season={s}
              leagueId={leagueId}
              format={L.format}
              onChanged={() => qc.invalidateQueries({ queryKey: ["admin", "league", leagueId] })}
            />
          ))}
        </div>
      </section>

      <section className="rounded-2xl border border-emerald-500/15 bg-card p-5">
        <h2 className="font-display text-lg font-bold text-foreground">Divisions</h2>
        <ul className="mt-3 grid gap-2 sm:grid-cols-2">
          {data.divisions.map((d: any) => (
            <li
              key={d.id}
              className="rounded-md border border-emerald-500/15 px-3 py-2 text-sm text-foreground"
            >
              <span className="font-semibold text-foreground">{d.code}</span> · {d.name}
              <span className="ml-2 text-xs text-muted-foreground">
                {d.min_rating ?? "—"}–{d.max_rating ?? "∞"}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-2xl border border-rose-500/15 bg-rose-500/5 p-5">
        <h2 className="font-display text-sm font-bold text-rose-100">Danger zone</h2>
        <p className="mt-1 text-xs text-rose-200/70">
          Archive hides the league from public discovery; seasons & data are kept.
        </p>
        <button
          onClick={() => archiveMut.mutate()}
          disabled={archiveMut.isPending || L.status === "archived"}
          className="mt-3 inline-flex items-center gap-2 rounded-md border border-rose-400/40 px-3 py-1.5 text-xs text-rose-100 hover:bg-rose-500/10 disabled:opacity-50"
        >
          <Archive className="h-3 w-3" /> {L.status === "archived" ? "Archived" : "Archive league"}
        </button>
      </section>

      {showCreateSeason && (
        <CreateSeasonSheet
          leagueId={leagueId}
          format={L.format}
          onClose={() => setShowCreateSeason(false)}
          onCreated={() => {
            setShowCreateSeason(false);
            qc.invalidateQueries({ queryKey: ["admin", "league", leagueId] });
          }}
        />
      )}
    </div>
  );
}

function SeasonRow({
  season,
  onChanged,
  leagueId,
  format,
}: {
  season: any;
  onChanged: () => void;
  leagueId: string;
  format?: string;
}) {
  const update = useServerFn(adminUpdateSeason);
  const isFlex = leagueTier(format) === "flex";
  const closeFlex = useServerFn(closeFlexSeason);
  const closeTeam = useServerFn(closeLeagueSeason);
  const close = isFlex ? closeFlex : closeTeam;
  const readinessFn = useServerFn(getSeasonCloseReadiness);
  const auditOverrideFn = useServerFn(recordSeasonCloseOverride);
  const [name, setName] = useState<string>(season.name);
  const [feeRm, setFeeRm] = useState<string>(rmFromCents(season.entry_fee_cents));
  const [status, setStatus] = useState<string>(season.status);
  const [maxTeams, setMaxTeams] = useState<string>(String(season.max_teams ?? 32));
  // The checklist runs while a close is actually possible (active season) and
  // re-reads after every mutation, so an overridden close can't hide behind a
  // stale "ready".
  const canClose = season.status === "active";
  const { data: readiness } = useQuery({
    queryKey: ["season-close-readiness", season.id],
    queryFn: () => readinessFn({ data: { season_id: season.id } }),
    enabled: canClose,
  });

  const saveMut = useMutation({
    mutationFn: () =>
      update({
        data: {
          seasonId: season.id,
          patch: {
            name: name.trim(),
            entry_fee_cents: centsFromRm(feeRm),
            max_teams: Math.max(2, Number(maxTeams) || 32),
            status: status as any,
          },
        },
      }),
    onSuccess: () => {
      toast.success("Season updated");
      onChanged();
    },
    onError: (e: any) => toast.error(e?.message ?? "Update failed"),
  });

  const closeMut = useMutation({
    // The close control STAYS ENABLED — the organiser may override. What an
    // override costs is a typed reason and an audit row naming EXACTLY what
    // was outstanding at the moment of override (the counts, not "forced").
    mutationFn: async () => {
      await executeSeasonCloseWithReadiness({
        seasonId: season.id,
        seasonName: season.name,
        readiness,
        closeFn: close,
        auditOverrideFn,
        promptOverrideReason: () => {
          const reason = (window.prompt ?? (() => null))(
            `This season is not finished. Type the season name to confirm the override.\n` +
              `Outstanding: ${readiness?.unplayedFixtures} unplayed fixture(s), ` +
              `${readiness?.disputedSheets.length} disputed sheet(s), ` +
              `${readiness?.playedWithoutConfirmedSheet} played without sign-off, ` +
              `${readiness?.unpaidTeams} unpaid team(s)` +
              (readiness?.endDatePassed ? "" : ", end date not passed"),
          );
          if (reason == null) throw new Error("Close cancelled");
          const typed = reason.trim();
          if (typed !== season.name) throw new Error("The typed name did not match.");
          return typed;
        },
      });
    },
    onSuccess: () => {
      toast.success("Season closed & playoffs generated");
      onChanged();
    },
    onError: (e: any) => toast.error(e?.message ?? "Close failed"),
  });

  const isActive = season.status === "active";
  return (
    <div className="rounded-lg border border-emerald-500/15 bg-card/60 p-4">
      <div className="grid gap-3 sm:grid-cols-[2fr_1fr_1fr_1fr]">
        <label className="block">
          <span className="mb-1 block text-[10px] uppercase tracking-wider text-muted-foreground">
            Name
          </span>
          <input value={name} onChange={(e) => setName(e.target.value)} className={inp} />
        </label>
        <label className="block">
          <span className="mb-1 block text-[10px] uppercase tracking-wider text-muted-foreground">
            Entry fee (RM) {isActive && <span className="text-rose-300">· locked</span>}
          </span>
          <input
            value={feeRm}
            onChange={(e) => setFeeRm(e.target.value)}
            disabled={isActive}
            placeholder="0.00"
            className={`${inp} disabled:opacity-50`}
            inputMode="decimal"
            data-testid={`season-fee-${season.id}`}
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-[10px] uppercase tracking-wider text-muted-foreground">
            Max players
          </span>
          <input
            value={maxTeams}
            onChange={(e) => setMaxTeams(e.target.value)}
            className={inp}
            inputMode="numeric"
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-[10px] uppercase tracking-wider text-muted-foreground">
            Status
          </span>
          <select value={status} onChange={(e) => setStatus(e.target.value)} className={inp}>
            <option value="draft">draft</option>
            <option value="open">open</option>
            <option value="active">active</option>
            <option value="completed">completed</option>
            <option value="archived">archived</option>
          </select>
        </label>
      </div>
      {canClose && readiness && (
        <SeasonCloseReadiness
          readiness={readiness}
          seasonName={season.name}
          leagueId={leagueId}
        />
      )}
      <SeasonStaffControls seasonId={season.id} onChanged={onChanged} />
      <div className="mt-3 flex items-center justify-between">
        <div className="text-[11px] text-muted-foreground">
          {season.playerCount} players · {season.starts_at?.slice(0, 10) ?? "—"} →{" "}
          {season.ends_at?.slice(0, 10) ?? "—"}
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => closeMut.mutate()}
            disabled={closeMut.isPending || season.status === "completed"}
            className="rounded-md border border-amber-400/40 px-3 py-1.5 text-xs text-amber-100 hover:bg-amber-500/10 disabled:opacity-50"
          >
            Close → playoffs
          </button>
          <button
            onClick={() => saveMut.mutate()}
            disabled={saveMut.isPending}
            className="inline-flex items-center gap-1 rounded-md bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-emerald-950 hover:bg-emerald-400 disabled:opacity-60"
          >
            <Save className="h-3 w-3" /> Save
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Spec 015 T073 — per-season staff controls: void (cancel) a fixture,
 * auto-confirm stale sheets, decide postponements, and notify captains.
 * Season close lives in SeasonRow above. Every destructive control is
 * confirm-gated; every server fn re-checks organizer-or-admin.
 */
function SeasonStaffControls({ seasonId, onChanged }: { seasonId: string; onChanged: () => void }) {
  const voidFn = useServerFn(voidFixture);
  const autoConfirmFn = useServerFn(autoConfirmStaleMatchSheets);
  const listPostponeFn = useServerFn(listPostponementRequests);
  const decideFn = useServerFn(decidePostponement);
  const notifyFn = useServerFn(notifySeasonCaptains);
  const [fixtureId, setFixtureId] = useState("");
  const [voidReason, setVoidReason] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  const { data: postponeQueue, refetch: refetchQueue } = useQuery({
    queryKey: ["postpone-queue", seasonId],
    queryFn: () => listPostponeFn({ data: { season_id: seasonId } }),
  });
  const requests = (postponeQueue as { requests?: any[] } | undefined)?.requests ?? [];

  const run = async (key: string, fn: () => Promise<unknown>, done: string) => {
    setBusy(key);
    try {
      const res = await fn();
      toast.success(done, {
        description:
          typeof res === "object" && res !== null
            ? JSON.stringify(res).slice(0, 160)
            : undefined,
      });
      onChanged();
      refetchQueue();
    } catch (e: any) {
      toast.error(e?.message ?? "Staff action failed");
    } finally {
      setBusy(null);
    }
  };

  return (
    <details className="mt-3 rounded-lg border border-border/60 bg-background/40 p-3">
      <summary className="cursor-pointer text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        Staff controls
      </summary>
      <div className="mt-3 space-y-3">
        <div className="flex flex-wrap items-end gap-2">
          <label className="block min-w-0 flex-1">
            <span className="mb-1 block text-[10px] uppercase tracking-wider text-muted-foreground">
              Fixture ID to void (cancel)
            </span>
            <input
              value={fixtureId}
              onChange={(e) => setFixtureId(e.target.value.trim())}
              placeholder="uuid"
              className="w-full rounded-md border border-border bg-card px-2 py-1.5 font-mono text-xs"
            />
          </label>
          <label className="block min-w-0 flex-1">
            <span className="mb-1 block text-[10px] uppercase tracking-wider text-muted-foreground">
              Reason (shown to both captains)
            </span>
            <input
              value={voidReason}
              onChange={(e) => setVoidReason(e.target.value)}
              placeholder="Washed-out pitch"
              className="w-full rounded-md border border-border bg-card px-2 py-1.5 text-xs"
            />
          </label>
          <button
            type="button"
            disabled={busy !== null || !fixtureId || voidReason.trim().length < 2}
            onClick={() => {
              if (!window.confirm(`Void fixture ${fixtureId}? Scores are cleared and both captains are told.`))
                return;
              void run(`void`, () => voidFn({ data: { fixture_id: fixtureId, reason: voidReason.trim() } }), "Fixture voided");
            }}
            className="inline-flex min-h-[44px] items-center rounded-md border border-rose-400/40 px-3 text-xs text-rose-100 hover:bg-rose-500/10 disabled:opacity-50"
          >
            {busy === "void" ? "Voiding…" : "Void fixture"}
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => {
              if (!window.confirm("Confirm sheets stuck over 48h? This signs them as-is."))
                return;
              void run("sheets", () => autoConfirmFn({ data: { season_id: seasonId } }), "Stale sheets confirmed");
            }}
            className="inline-flex min-h-[44px] items-center rounded-md border border-amber-400/40 px-3 text-xs text-amber-100 hover:bg-amber-500/10 disabled:opacity-50"
          >
            {busy === "sheets" ? "Confirming…" : "Auto-confirm stale sheets (48h+)"}
          </button>
          <span className="text-[11px] text-muted-foreground">
            Disputed sheets are never touched — disputes need a ruling.
          </span>
        </div>
        <div>
          <p className="mb-1 text-[10px] uppercase tracking-wider text-muted-foreground">
            Postponement requests ({requests.length} open)
          </p>
          {requests.length === 0 ? (
            <p className="text-[11px] text-muted-foreground">Queue empty.</p>
          ) : (
            <ul className="space-y-2">
              {requests.map((r: any) => (
                <li
                  key={r.id}
                  className="flex flex-wrap items-center gap-2 rounded-md border border-border/60 px-2 py-1.5 text-xs"
                >
                  <span className="min-w-0 flex-1">
                    {(r.home?.name ?? "?") + " vs " + (r.away?.name ?? "?")} · {r.postpone_reason}
                  </span>
                  {(["approve", "decline"] as const).map((d) => (
                    <button
                      key={d}
                      type="button"
                      disabled={busy !== null}
                      onClick={() =>
                        run(`pp-${r.id}-${d}`, () => decideFn({ data: { fixture_id: r.id, approve: d === "approve" } }), `Postponement ${d}d`)
                      }
                      className="rounded-md border border-border px-2 py-1 text-[11px] hover:bg-card disabled:opacity-50"
                    >
                      {d === "approve" ? "Approve" : "Decline"}
                    </button>
                  ))}
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <label className="block min-w-0 flex-1">
            <span className="mb-1 block text-[10px] uppercase tracking-wider text-muted-foreground">
              Notice to all confirmed squads' captains
            </span>
            <input
              value={notice}
              onChange={(e) => setNotice(e.target.value)}
              placeholder="Finals move to Sunday 9am…"
              maxLength={500}
              className="w-full rounded-md border border-border bg-card px-2 py-1.5 text-xs"
            />
          </label>
          <button
            type="button"
            disabled={busy !== null || notice.trim().length < 2}
            onClick={() => {
              if (!window.confirm("Send this notice to every confirmed squad captain?")) return;
              void run("notify", () => notifyFn({ data: { season_id: seasonId, message: notice.trim() } }), "Notice sent");
              setNotice("");
            }}
            className="inline-flex min-h-[44px] items-center rounded-md border border-sky-400/40 px-3 text-xs text-sky-100 hover:bg-sky-500/10 disabled:opacity-50"
          >
            {busy === "notify" ? "Sending…" : "Notify captains"}
          </button>
        </div>
      </div>
    </details>
  );
}

/**
 * The close checklist: one row per blocker, green tick at zero. Rendered
 * directly above the Close control. The control stays enabled either way —
 * the organiser may override, and the override path (typed season name +
 * audited counts) lives in closeMut, not here.
 */
function SeasonCloseReadiness({
  readiness,
  seasonName,
  leagueId,
}: {
  readiness: {
    unplayedFixtures: number;
    flexUnplayed: number;
    flexDisputed: number;
    disputedSheets: Array<{ fixture_id: string; round: number | null; note: string | null }>;
    playedWithoutConfirmedSheet: number;
    unpaidTeams: number;
    endDatePassed: boolean;
    hasMatches: boolean;
    isReady: boolean;
  };
  seasonName: string;
  leagueId: string;
}) {
  const rows: Array<{ label: string; ok: boolean; hint: React.ReactNode }> = [
    {
      label: "Unplayed fixtures",
      ok: readiness.unplayedFixtures === 0,
      hint:
        readiness.unplayedFixtures === 0 ? null : (
          <span>
            {readiness.unplayedFixtures} still to play
          </span>
        ),
    },
    {
      // A flex season has no league_fixtures rows at all, so the row above
      // reads zero for a flex season no matter how many matches are unplayed.
      label: "Flex matches unplayed",
      ok: readiness.flexUnplayed === 0,
      hint:
        readiness.flexUnplayed === 0 ? null : (
          <span>{readiness.flexUnplayed} still proposed or accepted</span>
        ),
    },
    {
      label: "Disputed flex results",
      ok: readiness.flexDisputed === 0,
      hint:
        readiness.flexDisputed === 0 ? null : (
          <Link
            to="/admin/flex-disputes"
            className="underline decoration-dotted"
          >
            {readiness.flexDisputed} awaiting the organizer
          </Link>
        ),
    },
    {
      // The empty-season guard. Every count above is zero for a season with
      // no matches in it, which is why this row exists on its own.
      label: "Season has matches",
      ok: readiness.hasMatches,
      hint: readiness.hasMatches ? null : <span>nothing drawn or proposed yet</span>,
    },
    {
      label: "Disputed score sheets",
      ok: readiness.disputedSheets.length === 0,
      hint:
        readiness.disputedSheets.length === 0 ? null : (
          <span>
            {readiness.disputedSheets.length} objected:{" "}
            {readiness.disputedSheets.slice(0, 3).map((d) => (
              <Link
                key={d.fixture_id}
                to="/leagues/$leagueId/console"
                search={{ tab: "fixtures" }}
                params={{ leagueId }}
                className="mr-1 underline decoration-dotted"
              >
                R{d.round ?? "?"}
              </Link>
            ))}
            {readiness.disputedSheets.length > 3
              ? `+${readiness.disputedSheets.length - 3} more`
              : ""}
          </span>
        ),
    },
    {
      label: "Played without both signatures",
      ok: readiness.playedWithoutConfirmedSheet === 0,
      hint:
        readiness.playedWithoutConfirmedSheet === 0 ? null : (
          <span>{readiness.playedWithoutConfirmedSheet} awaiting sign-off</span>
        ),
    },
    {
      label: "Unpaid teams",
      ok: readiness.unpaidTeams === 0,
      hint:
        readiness.unpaidTeams === 0 ? null : (
          <span>{readiness.unpaidTeams} holding at pending payment</span>
        ),
    },
    {
      label: "End date passed",
      ok: readiness.endDatePassed,
      hint: readiness.endDatePassed ? null : <span>not yet — closing early is an override</span>,
    },
  ];

  return (
    <ul
      className="mb-2 space-y-1"
      data-season-close-readiness={seasonName}
      aria-label="Season close readiness"
    >
      {rows.map((r) => (
        <li key={r.label} className="flex items-center gap-1.5 text-[11px]">
          {r.ok ? (
            <CircleCheck className="size-3.5 shrink-0 text-emerald-400" aria-hidden />
          ) : (
            <CircleAlert className="size-3.5 shrink-0 text-amber-300" aria-hidden />
          )}
          <span className={r.ok ? "text-muted-foreground" : "text-amber-100"}>{r.label}</span>
          {r.hint ? <span className="text-muted-foreground">{r.hint}</span> : null}
        </li>
      ))}
      {!readiness.isReady && (
        <li className="text-[10px] text-muted-foreground">
          Closing now is allowed but audited as an override.
        </li>
    )}
    </ul>
  );
}

function CreateSeasonSheet({
  leagueId,
  format,
  onClose,
  onCreated,
}: {
  leagueId: string;
  format?: string;
  onClose: () => void;
  onCreated: () => void;
}) {
  const createFlex = useServerFn(createFlexSeason);
  const createTeam = useServerFn(createSeason);
  const isFlex = leagueTier(format) === "flex";
  const [name, setName] = useState("");
  const [feeRm, setFeeRm] = useState("");
  const [maxTeams, setMaxTeams] = useState("32");
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [coc, setCoc] = useState("");

  const m = useMutation({
    mutationFn: async () => {
      if (name.trim().length < 2) throw new Error("Season name required");
      const payload = {
        league_id: leagueId,
        name: name.trim(),
        starts_at: startsAt ? new Date(startsAt).toISOString() : null,
        ends_at: endsAt ? new Date(endsAt).toISOString() : null,
        entry_fee_cents: centsFromRm(feeRm),
        max_teams: Math.max(2, Number(maxTeams) || 32),
        code_of_conduct_md: coc.trim() || null,
      };
      return isFlex
        ? createFlex({ data: payload })
        : createTeam({ data: { ...payload, status: "open" } });
    },
    onSuccess: () => {
      toast.success("Season created");
      onCreated();
    },
    onError: (e: any) => toast.error(e?.message ?? "Create failed"),
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-card p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-emerald-500/20 bg-card/60 p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="font-display text-xl font-bold text-foreground">New season</h2>
        <div className="mt-5 space-y-4">
          <Field label="Season name">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={inp}
              placeholder="Spring 2026"
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Entry fee (RM)">
              <input
                value={feeRm}
                onChange={(e) => setFeeRm(e.target.value)}
                className={inp}
                inputMode="decimal"
                placeholder="0.00 (free)"
              />
            </Field>
            <Field label={isFlex ? "Max players" : "Max teams"}>
              <input
                value={maxTeams}
                onChange={(e) => setMaxTeams(e.target.value)}
                className={inp}
                inputMode="numeric"
              />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Starts">
              <input
                type="date"
                value={startsAt}
                onChange={(e) => setStartsAt(e.target.value)}
                className={inp}
              />
            </Field>
            <Field label="Ends">
              <input
                type="date"
                value={endsAt}
                onChange={(e) => setEndsAt(e.target.value)}
                className={inp}
              />
            </Field>
          </div>
          <Field label="Code of conduct (optional)">
            <textarea
              value={coc}
              onChange={(e) => setCoc(e.target.value)}
              className={`${inp} h-20`}
            />
          </Field>
        </div>
        <div className="mt-6 flex justify-end gap-2">
          <button
            onClick={onClose}
            className="rounded-md border border-emerald-500/20 px-3 py-2 text-xs text-foreground"
          >
            Cancel
          </button>
          <button
            onClick={() => m.mutate()}
            disabled={m.isPending}
            className="rounded-md bg-emerald-500 px-3 py-2 text-xs font-semibold text-emerald-950 hover:bg-emerald-400 disabled:opacity-60"
          >
            {m.isPending ? "Creating…" : "Create season"}
          </button>
        </div>
      </div>
    </div>
  );
}

const inp =
  "w-full rounded-md border border-emerald-500/20 bg-card px-3 py-2 text-sm text-foreground outline-none focus:border-emerald-400/60";
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[11px] uppercase tracking-wider text-muted-foreground">
        {label}
      </span>
      {children}
    </label>
  );
}
