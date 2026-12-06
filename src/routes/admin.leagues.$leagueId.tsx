/**
 * /admin/leagues/$leagueId — competition staff lifecycle controls, seasons,
 * divisions, and the existing close-season workflow.
 */
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState, type KeyboardEvent } from "react";
import { toast } from "sonner";
import {
  staffGetLeague,
  staffUpdateLeague,
  staffUpdateSeason,
  staffManageLifecycle,
  staffPreviewLeagueDelete,
  staffDeleteLeague,
  staffPreviewSeasonDelete,
  staffDeleteSeason,
  staffSetSeasonEntryPrice,
  staffGetSeasonPlayerIssues,
} from "@/lib/admin-league-lifecycle.functions";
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
  executeSeasonCloseWithReadiness,
} from "@/lib/season-close-readiness.functions";
import { AdminSurfaceGuide } from "@/components/admin/AdminSurfaceGuide";
import { LeagueStaffAccessSection } from "@/components/leagues/admin/LeagueStaffAccessSection";
import { CompetitionSeasonStaffActions } from "@/components/admin/CompetitionSeasonStaffActions";
import { leagueFormatLabel, leagueTier } from "@/lib/competition-format";
import { LEAGUE_SEASON_CLOSE_DISABLED_MESSAGE } from "@/lib/leagues/season-close-gate";
import { useAdminI18n as useI18n } from "@/lib/admin-i18n";
import { ArrowLeft, Plus, Archive, RefreshCw, Save, CircleCheck, CircleAlert, Eye, EyeOff, Trash2, Loader2 } from "lucide-react";

export const Route = createFileRoute("/admin/leagues/$leagueId")({
  component: AdminLeagueDetail,
});

const LEAGUE_FLOW_TABS = [
  { id: "create", labelKey: "league.admin.flow.tab.create" },
  { id: "manageSeason", labelKey: "league.admin.flow.tab.manageSeason" },
  { id: "players", labelKey: "league.admin.flow.tab.players" },
  { id: "matches", labelKey: "league.admin.flow.tab.matches" },
  { id: "disputes", labelKey: "league.admin.flow.tab.disputes" },
  { id: "payments", labelKey: "league.admin.flow.tab.payments" },
  { id: "close", labelKey: "league.admin.flow.tab.close" },
] as const;

type LeagueFlowTab = (typeof LEAGUE_FLOW_TABS)[number]["id"];

/** Strict RM to cents for money input: null unless the text is a plain amount with at most two decimals. */
function strictCentsFromRm(s: string): number | null {
  const trimmed = s.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) return null;
  return Math.round(Number(trimmed) * 100);
}

function centsFromRm(s: string): number {
  const n = Number(s);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.round(n * 100);
}

function AdminLeagueDetail() {
  const { t } = useI18n();
  const { leagueId } = Route.useParams();
  const get = useServerFn(staffGetLeague);
  const qc = useQueryClient();
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [activeTab, setActiveTab] = useState<LeagueFlowTab>("create");
  const [selectedSeasonId, setSelectedSeasonId] = useState<string | null>(null);
  const [showCreateSeason, setShowCreateSeason] = useState(false);
  const { data, isLoading, refetch, isFetching, error } = useQuery({
    queryKey: ["admin", "league", leagueId],
    queryFn: () => get({ data: { leagueId } }),
  });

  const handleFlowTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const isRtl = typeof document !== "undefined" && document.documentElement.dir === "rtl";
    let nextIndex: number | null = null;
    if (event.key === "Home") nextIndex = 0;
    if (event.key === "End") nextIndex = LEAGUE_FLOW_TABS.length - 1;
    if (event.key === "ArrowRight") nextIndex = (index + (isRtl ? -1 : 1) + LEAGUE_FLOW_TABS.length) % LEAGUE_FLOW_TABS.length;
    if (event.key === "ArrowLeft") nextIndex = (index + (isRtl ? 1 : -1) + LEAGUE_FLOW_TABS.length) % LEAGUE_FLOW_TABS.length;
    if (nextIndex === null) return;
    event.preventDefault();
    const nextTab = LEAGUE_FLOW_TABS[nextIndex];
    setActiveTab(nextTab.id);
    tabRefs.current[nextIndex]?.focus();
  };

  if (isLoading) return <div className="p-6 text-foreground/60">{t("league.admin.lifecycle.loading")}</div>;
  if (error) return (
    <div role="alert" className="space-y-3 p-6 text-rose-200">
      <p>{t("league.admin.lifecycle.loadFailed")}</p>
      <button type="button" onClick={() => refetch()} disabled={isFetching} className="inline-flex min-h-[44px] items-center gap-2 rounded-md border border-border px-3 text-xs disabled:opacity-50">
        <RefreshCw className={`h-4 w-4 ${isFetching ? "animate-spin" : ""}`} /> {t("league.admin.lifecycle.refresh")}
      </button>
    </div>
  );
  if (!data?.league) return <div className="p-6 text-rose-200">{t("league.admin.lifecycle.notFound")}</div>;

  const L = data.league;
  const seasons = data.seasons ?? [];
  const selectedSeason = seasons.find((season: any) => season.id === selectedSeasonId) ?? seasons[0] ?? null;
  const seasonScopedTab = ["players", "matches", "disputes", "payments", "close"].includes(activeTab);
  const openCreateSeason = () => {
    setActiveTab("create");
    setShowCreateSeason(true);
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-6 pb-24">
      <div className="flex items-center justify-between">
        <Link
          to="/admin/leagues"
          className="inline-flex items-center gap-1 text-xs text-emerald-300 hover:text-muted-foreground"
        >
          <ArrowLeft className="h-3 w-3" /> {t("league.admin.lifecycle.backToLeagues")}
        </Link>
        <button
          onClick={() => refetch()}
          disabled={isFetching}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-md border border-emerald-500/20 px-3 text-xs text-foreground hover:border-emerald-400/40 disabled:opacity-50"
        >
          <RefreshCw className={`h-3 w-3 ${isFetching ? "animate-spin" : ""}`} /> {t("league.admin.lifecycle.refresh")}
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

      <div className="overflow-x-auto pb-1">
        <div role="tablist" aria-label={L.name} className="flex min-w-max gap-2 border-b border-border/60">
          {LEAGUE_FLOW_TABS.map((tab, index) => (
            <button
              key={tab.id}
              ref={(element) => { tabRefs.current[index] = element; }}
              id={`admin-league-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              aria-controls={`admin-league-panel-${tab.id}`}
              tabIndex={activeTab === tab.id ? 0 : -1}
              onClick={() => setActiveTab(tab.id)}
              onKeyDown={(event) => handleFlowTabKeyDown(event, index)}
              className={`min-h-[44px] shrink-0 border-b-2 px-3 text-xs font-semibold transition-colors ${activeTab === tab.id ? "border-emerald-400 bg-emerald-500/10 text-emerald-200" : "border-transparent text-muted-foreground hover:text-foreground"}`}
            >
              {t(tab.labelKey)}
            </button>
          ))}
        </div>
      </div>

      {seasonScopedTab && seasons.length > 0 && (
        <label className="block max-w-sm">
          <span className="mb-1 block text-xs font-medium text-muted-foreground">{t("league.admin.flow.selectSeason")}</span>
          <select
            value={selectedSeason?.id ?? ""}
            onChange={(event) => setSelectedSeasonId(event.target.value)}
            className="min-h-[44px] w-full rounded-md border border-border bg-card px-3 text-sm text-foreground"
          >
            {seasons.map((season: any) => <option key={season.id} value={season.id}>{season.name}</option>)}
          </select>
        </label>
      )}

      <LeagueStaffAccessSection leagueId={leagueId} seasonId={selectedSeason?.id ?? null} />

      {LEAGUE_FLOW_TABS.map((tab) => (
        <section
          key={tab.id}
          id={`admin-league-panel-${tab.id}`}
          role="tabpanel"
          aria-labelledby={`admin-league-tab-${tab.id}`}
          tabIndex={0}
          hidden={activeTab !== tab.id}
          data-flow-panel={tab.id}
          className="min-w-0 space-y-6 focus:outline-none"
        >
        {activeTab === tab.id && <>
        {activeTab === "create" && (
          <div data-testid="league-flow-create" className="space-y-5">
            <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-500/15 bg-card p-4">
              <div>
                <h2 className="font-semibold text-foreground">{t("league.admin.lifecycle.newLeague")}</h2>
                <p className="mt-1 text-xs text-muted-foreground">{t("league.admin.lifecycle.listDescription")}</p>
              </div>
              <Link to="/admin/leagues" className="inline-flex min-h-[44px] items-center gap-2 rounded-md border border-border px-3 text-xs font-semibold text-foreground hover:border-emerald-400/40">
                <Plus className="h-4 w-4" /> {t("league.admin.lifecycle.newLeague")}
              </Link>
            </section>
            <LeagueEditForm
              league={L}
              onChanged={() => qc.invalidateQueries({ queryKey: ["admin", "league", leagueId] })}
            />
            <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-500/15 bg-card p-4">
              <div>
                <h2 className="font-display text-lg font-bold text-foreground">{t("league.admin.lifecycle.seasons")}</h2>
                <p className="mt-1 text-xs text-muted-foreground">{seasons.length} · {t("league.admin.lifecycle.seasons")}</p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateSeason(true)}
                disabled={L.status === "archived"}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-md bg-emerald-500 px-3 text-xs font-semibold text-emerald-950 hover:bg-emerald-400 disabled:opacity-50"
                data-testid="create-season-cta"
              >
                <Plus className="h-4 w-4" /> {t("league.admin.lifecycle.newSeason")}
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
        )}

        {activeTab === "manageSeason" && (
          <div data-testid="league-flow-manage-season" className="space-y-5">
            <section className="space-y-3 rounded-2xl border border-emerald-500/15 bg-card p-5">
              <h2 className="font-display text-lg font-bold text-foreground">{t("league.admin.lifecycle.seasons")}</h2>
              {seasons.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t("league.admin.lifecycle.noSeasons")}</p>
              ) : seasons.map((season: any) => (
                <SeasonRow
                  key={season.id}
                  season={season}
                  format={L.format}
                  t={t}
                  onChanged={() => qc.invalidateQueries({ queryKey: ["admin", "league", leagueId] })}
                />
              ))}
            </section>
            {(data.divisions ?? []).length > 0 && (
              <section className="rounded-2xl border border-emerald-500/15 bg-card p-5">
                <h2 className="font-display text-lg font-bold text-foreground">{t("league.admin.lifecycle.divisions")}</h2>
                <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                  {data.divisions.map((division: any) => (
                    <li key={division.id} className="rounded-md border border-emerald-500/15 px-3 py-2 text-sm text-foreground">
                      <span className="font-semibold text-foreground">{division.code}</span> · {division.name}
                      <span className="ml-2 text-xs text-muted-foreground">{division.min_rating ?? "—"}–{division.max_rating ?? "∞"}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}

        {activeTab === "players" && (
          selectedSeason ? (
            <div className="space-y-5">
              <SeasonPlayerIssues seasonId={selectedSeason.id} t={t} />
              <CompetitionSeasonStaffActions seasonId={selectedSeason.id} />
            </div>
          ) : <NoSeasonSelected t={t} onCreate={openCreateSeason} canCreate={L.status !== "archived"} />
        )}

        {activeTab === "matches" && (
          selectedSeason ? (
            <div data-testid="league-flow-matches" className="space-y-4">
              <h2 className="font-display text-lg font-bold text-foreground">{t("league.admin.flow.matchTools")}</h2>
              <SeasonStaffControls seasonId={selectedSeason.id} onChanged={() => qc.invalidateQueries({ queryKey: ["admin", "league", leagueId] })} />
              <Link to="/admin/competitions" className="inline-flex min-h-[44px] items-center gap-2 rounded-md border border-border px-3 text-xs font-semibold text-foreground hover:border-emerald-400/40">
                {t("league.admin.flow.openCompetitionOps")} <ArrowLeft className="h-4 w-4 rotate-180" aria-hidden />
              </Link>
            </div>
          ) : <NoSeasonSelected t={t} onCreate={openCreateSeason} canCreate={L.status !== "archived"} />
        )}

        {activeTab === "disputes" && (
          selectedSeason ? <SeasonDisputePanel seasonId={selectedSeason.id} seasonName={selectedSeason.name} leagueId={leagueId} t={t} /> : <NoSeasonSelected t={t} onCreate={openCreateSeason} canCreate={L.status !== "archived"} />
        )}

        {activeTab === "payments" && (
          selectedSeason ? (
            <div data-testid="league-flow-payments" className="space-y-3">
              <SeasonPlayerIssues seasonId={selectedSeason.id} t={t} mode="payments" />
              <p className="text-xs text-muted-foreground">{t("league.admin.flow.paymentScope")}</p>
              <Link to="/admin/payments" className="inline-flex min-h-[44px] items-center gap-2 rounded-md border border-border px-3 text-xs font-semibold text-foreground hover:border-emerald-400/40">
                {t("league.admin.flow.openPaymentQueue")} <ArrowLeft className="h-4 w-4 rotate-180" aria-hidden />
              </Link>
            </div>
          ) : <NoSeasonSelected t={t} onCreate={openCreateSeason} canCreate={L.status !== "archived"} />
        )}

        {activeTab === "close" && (
          <div data-testid="league-flow-close" className="space-y-4">
            <LeagueLifecycleControls
              league={L}
              onChanged={refetch}
              onDeleted={() => window.location.assign("/admin/leagues")}
            />
            {selectedSeason ? (
              <SeasonClosePanel season={selectedSeason} format={L.format} leagueId={leagueId} onChanged={refetch} t={t} />
            ) : (
              <NoSeasonSelected t={t} onCreate={openCreateSeason} canCreate={L.status !== "archived"} />
            )}
          </div>
        )}
        </>}
        </section>
      ))}
    </div>
  );
}

type Translate = ReturnType<typeof useI18n>["t"];

function reportLifecycleResult(result: any, t: Translate, successKey: string) {
  if (result?.audit_failed) {
    const trace = typeof result.trace_id === "string" ? result.trace_id : "";
    toast.error(t("league.admin.lifecycle.auditFailed"), { description: trace || undefined });
    return false;
  }
  toast.success(t(successKey));
  return true;
}

function LeagueEditForm({ league, onChanged }: { league: any; onChanged: () => void }) {
  const { t } = useI18n();
  const update = useServerFn(staffUpdateLeague);
  const [name, setName] = useState(String(league.name ?? ""));
  const [sport, setSport] = useState(String(league.sport ?? "tennis"));
  const [city, setCity] = useState(String(league.city ?? ""));
  const [region, setRegion] = useState(String(league.region ?? ""));
  const [description, setDescription] = useState(String(league.description ?? ""));
  const save = useMutation({
    mutationFn: () => update({ data: {
      leagueId: league.id,
      patch: {
        name: name.trim(), sport: sport.trim(),
        city: city.trim() || null, region: region.trim() || null, description: description.trim() || null,
      },
    } }),
    onSuccess: (result: any) => {
      if (reportLifecycleResult(result, t, "league.admin.lifecycle.saved")) onChanged();
    },
    onError: () => toast.error(t("league.admin.lifecycle.saveFailed")),
  });

  return (
    <section className="rounded-2xl border border-emerald-500/15 bg-card p-5">
      <h2 className="font-display text-lg font-bold text-foreground">{t("league.admin.lifecycle.editLeague")}</h2>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Field label={t("league.admin.lifecycle.name")}>
          <input value={name} onChange={(e) => setName(e.target.value)} className={inp} maxLength={120} />
        </Field>
        <Field label={t("league.admin.lifecycle.sport")}>
          <input value={sport} onChange={(e) => setSport(e.target.value)} className={inp} maxLength={40} />
        </Field>
        <Field label={t("league.admin.lifecycle.city")}>
          <input value={city} onChange={(e) => setCity(e.target.value)} className={inp} maxLength={80} />
        </Field>
        <Field label={t("league.admin.lifecycle.region")}>
          <input value={region} onChange={(e) => setRegion(e.target.value)} className={inp} maxLength={80} />
        </Field>
        <Field label={t("league.admin.lifecycle.descriptionOptional")}>
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} className={`${inp} h-20`} maxLength={2000} />
        </Field>
      </div>
      <button
        type="button"
        onClick={() => save.mutate()}
        disabled={save.isPending || name.trim().length < 2 || sport.trim().length < 2}
        className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-md bg-emerald-500 px-3 text-xs font-semibold text-emerald-950 disabled:opacity-50"
      >
        {save.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
        {save.isPending ? t("league.admin.lifecycle.saving") : t("league.admin.lifecycle.save")}
      </button>
    </section>
  );
}

function LeagueLifecycleControls({
  league,
  onChanged,
  onDeleted,
}: {
  league: any;
  onChanged: () => void;
  onDeleted: () => void;
}) {
  const { t } = useI18n();
  const manage = useServerFn(staffManageLifecycle);
  const previewDelete = useServerFn(staffPreviewLeagueDelete);
  const deleteLeague = useServerFn(staffDeleteLeague);
  const [preview, setPreview] = useState<any | null>(null);
  const lifecycle = useMutation({
    mutationFn: (action: "league.hide" | "league.show" | "league.archive") =>
      manage({ data: { action, targetId: league.id } }),
    onSuccess: (result: any, action) => {
      if (reportLifecycleResult(result, t, action === "league.archive" ? "league.admin.lifecycle.archived" : "league.admin.lifecycle.saved")) onChanged();
    },
    onError: () => toast.error(t("league.admin.lifecycle.actionFailed")),
  });
  const checkDelete = useMutation({
    mutationFn: () => previewDelete({ data: { leagueId: league.id } }),
    onSuccess: setPreview,
    onError: () => toast.error(t("league.admin.lifecycle.deleteCheckFailed")),
  });
  const remove = useMutation({
    mutationFn: () => deleteLeague({ data: { leagueId: league.id } }),
    onSuccess: (result: any) => {
      if (result?.audit_failed) {
        reportLifecycleResult(result, t, "league.admin.lifecycle.deleted");
      } else if (!result?.ok) {
        toast.error(t("league.admin.lifecycle.deleteBlocked"));
        if (result?.counts) setPreview({ counts: result.counts, decision: { deletable: false } });
      } else {
        toast.success(t("league.admin.lifecycle.deleted"));
        onDeleted();
      }
    },
    onError: () => toast.error(t("league.admin.lifecycle.deleteFailed")),
  });
  const counts = preview?.counts ?? {};
  const deletable = preview?.decision?.deletable === true;
  const countLabels = {
    paid_entry_count: "league.admin.lifecycle.count.paid_entry_count",
    pending_entry_count: "league.admin.lifecycle.count.pending_entry_count",
    active_team_entry_count: "league.admin.lifecycle.count.active_team_entry_count",
    active_flex_entry_count: "league.admin.lifecycle.count.active_flex_entry_count",
    played_fixture_count: "league.admin.lifecycle.count.played_fixture_count",
    scheduled_fixture_count: "league.admin.lifecycle.count.scheduled_fixture_count",
    played_flex_match_count: "league.admin.lifecycle.count.played_flex_match_count",
    open_flex_match_count: "league.admin.lifecycle.count.open_flex_match_count",
    honour_record_count: "league.admin.lifecycle.count.honour_record_count",
    history_record_count: "league.admin.lifecycle.count.history_record_count",
  } as const;

  return (
    <section className="rounded-2xl border border-rose-500/15 bg-rose-500/5 p-5">
      <h2 className="font-display text-sm font-bold text-rose-100">{t("league.admin.lifecycle.lifecycleActions")}</h2>
      <p className="mt-1 text-xs text-rose-200/70">{t("league.admin.lifecycle.archiveKeepsHistory")}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" onClick={() => lifecycle.mutate(league.is_hidden ? "league.show" : "league.hide")} disabled={lifecycle.isPending || league.status === "archived"} className="inline-flex min-h-[44px] items-center gap-2 rounded-md border border-border px-3 text-xs disabled:opacity-50">
          {league.is_hidden ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
          {league.is_hidden ? t("league.admin.lifecycle.show") : t("league.admin.lifecycle.hide")}
        </button>
        <button type="button" onClick={() => lifecycle.mutate("league.archive")} disabled={lifecycle.isPending || league.status === "archived"} className="inline-flex min-h-[44px] items-center gap-2 rounded-md border border-amber-400/40 px-3 text-xs text-amber-100 disabled:opacity-50">
          <Archive className="h-4 w-4" /> {t("league.admin.lifecycle.archive")}
        </button>
        <button type="button" onClick={() => checkDelete.mutate()} disabled={checkDelete.isPending || remove.isPending} className="inline-flex min-h-[44px] items-center gap-2 rounded-md border border-rose-400/40 px-3 text-xs text-rose-100 disabled:opacity-50">
          {checkDelete.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
          {t("league.admin.lifecycle.previewDelete")}
        </button>
      </div>
      {preview && (
        <div className="mt-4 rounded-lg border border-border/60 bg-background/40 p-3" role="status">
          {!deletable && <p className="text-sm font-semibold text-amber-100">{t("league.admin.lifecycle.deleteBlocked")}</p>}
          <ul className="mt-2 grid gap-1 text-xs text-muted-foreground sm:grid-cols-2">
            {(Object.keys(countLabels) as Array<keyof typeof countLabels>).map((key) => (
              <li key={key}>{t(countLabels[key])}: {Number(counts[key] ?? 0)}</li>
            ))}
          </ul>
          {!deletable ? (
            <p className="mt-2 text-xs text-amber-100/80">{t("league.admin.lifecycle.deleteArchiveOffer")}</p>
          ) : (
            <button type="button" onClick={() => {
              if (window.confirm(t("league.admin.lifecycle.deleteConfirm"))) remove.mutate();
            }} disabled={remove.isPending} className="mt-3 inline-flex min-h-[44px] items-center gap-2 rounded-md bg-rose-600 px-3 text-xs font-semibold text-white disabled:opacity-50">
              {remove.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
              {remove.isPending ? t("league.admin.lifecycle.deleting") : t("league.admin.lifecycle.delete")}
            </button>
          )}
        </div>
      )}
    </section>
  );
}

function SeasonRow({
  season,
  onChanged,
  format,
  t,
}: {
  season: any;
  onChanged: () => void;
  format?: string;
  t: Translate;
}) {
  const update = useServerFn(staffUpdateSeason);
  const manage = useServerFn(staffManageLifecycle);
  const isFlex = leagueTier(format) === "flex";
  const [name, setName] = useState<string>(season.name);
  const [maxTeams, setMaxTeams] = useState<string>(String(season.max_teams ?? 32));
  const [startsAt, setStartsAt] = useState<string>(season.starts_at ? String(season.starts_at).slice(0, 10) : "");
  const [endsAt, setEndsAt] = useState<string>(season.ends_at ? String(season.ends_at).slice(0, 10) : "");
  const [conduct, setConduct] = useState<string>(String(season.code_of_conduct_md ?? ""));
  const [reopenReason, setReopenReason] = useState("");
  const [priceRm, setPriceRm] = useState<string>((Number(season.entry_fee_cents ?? 0) / 100).toFixed(2));
  const setPrice = useServerFn(staffSetSeasonEntryPrice);
  const priceMut = useMutation({
    mutationFn: (entryFeeCents: number) =>
      setPrice({ data: { seasonId: season.id, entryFeeCents, expectedEntryFeeCents: Number(season.entry_fee_cents ?? 0) } }),
    onSuccess: (result: any) => {
      if (reportLifecycleResult(result, t, "league.admin.lifecycle.priceSaved")) onChanged();
    },
    onError: (error: any) => {
      toast.error(
        String(error?.message ?? "").includes("RECORD_CHANGED")
          ? t("league.admin.lifecycle.priceChanged")
          : t("league.admin.lifecycle.saveFailed"),
      );
    },
  });
  const saveMut = useMutation({
    mutationFn: () =>
      update({
        data: {
          seasonId: season.id,
          patch: {
            name: name.trim(),
            max_teams: Math.max(2, Number(maxTeams) || 32),
            starts_at: startsAt ? new Date(`${startsAt}T00:00:00.000Z`).toISOString() : null,
            ends_at: endsAt ? new Date(`${endsAt}T23:59:59.999Z`).toISOString() : null,
            code_of_conduct_md: conduct.trim() || null,
          },
        },
      }),
    onSuccess: (result: any) => {
      if (reportLifecycleResult(result, t, "league.admin.lifecycle.saved")) onChanged();
    },
    onError: () => toast.error(t("league.admin.lifecycle.saveFailed")),
  });
  const lifecycle = useMutation({
    mutationFn: (action: "season.hide" | "season.show" | "season.archive" | "season.registration.open" | "season.registration.close" | "season.reopen") =>
      manage({ data: { action, targetId: season.id, reason: action === "season.reopen" ? reopenReason.trim() : undefined } }),
    onSuccess: (result: any, action) => {
      const key = action === "season.archive" ? "league.admin.lifecycle.archived" : action === "season.reopen" ? "league.admin.lifecycle.reopened" : "league.admin.lifecycle.saved";
      if (reportLifecycleResult(result, t, key)) onChanged();
      if (action === "season.reopen") setReopenReason("");
    },
    onError: () => toast.error(t("league.admin.lifecycle.actionFailed")),
  });

  const registrationCanOpen = ["open", "active"].includes(season.status);
  const lifecycleDisabled = lifecycle.isPending || season.status === "archived";
  return (
    <div className="rounded-lg border border-emerald-500/15 bg-card/60 p-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-[10px] uppercase tracking-wider text-muted-foreground">
            {t("league.admin.lifecycle.seasonName")}
          </span>
          <input value={name} onChange={(e) => setName(e.target.value)} className={inp} maxLength={120} />
        </label>
        <label className="block">
          <span className="mb-1 block text-[10px] uppercase tracking-wider text-muted-foreground">
            {isFlex ? t("league.admin.lifecycle.maxPlayers") : t("league.admin.lifecycle.maxTeams")}
          </span>
          <input
            value={maxTeams}
            onChange={(e) => setMaxTeams(e.target.value)}
            className={inp}
            inputMode="numeric"
            type="number"
            min={2}
            max={256}
          />
        </label>
        <Field label={t("league.admin.lifecycle.starts")}>
          <input type="date" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} className={inp} />
        </Field>
        <Field label={t("league.admin.lifecycle.ends")}>
          <input type="date" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} className={inp} />
        </Field>
        <Field label={t("league.admin.lifecycle.codeOfConduct")}>
          <textarea value={conduct} onChange={(e) => setConduct(e.target.value)} className={`${inp} h-20`} maxLength={8000} />
        </Field>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" onClick={() => lifecycle.mutate(season.is_hidden ? "season.show" : "season.hide")} disabled={lifecycleDisabled} className="inline-flex min-h-[44px] items-center gap-2 rounded-md border border-border px-3 text-xs disabled:opacity-50">
          {season.is_hidden ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
          {season.is_hidden ? t("league.admin.lifecycle.show") : t("league.admin.lifecycle.hide")}
        </button>
        <button type="button" onClick={() => lifecycle.mutate(season.registration_open ? "season.registration.close" : "season.registration.open")} disabled={lifecycleDisabled || (!season.registration_open && !registrationCanOpen)} className="inline-flex min-h-[44px] items-center rounded-md border border-emerald-400/30 px-3 text-xs disabled:opacity-50">
          {season.registration_open ? t("league.admin.lifecycle.closeRegistration") : t("league.admin.lifecycle.openRegistration")}
        </button>
        <button type="button" onClick={() => {
          if (window.confirm(t("league.admin.lifecycle.archiveConfirm"))) lifecycle.mutate("season.archive");
        }} disabled={lifecycleDisabled} className="inline-flex min-h-[44px] items-center gap-2 rounded-md border border-amber-400/40 px-3 text-xs text-amber-100 disabled:opacity-50">
          <Archive className="h-4 w-4" /> {t("league.admin.lifecycle.archive")}
        </button>
        {season.status === "completed" && (
          <div className="flex min-w-[240px] flex-1 gap-2">
            <input value={reopenReason} onChange={(e) => setReopenReason(e.target.value)} minLength={8} maxLength={500} className={inp} placeholder={t("league.admin.lifecycle.reopenReason")} aria-label={t("league.admin.lifecycle.reopenReason")} />
            <button type="button" onClick={() => lifecycle.mutate("season.reopen")} disabled={lifecycleDisabled || reopenReason.trim().length < 8} className="inline-flex min-h-[44px] items-center rounded-md border border-sky-400/40 px-3 text-xs disabled:opacity-50">{t("league.admin.lifecycle.reopen")}</button>
          </div>
        )}
      </div>
      {season.status === "completed" ? (
        <p className="mt-3 text-xs text-muted-foreground">{t("league.admin.lifecycle.priceLocked")}</p>
      ) : (
        <section className="mt-3 rounded-lg border border-border/60 p-3">
          <label htmlFor={`season-price-${season.id}`} className="block text-xs text-muted-foreground">{t("league.admin.lifecycle.entryFeeRm")}</label>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <input
              id={`season-price-${season.id}`}
              value={priceRm}
              onChange={(event) => setPriceRm(event.target.value)}
              inputMode="decimal"
              className="min-h-[44px] w-32 rounded-md border border-border bg-background px-3 text-sm"
            />
            <button
              type="button"
              disabled={priceMut.isPending}
              onClick={() => {
                const cents = strictCentsFromRm(priceRm);
                if (cents === null) {
                  toast.error(t("league.admin.lifecycle.priceInvalid"));
                  return;
                }
                if (window.confirm(t("league.admin.lifecycle.priceConfirm"))) priceMut.mutate(cents);
              }}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-md border border-border px-3 text-xs disabled:opacity-50"
            >
              {priceMut.isPending ? t("league.admin.lifecycle.saving") : t("league.admin.lifecycle.savePrice")}
            </button>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">{t("league.admin.lifecycle.priceFutureOnly")}</p>
        </section>
      )}
      <SeasonDeleteControls seasonId={season.id} onDeleted={onChanged} t={t} />
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <div className="text-[11px] text-muted-foreground">
          {season.entryCount} {isFlex ? t("league.admin.lifecycle.players") : t("league.admin.lifecycle.teams")} · {season.starts_at?.slice(0, 10) ?? "—"} →{" "}
          {season.ends_at?.slice(0, 10) ?? "—"}
        </div>
        <button
          type="button"
          onClick={() => saveMut.mutate()}
          disabled={saveMut.isPending}
          className="inline-flex min-h-[44px] items-center gap-1 rounded-md bg-emerald-500 px-3 text-xs font-semibold text-emerald-950 hover:bg-emerald-400 disabled:opacity-60"
        >
          <Save className="h-4 w-4" /> {saveMut.isPending ? t("league.admin.lifecycle.saving") : t("league.admin.lifecycle.save")}
        </button>
      </div>
    </div>
  );
}

/** C4 / C3-E-g — each player's failed payments and disputes in this season, loaded on request from real rows. */
function NoSeasonSelected({ t, onCreate, canCreate }: { t: Translate; onCreate: () => void; canCreate: boolean }) {
  return (
    <section role="status" className="rounded-2xl border border-dashed border-border/70 bg-card/40 p-5">
      <p className="text-sm text-muted-foreground">{t("league.admin.flow.noSeason")}</p>
      {canCreate && (
        <button type="button" onClick={onCreate} className="mt-3 inline-flex min-h-[44px] items-center gap-2 rounded-md border border-border px-3 text-xs font-semibold text-foreground hover:border-emerald-400/40">
          <Plus className="h-4 w-4" /> {t("league.admin.lifecycle.createSeason")}
        </button>
      )}
    </section>
  );
}

function useSeasonReadiness(seasonId: string) {
  const readinessFn = useServerFn(getSeasonCloseReadiness);
  return useQuery({
    queryKey: ["season-close-readiness", seasonId],
    queryFn: () => readinessFn({ data: { season_id: seasonId } }),
  });
}

function SeasonDisputePanel({ seasonId, seasonName, leagueId, t }: { seasonId: string; seasonName: string; leagueId: string; t: Translate }) {
  const readiness = useSeasonReadiness(seasonId);
  return (
    <section data-testid="league-flow-disputes" className="space-y-3 rounded-2xl border border-border/60 bg-card p-4">
      <h2 className="font-display text-lg font-bold text-foreground">{t("league.admin.flow.disputeReadiness")}</h2>
      {readiness.isLoading && <p className="text-sm text-muted-foreground" aria-busy="true">{t("league.admin.flow.readinessLoading")}</p>}
      {readiness.isError && (
        <div role="alert" className="space-y-2 text-sm text-rose-200">
          <p>{t("league.admin.flow.readinessFailed")}</p>
          <button type="button" onClick={() => readiness.refetch()} className="inline-flex min-h-[44px] items-center rounded-md border border-border px-3 text-xs">{t("league.admin.issues.retry")}</button>
        </div>
      )}
      {readiness.data && <SeasonCloseReadiness readiness={readiness.data} seasonName={seasonName} leagueId={leagueId} />}
      <Link to="/admin/competitions" className="inline-flex min-h-[44px] items-center gap-2 rounded-md border border-border px-3 text-xs font-semibold text-foreground hover:border-emerald-400/40">
        {t("league.admin.flow.openDisputeQueue")} <ArrowLeft className="h-4 w-4 rotate-180" aria-hidden />
      </Link>
    </section>
  );
}

function SeasonClosePanel({ season, format, leagueId, onChanged, t }: { season: any; format?: string; leagueId: string; onChanged: () => void; t: Translate }) {
  const closeFlex = useServerFn(closeFlexSeason);
  const closeTeam = useServerFn(closeLeagueSeason);
  const teamCloseUnavailable = leagueTier(format) === "team";
  const close = teamCloseUnavailable ? closeTeam : closeFlex;
  const readiness = useSeasonReadiness(season.id);
  const closeMut = useMutation({
    mutationFn: async () => {
      await executeSeasonCloseWithReadiness({
        seasonId: season.id,
        seasonName: season.name,
        readiness: readiness.data,
        closeFn: close,
      });
    },
    onSuccess: () => {
      toast.success(t("league.admin.lifecycle.seasonClosed"));
      onChanged();
    },
    onError: () => toast.error(t("league.admin.lifecycle.closeFailed")),
  });

  return (
    <section data-testid="league-flow-close-season" className="space-y-3 rounded-2xl border border-amber-400/20 bg-card p-4">
      <h2 className="font-display text-lg font-bold text-foreground">{t("league.admin.flow.closeSeason")}</h2>
      {season.status === "completed" ? (
        <p className="text-sm text-muted-foreground">{t("league.admin.lifecycle.seasonClosed")}</p>
      ) : (
        <>
          {readiness.isLoading && <p className="text-sm text-muted-foreground" aria-busy="true">{t("league.admin.flow.readinessLoading")}</p>}
          {readiness.isError && (
            <div role="alert" className="space-y-2 text-sm text-rose-200">
              <p>{t("league.admin.flow.readinessFailed")}</p>
              <button type="button" onClick={() => readiness.refetch()} className="inline-flex min-h-[44px] items-center rounded-md border border-border px-3 text-xs">{t("league.admin.issues.retry")}</button>
            </div>
          )}
          {teamCloseUnavailable && (
            <p role="status" className="text-sm text-amber-100">
              {LEAGUE_SEASON_CLOSE_DISABLED_MESSAGE}
            </p>
          )}
          {readiness.data && <SeasonCloseReadiness readiness={readiness.data} seasonName={season.name} leagueId={leagueId} />}
          <button
            type="button"
            onClick={() => closeMut.mutate()}
            disabled={teamCloseUnavailable || closeMut.isPending || readiness.isLoading || readiness.isError || !readiness.data}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-md border border-amber-400/40 px-3 text-xs text-amber-100 hover:bg-amber-500/10 disabled:opacity-50"
          >
            {closeMut.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {closeMut.isPending ? t("league.admin.lifecycle.saving") : t("league.admin.lifecycle.closeToPlayoffs")}
          </button>
        </>
      )}
    </section>
  );
}

function SeasonPlayerIssues({ seasonId, t, mode = "all" }: { seasonId: string; t: Translate; mode?: "all" | "payments" }) {
  const load = useServerFn(staffGetSeasonPlayerIssues);
  const issues = useQuery({
    queryKey: ["season-player-issues", seasonId],
    queryFn: () => load({ data: { seasonId } }),
  });
  const result: any = issues.data;
  const rows = (result?.issues ?? []).filter((issue: any) => mode === "all" || issue.kind === "payment_failed");
  return (
    <section data-testid={mode === "payments" ? "season-payment-issues" : "season-player-issues"} className="space-y-3 rounded-2xl border border-border/60 bg-card p-4">
      <h2 className="font-display text-lg font-bold text-foreground">{mode === "payments" ? t("league.admin.flow.paymentFailures") : t("league.admin.issues.title")}</h2>
      <div role="status">
          {issues.isLoading && <p className="text-xs text-muted-foreground">{t("league.admin.issues.loading")}</p>}
          {issues.isError && (
            <p className="text-xs text-rose-200" role="alert">
              {t("league.admin.issues.loadFailed")}{" "}
              <button type="button" onClick={() => issues.refetch()} className="underline">{t("league.admin.issues.retry")}</button>
            </p>
          )}
          {issues.isSuccess && rows.length === 0 && <p className="text-xs text-muted-foreground">{mode === "payments" ? t("league.admin.flow.noPaymentFailures") : t("league.admin.issues.empty")}</p>}
          {issues.isSuccess && rows.length > 0 && (
            <ul className="grid gap-2 text-xs">
              {rows.map((issue: any, index: number) => (
                <li key={`${issue.kind}-${issue.reference}-${index}`} className="rounded-md border border-border/60 p-2">
                  <span className="font-semibold">{result.names[issue.userId] || String(issue.userId).slice(0, 8)}</span>
                  {" — "}
                  {issue.kind === "payment_failed" ? t("league.admin.issues.paymentFailed") : t("league.admin.issues.dispute")}
                  {issue.kind === "payment_failed" && typeof issue.amountCents === "number"
                    ? ` · ${issue.currency ?? "MYR"} ${(issue.amountCents / 100).toFixed(2)}`
                    : ""}
                  {issue.at ? ` · ${new Date(issue.at).toLocaleDateString()}` : ""}
                  {` · ${String(issue.reference).slice(0, 8)}`}
                </li>
              ))}
            </ul>
          )}
          {mode === "all" && issues.isSuccess && <p className="mt-2 text-[11px] text-muted-foreground">{t("league.admin.issues.notRecorded")}</p>}
      </div>
    </section>
  );
}

function SeasonDeleteControls({ seasonId, onDeleted, t }: { seasonId: string; onDeleted: () => void; t: Translate }) {
  const previewDelete = useServerFn(staffPreviewSeasonDelete);
  const deleteSeason = useServerFn(staffDeleteSeason);
  const [preview, setPreview] = useState<any | null>(null);
  const check = useMutation({
    mutationFn: () => previewDelete({ data: { seasonId } }),
    onSuccess: setPreview,
  });
  const remove = useMutation({
    mutationFn: () => deleteSeason({ data: { seasonId, expectedState: preview?.expectedState } }),
    onSuccess: (result: any) => {
      if (result?.audit_failed) {
        toast.error(t("league.admin.lifecycle.auditFailed"), { description: result.trace_id ? `Trace ID: ${result.trace_id}` : undefined });
      } else if (result?.reason === "RECORD_CHANGED_REPREVIEW") {
        setPreview(null);
        toast.error(t("league.admin.lifecycle.seasonDeleteChanged"));
      } else if (!result?.ok) {
        setPreview({ counts: result?.counts ?? preview?.counts ?? {}, decision: { deletable: false } });
      } else {
        toast.success(t("league.admin.lifecycle.seasonDeleted"));
        setPreview(null);
        onDeleted();
      }
    },
  });
  const counts = preview?.counts ?? {};
  const deletable = preview?.decision?.deletable === true;
  const countLabels = {
    paid_entry_count: "league.admin.lifecycle.count.paid_entry_count",
    pending_entry_count: "league.admin.lifecycle.count.pending_entry_count",
    active_team_entry_count: "league.admin.lifecycle.count.active_team_entry_count",
    active_flex_entry_count: "league.admin.lifecycle.count.active_flex_entry_count",
    played_fixture_count: "league.admin.lifecycle.count.played_fixture_count",
    scheduled_fixture_count: "league.admin.lifecycle.count.scheduled_fixture_count",
    played_flex_match_count: "league.admin.lifecycle.count.played_flex_match_count",
    open_flex_match_count: "league.admin.lifecycle.count.open_flex_match_count",
    honour_record_count: "league.admin.lifecycle.count.honour_record_count",
    history_record_count: "league.admin.lifecycle.count.history_record_count",
  } as const;

  return (
    <section className="mt-3 rounded-lg border border-rose-500/15 bg-rose-500/5 p-3">
      <button type="button" onClick={() => check.mutate()} disabled={check.isPending || remove.isPending} className="inline-flex min-h-[44px] items-center gap-2 rounded-md border border-rose-400/40 px-3 text-xs text-rose-100 disabled:opacity-50">
        {check.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
        {check.isPending ? t("league.admin.lifecycle.checkingSeasonDelete") : t("league.admin.lifecycle.previewSeasonDelete")}
      </button>
      {check.isError && <p className="mt-2 text-xs text-rose-200" role="alert">{t("league.admin.lifecycle.seasonDeleteCheckFailed")}</p>}
      {remove.isError && <p className="mt-2 text-xs text-rose-200" role="alert">{t("league.admin.lifecycle.seasonDeleteFailed")}</p>}
      {preview && (
        <div className="mt-3 rounded-md border border-border/60 bg-background/40 p-3" role="status">
          {!deletable && <p className="text-sm font-semibold text-amber-100">{t("league.admin.lifecycle.seasonDeleteBlocked")}</p>}
          <ul className="mt-2 grid gap-1 text-xs text-muted-foreground sm:grid-cols-2">
            {(Object.keys(countLabels) as Array<keyof typeof countLabels>).map((key) => (
              <li key={key}>{t(countLabels[key])}: {Number(counts[key] ?? 0)}</li>
            ))}
          </ul>
          {!deletable ? (
            <p className="mt-2 text-xs text-amber-100/80">{t("league.admin.lifecycle.seasonDeleteArchiveOffer")}</p>
          ) : (
            <>
              <p className="mt-2 text-xs text-muted-foreground">{t("league.admin.lifecycle.seasonDeleteSafe")}</p>
              <button type="button" onClick={() => {
                if (window.confirm(t("league.admin.lifecycle.seasonDeleteConfirm"))) remove.mutate();
              }} disabled={remove.isPending} className="mt-3 inline-flex min-h-[44px] items-center gap-2 rounded-md bg-rose-600 px-3 text-xs font-semibold text-white disabled:opacity-50">
                {remove.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                {remove.isPending ? t("league.admin.lifecycle.deleting") : t("league.admin.lifecycle.deleteSeason")}
              </button>
            </>
          )}
        </div>
      )}
    </section>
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
 * The close checklist: one row per blocker, green tick at zero. Team close stays
 * disabled while its database transaction is being repaired; Flex close keeps
 * its existing confirmation and dispute-override flow.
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
  const { t } = useI18n();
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
      if (name.trim().length < 2) throw new Error(t("league.admin.lifecycle.nameRequired"));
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
      toast.success(t("league.admin.lifecycle.seasonCreated"));
      onCreated();
    },
    onError: () => toast.error(t("league.admin.lifecycle.createFailed")),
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
        <h2 className="font-display text-xl font-bold text-foreground">{t("league.admin.lifecycle.newSeason")}</h2>
        <div className="mt-5 space-y-4">
          <Field label={t("league.admin.lifecycle.seasonName")}>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={inp}
              placeholder={t("league.admin.lifecycle.seasonNamePlaceholder")}
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("league.admin.lifecycle.entryFeeRm")}>
              <input
                value={feeRm}
                onChange={(e) => setFeeRm(e.target.value)}
                className={inp}
                inputMode="decimal"
                placeholder={t("league.admin.lifecycle.freeAmountPlaceholder")}
              />
            </Field>
            <Field label={isFlex ? t("league.admin.lifecycle.maxPlayers") : t("league.admin.lifecycle.maxTeams")}>
              <input
                value={maxTeams}
                onChange={(e) => setMaxTeams(e.target.value)}
                className={inp}
                inputMode="numeric"
              />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("league.admin.lifecycle.starts")}>
              <input
                type="date"
                value={startsAt}
                onChange={(e) => setStartsAt(e.target.value)}
                className={inp}
              />
            </Field>
            <Field label={t("league.admin.lifecycle.ends")}>
              <input
                type="date"
                value={endsAt}
                onChange={(e) => setEndsAt(e.target.value)}
                className={inp}
              />
            </Field>
          </div>
          <Field label={t("league.admin.lifecycle.codeOfConductOptional")}>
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
            {t("league.admin.lifecycle.cancel")}
          </button>
          <button
            onClick={() => m.mutate()}
            disabled={m.isPending}
            className="rounded-md bg-emerald-500 px-3 py-2 text-xs font-semibold text-emerald-950 hover:bg-emerald-400 disabled:opacity-60"
          >
            {m.isPending ? t("league.admin.lifecycle.creating") : t("league.admin.lifecycle.createSeason")}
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
