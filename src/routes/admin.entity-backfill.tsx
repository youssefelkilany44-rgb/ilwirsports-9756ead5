/**
 * Admin → Entity Backfill (Phase 6.1)
 *
 * Three panels, one page:
 *   1. Session backfill — filter sessions missing a city, bulk-assign
 *      a city/venue so they ground sport+city hubs.
 *   2. Club seeding — quick-seed presets (Malaysia, Singapore, …)
 *      or a manual single-club form.
 *   3. Readiness report — per priority sport, shows whether the
 *      sport+city graph crosses the article generation threshold.
 */
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Fragment, useMemo, useState } from "react";
import {
  listSessionsForBackfill,
  bulkUpdateSessions,
  createClubs,
  quickSeedClubs,
  listQuickSeedPresets,
  getReadinessReport,
} from "@/lib/admin-entity-backfill.functions";
import { batchGenerateArticleClusters } from "@/lib/admin-article-batch.functions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { SPORTS } from "@/lib/seo-taxonomy";
import { toast } from "sonner";

function downloadCsv(filename: string, rows: Record<string, unknown>[]) {
  if (!rows.length) return;
  const headers = Object.keys(rows[0]);
  const esc = (v: unknown) => {
    const s = v == null ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [headers.join(","), ...rows.map((r) => headers.map((h) => esc(r[h])).join(","))].join(
    "\n",
  );
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export const Route = createFileRoute("/admin/entity-backfill")({
  component: Page,
  head: () => ({ meta: [{ title: "Entity Backfill · ILWIR Admin" }] }),
});

function Page() {
  return (
    <div className="container max-w-6xl py-8 space-y-8">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold">Entity Backfill</h1>
        <p className="text-sm text-muted-foreground">
          Backfill sessions with real city/venue values and seed clubs so the
          sport→city→club→session graph can power grounded article generation.
        </p>
      </header>
      <SessionBackfillPanel />
      <ClubSeedingPanel />
      <ReadinessPanel />
    </div>
  );
}

/* ----------------------- Session backfill ----------------------- */
function SessionBackfillPanel() {
  const list = useServerFn(listSessionsForBackfill);
  const bulk = useServerFn(bulkUpdateSessions);
  const [sportSlug, setSportSlug] = useState("");
  const [city, setCity] = useState("");
  const [venue, setVenue] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const q = useQuery({
    queryKey: ["backfill-sessions", sportSlug],
    queryFn: () =>
      list({ data: { sport_slug: sportSlug || undefined, missing: "city", limit: 200 } }),
  });
  const mutation = useMutation({
    mutationFn: () =>
      bulk({
        data: {
          session_ids: [...selected],
          city: city || undefined,
          venue_name: venue || undefined,
        },
      }),
    onSuccess: () => {
      toast.success("Sessions updated");
      setSelected(new Set());
      setCity("");
      setVenue("");
      q.refetch();
    },
    onError: (e: any) => {
      toast.error(e?.message ?? "Failed to update sessions");
    },
  });

  const toggle = (id: string) => {
    setSelected((s) => {
      const n = new Set(s);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });
  };
  const toggleAll = () => {
    if (!q.data) return;
    setSelected((s) =>
      s.size === q.data.rows.length ? new Set() : new Set(q.data.rows.map((r: any) => r.id)),
    );
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>1 · Session backfill</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-sm">
            <div className="text-muted-foreground mb-1">Sport</div>
            <select
              className="rounded border px-2 py-1 bg-background min-w-40"
              value={sportSlug}
              onChange={(e) => setSportSlug(e.target.value)}
            >
              <option value="">All sports</option>
              {SPORTS.map((s) => (
                <option key={s.slug} value={s.slug}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm flex-1 min-w-40">
            <div className="text-muted-foreground mb-1">Assign city</div>
            <input
              className="w-full rounded border px-2 py-1 bg-background"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="Kuala Lumpur"
            />
          </label>
          <label className="text-sm flex-1 min-w-40">
            <div className="text-muted-foreground mb-1">Assign venue (optional)</div>
            <input
              className="w-full rounded border px-2 py-1 bg-background"
              value={venue}
              onChange={(e) => setVenue(e.target.value)}
            />
          </label>
          <Button
            variant="outline"
            disabled={!q.data?.rows.length}
            onClick={() =>
              downloadCsv(
                `backfill-queue-${sportSlug || "all"}.csv`,
                (q.data?.rows ?? []).map((r: any) => ({
                  id: r.id,
                  title: r.title,
                  start_at: r.start_at,
                  missing_city: r.city ? "" : "yes",
                  missing_venue: r.venue_id ? "" : "yes",
                  lat: r.lat ?? "",
                  lng: r.lng ?? "",
                })),
              )
            }
          >
            Export CSV
          </Button>
          <Button
            disabled={selected.size === 0 || (!city && !venue) || mutation.isPending}
            onClick={() => mutation.mutate()}
          >
            {mutation.isPending ? "Updating…" : `Apply to ${selected.size}`}
          </Button>
        </div>
        {mutation.error && (
          <p className="text-sm text-destructive">{(mutation.error as Error).message}</p>
        )}
        {mutation.data && (
          <p className="text-sm text-emerald-600">Updated {mutation.data.updated} session(s).</p>
        )}

        <div className="overflow-x-auto border rounded">
          <table className="w-full text-sm">
            <thead className="text-left text-muted-foreground bg-muted/40">
              <tr>
                <th className="p-2">
                  <input
                    type="checkbox"
                    checked={
                      !!q.data && selected.size === q.data.rows.length && q.data.rows.length > 0
                    }
                    onChange={toggleAll}
                  />
                </th>
                <th className="p-2">Title</th>
                <th className="p-2">Start</th>
                <th className="p-2">City</th>
                <th className="p-2">Venue</th>
              </tr>
            </thead>
            <tbody>
              {q.isLoading && (
                <tr>
                  <td colSpan={5} className="p-4 text-center text-muted-foreground">
                    Loading…
                  </td>
                </tr>
              )}
              {q.data?.rows.map((r: any) => (
                <tr key={r.id} className="border-t">
                  <td className="p-2">
                    <input
                      type="checkbox"
                      checked={selected.has(r.id)}
                      onChange={() => toggle(r.id)}
                    />
                  </td>
                  <td className="p-2">{r.title}</td>
                  <td className="p-2 text-xs">{new Date(r.start_at).toLocaleString()}</td>
                  <td className="p-2 text-xs text-destructive">{r.city ?? "—"}</td>
                  <td className="p-2 text-xs">{r.venue_name ?? "—"}</td>
                </tr>
              ))}
              {q.data && q.data.rows.length === 0 && (
                <tr>
                  <td colSpan={5} className="p-4 text-center text-muted-foreground">
                    No sessions missing city. ✓
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}

/* ----------------------- Club seeding ----------------------- */
function ClubSeedingPanel() {
  const presetsFn = useServerFn(listQuickSeedPresets);
  const seed = useServerFn(quickSeedClubs);
  const create = useServerFn(createClubs);
  const presetsQ = useQuery({ queryKey: ["seed-presets"], queryFn: () => presetsFn() });

  const seedM = useMutation({
    mutationFn: (country: string) => seed({ data: { country } }),
    onSuccess: (res: any) => {
      toast.success(`Seeded ${res?.created?.length ?? 0} clubs`);
      presetsQ.refetch();
    },
    onError: (e: any) => {
      toast.error(e?.message ?? "Seeding failed");
    },
  });

  const [manual, setManual] = useState({ sport_slug: "football", city: "", name: "" });
  const createM = useMutation({
    mutationFn: () => create({ data: { clubs: [manual] } }),
    onSuccess: () => {
      toast.success("Club created");
      setManual({ sport_slug: manual.sport_slug, city: "", name: "" });
      presetsQ.refetch();
    },
    onError: (e: any) => {
      toast.error(e?.message ?? "Failed to create club");
    },
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>2 · Club seeding</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div>
          <div className="text-sm font-medium mb-2">
            Quick seed (8 sports × city, real club records only)
          </div>
          <div className="flex flex-wrap gap-2">
            {presetsQ.data?.presets.map((p: any) => (
              <Button
                key={p.country}
                variant="outline"
                size="sm"
                disabled={seedM.isPending}
                onClick={() => seedM.mutate(p.country)}
              >
                {p.country}
              </Button>
            ))}
          </div>
          {seedM.error && (
            <p className="text-sm text-destructive mt-2">{(seedM.error as Error).message}</p>
          )}
          {seedM.data && (
            <p className="text-sm text-muted-foreground mt-2">
              Created {seedM.data.created.length} · Skipped {seedM.data.skipped.length}
            </p>
          )}
        </div>

        <div className="border-t pt-4">
          <div className="text-sm font-medium mb-2">Manual single club</div>
          <div className="flex flex-wrap items-end gap-3">
            <label className="text-sm">
              <div className="text-muted-foreground mb-1">Sport</div>
              <select
                className="rounded border px-2 py-1 bg-background"
                value={manual.sport_slug}
                onChange={(e) => setManual({ ...manual, sport_slug: e.target.value })}
              >
                {SPORTS.map((s) => (
                  <option key={s.slug} value={s.slug}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm">
              <div className="text-muted-foreground mb-1">City</div>
              <input
                className="rounded border px-2 py-1 bg-background"
                value={manual.city}
                onChange={(e) => setManual({ ...manual, city: e.target.value })}
              />
            </label>
            <label className="text-sm flex-1 min-w-48">
              <div className="text-muted-foreground mb-1">Club name</div>
              <input
                className="w-full rounded border px-2 py-1 bg-background"
                value={manual.name}
                onChange={(e) => setManual({ ...manual, name: e.target.value })}
              />
            </label>
            <Button
              disabled={!manual.city || !manual.name || createM.isPending}
              onClick={() => createM.mutate()}
            >
              {createM.isPending ? "Creating…" : "Create club"}
            </Button>
          </div>
          {createM.error && (
            <p className="text-sm text-destructive mt-2">{(createM.error as Error).message}</p>
          )}
          {createM.data && (
            <p className="text-sm text-muted-foreground mt-2">
              Created {createM.data.created.length} · Skipped {createM.data.skipped.length}
              {createM.data.skipped[0] && ` · ${createM.data.skipped[0].reason}`}
            </p>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

/* ----------------------- Readiness ----------------------- */
function ReadinessPanel() {
  const fn = useServerFn(getReadinessReport);
  const runBatch = useServerFn(batchGenerateArticleClusters);
  const q = useQuery({ queryKey: ["readiness-report"], queryFn: () => fn() });
  const rows = q.data?.rows ?? [];
  const summary = q.data?.summary;
  const [openSport, setOpenSport] = useState<string | null>(null);
  const ready = useMemo(() => rows.filter((r: any) => r.article_ready), [rows]);
  const blocked = useMemo(() => rows.filter((r: any) => !r.article_ready), [rows]);

  const rerun = useMutation({
    mutationFn: (dry: boolean) => runBatch({ data: { max_per_sport: 15, dry_run: dry } }),
    onSuccess: (res: any) => {
      toast.success(
        `Cluster run complete (${res?.summary?.articles_generated ?? 0} generated, ${res?.summary?.articles_skipped ?? 0} skipped)`,
      );
      q.refetch();
    },
    onError: (e: any) => {
      toast.error(e?.message ?? "Cluster generation failed");
    },
  });

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle>3 · Readiness for article generation</CardTitle>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => q.refetch()} disabled={q.isFetching}>
            {q.isFetching ? "Refreshing…" : "Refresh"}
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={ready.length === 0 || rerun.isPending}
            onClick={() => rerun.mutate(true)}
          >
            Preview clusters
          </Button>
          <Button
            size="sm"
            disabled={ready.length === 0 || rerun.isPending}
            onClick={() => rerun.mutate(false)}
          >
            {rerun.isPending ? "Generating…" : "Re-run cluster generation"}
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {summary && (
          <div className="grid grid-cols-3 gap-3 text-sm">
            <Stat label="Sports total" value={summary.sports_total} />
            <Stat label="Ready" value={summary.sports_ready} tone="ok" />
            <Stat label="Blocked" value={summary.sports_blocked} tone="warn" />
          </div>
        )}

        <div className="overflow-x-auto border rounded">
          <table className="w-full text-sm">
            <thead className="text-left text-muted-foreground bg-muted/40">
              <tr>
                <th className="p-2"></th>
                <th className="p-2">Sport</th>
                <th className="p-2">Sessions</th>
                <th className="p-2">Clubs</th>
                <th className="p-2">Cities</th>
                <th className="p-2">Ready cities</th>
                <th className="p-2">Countries</th>
                <th className="p-2">Article-ready</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r: any) => {
                const open = openSport === r.sport_slug;
                return (
                  <Fragment key={r.sport_slug}>
                    <tr key={r.sport_slug} className="border-t">
                      <td className="p-2">
                        <button
                          className="text-xs underline text-muted-foreground"
                          onClick={() => setOpenSport(open ? null : r.sport_slug)}
                        >
                          {open ? "Hide" : "Drill"}
                        </button>
                      </td>
                      <td className="p-2 font-medium">{r.sport_name}</td>
                      <td className="p-2">{r.total_sessions}</td>
                      <td className="p-2">{r.total_clubs}</td>
                      <td className="p-2">{r.cities_total}</td>
                      <td className="p-2">{r.cities_ready}</td>
                      <td className="p-2">{r.countries}</td>
                      <td className="p-2">
                        {r.article_ready ? (
                          <span className="text-emerald-600 font-medium">YES</span>
                        ) : (
                          <span className="text-muted-foreground">NO</span>
                        )}
                      </td>
                    </tr>
                    {open && (
                      <tr key={`${r.sport_slug}-drill`} className="bg-muted/20">
                        <td colSpan={8} className="p-3">
                          {r.ready_cities.length === 0 ? (
                            <div className="text-xs text-muted-foreground">
                              No city has ≥3 sessions or ≥2 clubs for {r.sport_name} yet.
                            </div>
                          ) : (
                            <table className="w-full text-xs">
                              <thead className="text-muted-foreground">
                                <tr>
                                  <th className="text-left p-1">City</th>
                                  <th className="text-left p-1">Country</th>
                                  <th className="text-left p-1">Sessions</th>
                                  <th className="text-left p-1">Clubs</th>
                                  <th className="text-left p-1">Trigger</th>
                                </tr>
                              </thead>
                              <tbody>
                                {r.ready_cities.map((c: any) => (
                                  <tr key={c.city} className="border-t">
                                    <td className="p-1 font-medium">{c.city}</td>
                                    <td className="p-1 uppercase">{c.country_code ?? "—"}</td>
                                    <td className="p-1">{c.sessions}</td>
                                    <td className="p-1">{c.clubs}</td>
                                    <td className="p-1 text-emerald-600">
                                      {c.sessions >= 3 ? "sessions≥3" : "clubs≥2"}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          )}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>

        {ready.length > 0 && (
          <div className="text-xs text-muted-foreground">
            <span className="font-medium text-foreground">Unlocked:</span>{" "}
            {ready.map((r: any) => r.sport_name).join(", ")}
          </div>
        )}
        {blocked.length > 0 && (
          <div className="text-xs text-muted-foreground">
            <span className="font-medium text-foreground">Blocked:</span>{" "}
            {blocked
              .map((r: any) => `${r.sport_name} (needs ≥3 sessions or ≥2 clubs per city)`)
              .join(" · ")}
          </div>
        )}

        {rerun.error && (
          <p className="text-sm text-destructive">{(rerun.error as Error).message}</p>
        )}
        {rerun.data && (
          <div className="text-xs rounded border p-3 bg-muted/20">
            <div className="font-medium mb-1">Cluster run result</div>
            <div>
              Generated {rerun.data.summary.articles_generated} · Skipped{" "}
              {rerun.data.summary.articles_skipped} · Sports {rerun.data.summary.sports_covered} ·
              Cities {rerun.data.summary.cities_covered}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: "ok" | "warn" }) {
  const color = tone === "ok" ? "text-emerald-600" : tone === "warn" ? "text-amber-600" : "";
  return (
    <div className="rounded border p-3">
      <div className="text-muted-foreground text-xs">{label}</div>
      <div className={`text-2xl font-semibold ${color}`}>{value}</div>
    </div>
  );
}
