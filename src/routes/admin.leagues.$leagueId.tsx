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
import { AdminSurfaceGuide } from "@/components/admin/AdminSurfaceGuide";
import { leagueFormatLabel } from "@/lib/competition-format";
import { ArrowLeft, Plus, Archive, RefreshCw, Save } from "lucide-react";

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

  if (isLoading) return <div className="p-6 text-emerald-100/60">Loading…</div>;
  if (!data?.league) return <div className="p-6 text-rose-200">League not found</div>;

  const L = data.league;
  return (
    <div className="mx-auto max-w-5xl space-y-6 p-6 pb-24">
      <div className="flex items-center justify-between">
        <Link
          to="/admin/leagues"
          className="inline-flex items-center gap-1 text-xs text-emerald-300 hover:text-emerald-200"
        >
          <ArrowLeft className="h-3 w-3" /> All leagues
        </Link>
        <button
          onClick={() => refetch()}
          disabled={isFetching}
          className="inline-flex items-center gap-2 rounded-md border border-emerald-500/20 px-3 py-1.5 text-xs text-emerald-100 hover:border-emerald-400/40"
        >
          <RefreshCw className={`h-3 w-3 ${isFetching ? "animate-spin" : ""}`} /> Refresh
        </button>
      </div>

      <header>
        <h1 className="font-display text-3xl font-black text-emerald-50">{L.name}</h1>
        <p className="mt-1 text-xs text-emerald-100/50">
          {L.sport} · {leagueFormatLabel(L.format)} · {L.status} · {L.city || "—"}{" "}
          {L.region ? `· ${L.region}` : ""}
        </p>
      </header>

      <AdminSurfaceGuide entryId="leagues-detail" />

      <section className="rounded-2xl border border-emerald-500/15 bg-card p-5">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-bold text-emerald-50">Seasons</h2>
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
            <p className="text-sm text-emerald-100/50">No seasons yet.</p>
          )}
          {data.seasons.map((s: any) => (
            <SeasonRow
              key={s.id}
              season={s}
              onChanged={() => qc.invalidateQueries({ queryKey: ["admin", "league", leagueId] })}
            />
          ))}
        </div>
      </section>

      <section className="rounded-2xl border border-emerald-500/15 bg-card p-5">
        <h2 className="font-display text-lg font-bold text-emerald-50">Divisions</h2>
        <ul className="mt-3 grid gap-2 sm:grid-cols-2">
          {data.divisions.map((d: any) => (
            <li
              key={d.id}
              className="rounded-md border border-emerald-500/15 px-3 py-2 text-sm text-emerald-100"
            >
              <span className="font-semibold text-emerald-50">{d.code}</span> · {d.name}
              <span className="ml-2 text-xs text-emerald-200/40">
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

function SeasonRow({ season, onChanged }: { season: any; onChanged: () => void }) {
  const update = useServerFn(adminUpdateSeason);
  const close = useServerFn(closeFlexSeason);
  const [name, setName] = useState<string>(season.name);
  const [feeRm, setFeeRm] = useState<string>(rmFromCents(season.entry_fee_cents));
  const [status, setStatus] = useState<string>(season.status);
  const [maxTeams, setMaxTeams] = useState<string>(String(season.max_teams ?? 32));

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
    mutationFn: () => close({ data: { season_id: season.id } }),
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
          <span className="mb-1 block text-[10px] uppercase tracking-wider text-emerald-200/60">
            Name
          </span>
          <input value={name} onChange={(e) => setName(e.target.value)} className={inp} />
        </label>
        <label className="block">
          <span className="mb-1 block text-[10px] uppercase tracking-wider text-emerald-200/60">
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
          <span className="mb-1 block text-[10px] uppercase tracking-wider text-emerald-200/60">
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
          <span className="mb-1 block text-[10px] uppercase tracking-wider text-emerald-200/60">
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
      <div className="mt-3 flex items-center justify-between">
        <div className="text-[11px] text-emerald-200/40">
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

function CreateSeasonSheet({
  leagueId,
  onClose,
  onCreated,
}: {
  leagueId: string;
  onClose: () => void;
  onCreated: () => void;
}) {
  const create = useServerFn(createFlexSeason);
  const [name, setName] = useState("");
  const [feeRm, setFeeRm] = useState("");
  const [maxTeams, setMaxTeams] = useState("32");
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [coc, setCoc] = useState("");

  const m = useMutation({
    mutationFn: async () => {
      if (name.trim().length < 2) throw new Error("Season name required");
      return create({
        data: {
          league_id: leagueId,
          name: name.trim(),
          starts_at: startsAt ? new Date(startsAt).toISOString() : null,
          ends_at: endsAt ? new Date(endsAt).toISOString() : null,
          entry_fee_cents: centsFromRm(feeRm),
          max_teams: Math.max(2, Number(maxTeams) || 32),
          code_of_conduct_md: coc.trim() || null,
        },
      });
    },
    onSuccess: () => {
      toast.success("Season created");
      onCreated();
    },
    onError: (e: any) => toast.error(e?.message ?? "Create failed"),
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-emerald-500/20 bg-card/60 p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="font-display text-xl font-bold text-emerald-50">New season</h2>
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
            <Field label="Max players">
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
            className="rounded-md border border-emerald-500/20 px-3 py-2 text-xs text-emerald-100"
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
  "w-full rounded-md border border-emerald-500/20 bg-card px-3 py-2 text-sm text-emerald-50 outline-none focus:border-emerald-400/60";
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[11px] uppercase tracking-wider text-emerald-200/60">
        {label}
      </span>
      {children}
    </label>
  );
}
