/**
 * /admin/leagues — list + create.
 * Competition-staff list and create surface; reuses the existing creation paths.
 */
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { seedSeasonOneLeagues, archiveCompetitionTestData } from "@/lib/admin-leagues.functions";
import { staffListLeagues } from "@/lib/admin-league-lifecycle.functions";
import { createFlexLeague } from "@/lib/flex-leagues.functions";
import { createLeague } from "@/lib/leagues.functions";
import { useAdminI18n as useI18n } from "@/lib/admin-i18n";
import { AdminSurfaceGuide } from "@/components/admin/AdminSurfaceGuide";
import { leagueFormatShort } from "@/lib/competition-format";
import { Plus, RefreshCw, Trophy, ArrowRight, Loader2 } from "lucide-react";

export const Route = createFileRoute("/admin/leagues/")({
  component: AdminLeaguesList,
});

function slugify(s: string) {
  return s
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 80);
}

function AdminLeaguesList() {
  const { t } = useI18n();
  const list = useServerFn(staffListLeagues);
  const qc = useQueryClient();
  const { data, isLoading, isFetching, refetch, error } = useQuery({
    queryKey: ["admin", "leagues"],
    queryFn: () => list(),
  });
  const [showCreate, setShowCreate] = useState(false);

  const seed = useServerFn(seedSeasonOneLeagues);
  const seedMut = useMutation({
    mutationFn: () => seed(),
    onSuccess: (r) => {
      toast.success(`${t("league.admin.lifecycle.seedSeason")}: ${r.created.length} · ${r.skipped.length}`);
      qc.invalidateQueries({ queryKey: ["admin", "leagues"] });
    },
    onError: () => toast.error(t("league.admin.lifecycle.actionFailed")),
  });

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6 pb-24">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-emerald-300/60">
            {t("league.admin.lifecycle.missionControl")}
          </p>
          <h1 className="mt-1 font-display text-3xl font-black text-foreground">{t("league.admin.lifecycle.leaguesTitle")}</h1>
          <p className="mt-1 text-sm text-foreground/60">
            {t("league.admin.lifecycle.listDescription")}
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => refetch()}
            disabled={isFetching}
            className="inline-flex items-center gap-2 rounded-md border border-emerald-500/20 px-3 py-2 text-xs text-foreground hover:border-emerald-400/40 disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${isFetching ? "animate-spin" : ""}`} /> {t("league.admin.lifecycle.refresh")}
          </button>
          {data?.isAdmin && <>
          <button
            onClick={() => seedMut.mutate()}
            disabled={seedMut.isPending}
            className="inline-flex items-center gap-2 rounded-md border border-emerald-500/20 px-3 py-2 text-xs text-foreground hover:border-emerald-400/40 disabled:opacity-60"
            data-testid="seed-season1-cta"
          >
            {seedMut.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Trophy className="h-4 w-4" />
            )}
            {seedMut.isPending ? t("league.admin.lifecycle.seeding") : t("league.admin.lifecycle.seedSeason")}
          </button>
          </>}
          <button
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center gap-2 rounded-md bg-emerald-500 px-3 py-2 text-xs font-semibold text-emerald-950 hover:bg-emerald-400"
            data-testid="create-league-cta"
          >
            <Plus className="h-4 w-4" /> {t("league.admin.lifecycle.newLeague")}
          </button>
        </div>
      </header>

      <AdminSurfaceGuide entryId="leagues" />

      {error && (
        <div className="rounded-md border border-rose-500/30 bg-rose-500/5 p-3 text-sm text-rose-100">
              {t("league.admin.lifecycle.loadFailed")}
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-emerald-500/15 bg-card">
        <table className="w-full text-sm text-foreground">
          <thead className="bg-emerald-500/5 text-[11px] uppercase tracking-wider text-muted-foreground">
            <tr>
              <th className="px-4 py-3 text-left">{t("league.admin.lifecycle.name")}</th>
              <th className="px-4 py-3 text-left">{t("league.admin.lifecycle.sport")}</th>
              <th className="px-4 py-3 text-left">{t("league.admin.lifecycle.format")}</th>
              <th className="px-4 py-3 text-left">{t("league.admin.lifecycle.status")}</th>
              <th className="px-4 py-3 text-right">{t("league.admin.lifecycle.seasons")}</th>
              <th className="px-4 py-3 text-right">{t("league.admin.lifecycle.entries")}</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-emerald-500/10">
            {isLoading && (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-foreground/50">
                  {t("league.admin.lifecycle.loading")}
                </td>
              </tr>
            )}
            {!isLoading && (data?.leagues ?? []).length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-foreground/50">
                  {t("league.admin.lifecycle.noLeagues")}
                </td>
              </tr>
            )}
            {(data?.leagues ?? []).map((l: any) => (
              <tr key={l.id} className="hover:bg-emerald-500/5">
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2">
                    <Trophy className="h-4 w-4 text-emerald-300/60" />
                    <span className="font-medium text-foreground">{l.name}</span>
                  </div>
                  <div className="text-[11px] text-muted-foreground">{l.slug}</div>
                </td>
                <td className="px-4 py-3 capitalize">{l.sport}</td>
                <td className="px-4 py-3">
                  <FormatBadge format={l.format} />
                </td>
                <td className="px-4 py-3">
                  <StatusBadge status={l.status} />
                </td>
                <td className="px-4 py-3 text-right tabular-nums">{l.seasonCount}</td>
                <td className="px-4 py-3 text-right tabular-nums">{l.entryCount}</td>
                <td className="px-4 py-3 text-right">
                  <Link
                    to="/admin/leagues/$leagueId"
                    params={{ leagueId: l.id }}
                    className="inline-flex items-center gap-1 text-xs text-emerald-300 hover:text-muted-foreground"
                  >
                    {t("league.admin.lifecycle.manage")} <ArrowRight className="h-3 w-3" />
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {showCreate && (
        <CreateLeagueSheet
          onClose={() => setShowCreate(false)}
          onCreated={() => {
            setShowCreate(false);
            qc.invalidateQueries({ queryKey: ["admin", "leagues"] });
          }}
        />
      )}

      {data?.isAdmin && <ArchiveTestDataSection />}
    </div>
  );
}

/**
 * Spec 015 T074 — audited archive for known test artifacts (klklkk/klllll).
 * Preview first (lists every matching row and its fate), confirm to withdraw
 * entries. No deletes anywhere; rows tied to played fixtures are skipped.
 * The owner runs this in Phase D.
 */
function ArchiveTestDataSection() {
  const fn = useServerFn(archiveCompetitionTestData);
  const [preview, setPreview] = useState<any | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <details className="rounded-2xl border border-border/60 bg-card/40 p-4">
      <summary className="cursor-pointer text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        Test data archive (klklkk / klllll)
      </summary>
      <p className="mt-2 text-[11px] text-muted-foreground">
        Withdraws test entries without deleting anything. Rows tied to played fixtures are
        skipped. Every run is audited.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              const res = await fn({ data: { confirm: false } });
              setPreview((res as any).preview ?? null);
            } catch (e: any) {
              toast.error(e?.message ?? "Preview failed");
            } finally {
              setBusy(false);
            }
          }}
          className="inline-flex min-h-[44px] items-center rounded-md border border-border px-3 text-xs disabled:opacity-50"
        >
          Preview matches
        </button>
        <button
          type="button"
          disabled={busy || !preview}
          onClick={() => {
            if (!window.confirm("Withdraw all listed test entries? Played history is never touched.")) return;
            setBusy(true);
            fn({ data: { confirm: true } })
              .then((res: any) => {
                toast.success(
                  `Archived ${(res.archived?.withdrawn_league_teams?.length ?? 0) + (res.archived?.withdrawn_registrations?.length ?? 0)} test entries`,
                );
                setPreview((res as any).preview ?? null);
              })
              .catch((e: any) => toast.error(e?.message ?? "Archive failed"))
              .finally(() => setBusy(false));
          }}
          className="inline-flex min-h-[44px] items-center rounded-md border border-amber-400/40 px-3 text-xs text-amber-100 hover:bg-amber-500/10 disabled:opacity-50"
        >
          Archive test entries
        </button>
      </div>
      {preview && (
        <div className="mt-3 grid gap-2 text-[11px] sm:grid-cols-3">
          <div className="rounded-md border border-border/60 p-2">
            <p className="font-semibold">League teams</p>
            {(preview.league_teams ?? []).length === 0 && <p className="text-muted-foreground">none</p>}
            {(preview.league_teams ?? []).map((t: any) => (
              <p key={t.id} className="font-mono">
                {t.name} · {t.status} → {t.action}
              </p>
            ))}
          </div>
          <div className="rounded-md border border-border/60 p-2">
            <p className="font-semibold">Tournament teams</p>
            {(preview.tournament_teams ?? []).length === 0 && <p className="text-muted-foreground">none</p>}
            {(preview.tournament_teams ?? []).map((t: any) => (
              <p key={t.id} className="font-mono">
                {t.name} <span className="text-muted-foreground">(team rows stay; entries below go)</span>
              </p>
            ))}
          </div>
          <div className="rounded-md border border-border/60 p-2">
            <p className="font-semibold">Tournament entries</p>
            {(preview.tournament_registrations ?? []).length === 0 && <p className="text-muted-foreground">none</p>}
            {(preview.tournament_registrations ?? []).map((r: any) => (
              <p key={r.id} className="font-mono">
                {r.team_id.slice(0, 8)} · {r.status} → {r.action}
              </p>
            ))}
          </div>
        </div>
      )}
    </details>
  );
}

function FormatBadge({ format }: { format: string }) {
  const label = leagueFormatShort(format);
  const cls =
    format === "flex_doubles"
      ? "bg-violet-500/10 text-violet-200 ring-violet-400/20"
      : format === "flex_singles"
        ? "bg-sky-500/10 text-foreground ring-sky-400/20"
        : "bg-amber-500/10 text-amber-200 ring-amber-400/20";
  return (
    <span
      className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${cls}`}
    >
      {label}
    </span>
  );
}
function StatusBadge({ status }: { status: string }) {
  return (
    <span className="inline-flex rounded-full bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold capitalize text-muted-foreground ring-1 ring-emerald-400/20">
      {status}
    </span>
  );
}

function CreateLeagueSheet({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const { t } = useI18n();
  const createFlex = useServerFn(createFlexLeague);
  const createTeam = useServerFn(createLeague);
  const [name, setName] = useState("");
  const [sport, setSport] = useState("tennis");
  const [city, setCity] = useState("");
  const [region, setRegion] = useState("");
  const [description, setDescription] = useState("");
  const [format, setFormat] = useState<"team" | "flex_singles" | "flex_doubles">("flex_singles");

  const m = useMutation({
    mutationFn: async () => {
      if (name.trim().length < 2) throw new Error(t("league.admin.lifecycle.nameRequired"));
      if (format === "team") return createTeam({
        data: {
          name: name.trim(),
          sport: sport.trim(),
          city: city.trim() || null,
          region: region.trim() || null,
          description: description.trim() || null,
          club_id: null,
        },
      });
      return createFlex({
        data: {
          name: name.trim(),
          slug: `${slugify(name)}-${Math.random().toString(36).slice(2, 6)}`,
          sport: sport.trim(),
          city: city.trim() || null,
          region: region.trim() || null,
          description: description.trim() || null,
          format,
        } as any,
      });
    },
    onSuccess: () => {
      toast.success(t("league.admin.lifecycle.leagueCreated"));
      onCreated();
    },
    onError: () => toast.error(t("league.admin.lifecycle.createFailed")),
  });

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-league-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-card p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-emerald-500/20 bg-card/60 p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="create-league-title" className="font-display text-xl font-bold text-foreground">{t("league.admin.lifecycle.createLeague")}</h2>
        <p className="mt-1 text-xs text-foreground/50">
          {format === "team" ? t("league.admin.lifecycle.teamLeagueHelp") : t("league.admin.lifecycle.flexLeagueHelp")}
        </p>

        <div className="mt-5 space-y-4">
          <Field label={t("league.admin.lifecycle.name")}>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={inp}
              placeholder={t("league.admin.lifecycle.namePlaceholder")}
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("league.admin.lifecycle.sport")}>
              <select value={sport} onChange={(e) => setSport(e.target.value)} className={inp}>
                <option value="tennis">Tennis</option>
                <option value="padel">Padel</option>
                <option value="pickleball">Pickleball</option>
                <option value="badminton">Badminton</option>
                <option value="futsal">Futsal</option>
                <option value="football">Football</option>
                <option value="basketball">Basketball</option>
                <option value="volleyball">Volleyball</option>
              </select>
            </Field>
            <Field label={t("league.admin.lifecycle.format")}>
              <select value={format} onChange={(e) => setFormat(e.target.value as typeof format)} className={inp}>
                <option value="team">{t("league.admin.lifecycle.team")}</option>
                <option value="flex_singles">{t("league.admin.lifecycle.flexSingles")}</option>
                <option value="flex_doubles">{t("league.admin.lifecycle.flexDoubles")}</option>
              </select>
              {/* Keyboard accessible native format selection is shared by team and Flex leagues. */}
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("league.admin.lifecycle.city")}>
              <input value={city} onChange={(e) => setCity(e.target.value)} className={inp} />
            </Field>
            <Field label={t("league.admin.lifecycle.region")}>
              <input value={region} onChange={(e) => setRegion(e.target.value)} className={inp} />
            </Field>
          </div>
          <Field label={t("league.admin.lifecycle.descriptionOptional")}>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className={`${inp} h-20`}
            />
          </Field>
        </div>

        <div className="mt-6 flex justify-end gap-2">
          <button
            onClick={onClose}
            className="rounded-md border border-emerald-500/20 px-3 py-2 text-xs text-foreground hover:border-emerald-400/40"
          >
            {t("league.admin.lifecycle.cancel")}
          </button>
          <button
            onClick={() => m.mutate()}
            disabled={m.isPending}
            className="rounded-md bg-emerald-500 px-3 py-2 text-xs font-semibold text-emerald-950 hover:bg-emerald-400 disabled:opacity-60"
            data-testid="submit-create-league"
          >
            {m.isPending ? t("league.admin.lifecycle.creating") : t("league.admin.lifecycle.createLeague")}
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
