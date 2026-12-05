import { createFileRoute, Link } from "@tanstack/react-router";
import { AdminSurfaceGuide } from "@/components/admin/AdminSurfaceGuide";
import { useEffect, useMemo, useRef, useState } from "react";
import { AdminPager } from "@/components/admin/AdminPager";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import {
  getErrorOccurrences,
  logAdminUnauthorizedAttempt,
  getErrorPipelineHealth,
  runErrorPipelineVerification,
} from "@/lib/admin-truth.functions";
import { AdminAccessDeniedNotice, isAdminDenied } from "@/components/admin/AdminAccessDeniedNotice";
import {
  Loader2,
  Search,
  RefreshCw,
  ChevronRight,
  Users as UsersIcon,
  User as UserIcon,
  Download,
  ExternalLink,
} from "lucide-react";
import { confirmAdminExport, downloadCSV } from "@/lib/admin-export";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { getAdminErrorPeopleNames } from "@/lib/admin-error-people.functions";

export const Route = createFileRoute("/admin/errors")({
  head: () => ({
    meta: [
      { title: "Client Errors · Admin · ILWIR" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  validateSearch: (s: Record<string, unknown>) => ({
    userId: typeof s.userId === "string" ? s.userId : undefined,
  }),
  component: ClientErrorsPage,
});

type ErrRow = {
  id: string;
  source: string | null;
  message: string;
  stack: string | null;
  route: string | null;
  user_id: string | null;
  session_id: string | null;
  user_agent: string | null;
  context: Record<string, unknown> | null;
  occurrences: number;
  first_seen_at: string;
  last_seen_at: string;
  created_at: string;
  dedupe_key: string | null;
};

function todayMinus(days: number) {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

function ClientErrorsPage() {
  const search = Route.useSearch();
  const [route, setRoute] = useState("");
  const [userId, setUserId] = useState(search.userId ?? "");
  const [sessionId, setSessionId] = useState("");
  const [from, setFrom] = useState(todayMinus(7));
  const [to, setTo] = useState(todayMinus(0));
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<ErrRow | null>(null);
  const tableRef = useRef<HTMLElement | null>(null);
  const readPeople = useServerFn(getAdminErrorPeopleNames);
  const [highlightUser, setHighlightUser] = useState<string | null>(null);

  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ["client_errors", { route, userId, sessionId, from, to, q }],
    queryFn: async () => {
      let query = supabase
        .from("client_errors")
        .select(
          "id,source,message,stack,route,user_id,session_id,user_agent,context,occurrences,first_seen_at,last_seen_at,created_at,dedupe_key",
        )
        .order("last_seen_at", { ascending: false })
        .limit(500);
      if (route) query = query.ilike("route", `%${route}%`);
      if (userId) query = query.eq("user_id", userId);
      if (sessionId) query = query.eq("session_id", sessionId);
      if (q) query = query.ilike("message", `%${q}%`);
      if (from) query = query.gte("last_seen_at", `${from}T00:00:00Z`);
      if (to) query = query.lte("last_seen_at", `${to}T23:59:59Z`);
      const { data, error } = await query;
      if (error) throw error;
      return (data ?? []) as ErrRow[];
    },
    retry: false,
  });

  const logDenial = useServerFn(logAdminUnauthorizedAttempt);
  useEffect(() => {
    if (error && isAdminDenied(error)) {
      logDenial({
        data: {
          surface: "client_errors_read",
          action: "unauthorized_page_view",
          metadata: { from, to },
        },
      }).catch(() => {});
    }
  }, [error, from, to, logDenial]);

  // The entire /admin/errors page and this lookup are separately admin-guarded.
  // This is a bounded, explicit display-name lookup, not a contact-data read.
  const visiblePeopleIds = useMemo(() =>
    [...new Set((data ?? []).map((row) => row.user_id).filter((id): id is string => !!id))]
      .slice(0, 80).sort(), [data]);
  const peopleQuery = useQuery({
    queryKey: ["admin-errors-people", visiblePeopleIds],
    queryFn: () => readPeople({ data: { ids: visiblePeopleIds } }),
    enabled: visiblePeopleIds.length > 0 && !error,
    staleTime: 300_000,
    retry: false,
  });
  const people = peopleQuery.data ?? {};

  const totals = useMemo(() => {
    const rows = data ?? [];
    return {
      groups: rows.length,
      occurrences: rows.reduce((acc, r) => acc + (r.occurrences ?? 1), 0),
      affectedUsers: new Set(rows.map((r) => r.user_id).filter(Boolean)).size,
    };
  }, [data]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setSelected(null);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const jumpToUser = (uid: string) => {
    setSelected(null);
    setUserId(uid);
    setHighlightUser(uid);
    setTimeout(() => {
      tableRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 50);
    setTimeout(() => setHighlightUser(null), 2200);
  };

  const exportCsv = () => {
    const rows = data ?? [];
    if (
      !confirmAdminExport({
        label: "Client errors CSV",
        rowCount: rows.length,
        from,
        to,
        filters: {
          "Route filter": route || "—",
          "User filter": userId || "—",
          "Session filter": sessionId || "—",
          "Message search": q || "—",
        },
      })
    )
      return;
    const csv: (string | number)[][] = [
      [
        "Last seen",
        "First seen",
        "Source",
        "Message",
        "Route",
        "User",
        "Session",
        "Occurrences",
        "Dedupe key",
      ],
      ...rows.map((r) => [
        r.last_seen_at,
        r.first_seen_at,
        r.source ?? "",
        r.message,
        r.route ?? "",
        r.user_id ?? "",
        r.session_id ?? "",
        r.occurrences,
        r.dedupe_key ?? "",
      ]),
    ];
    downloadCSV(`client-errors-${from}_${to}.csv`, csv);
  };

  return (
    <div className="space-y-4 p-4 md:p-6">
      <AdminSurfaceGuide routePattern="/admin/errors" />
      {error && <AdminAccessDeniedNotice surface="Client errors read" error={error} />}
      {error && !isAdminDenied(error) && (
        <div
          role="alert"
          data-testid="client-errors-read-failed"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-500/40 bg-rose-500/[0.06] p-4 text-sm text-rose-100"
        >
          <div>
            <p className="font-semibold">Could not load client errors</p>
            <p className="mt-1 text-[12px] text-rose-100/80">
              The read failed, so the counts below are unknown, not zero.{" "}
              <span className="font-mono">{error instanceof Error ? error.message : String(error)}</span>
            </p>
          </div>
          <button
            onClick={() => refetch()}
            className="rounded-md border border-rose-300/40 px-3 py-1.5 text-[12px] font-medium hover:bg-rose-300/10"
          >
            Retry
          </button>
        </div>
      )}
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-foreground">Client errors</h1>
          <p className="text-[12px] text-muted-foreground">
            Frontend crashes captured from the app — grouped by source + message + normalized stack.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={exportCsv}
            disabled={!(data && data.length)}
            className="inline-flex items-center gap-1.5 rounded-md border border-emerald-300/20 bg-emerald-300/10 px-3 py-1.5 text-[12px] font-medium text-foreground hover:bg-emerald-300/20 disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" /> Export CSV
          </button>
          <button
            onClick={() => refetch()}
            className="inline-flex items-center gap-1.5 rounded-md border border-emerald-300/20 bg-emerald-300/10 px-3 py-1.5 text-[12px] font-medium text-foreground hover:bg-emerald-300/20"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </header>

      {/* Filters */}
      <section className="grid grid-cols-1 gap-2 rounded-lg border border-emerald-300/10 bg-background p-3 md:grid-cols-6">
        <label className="flex items-center gap-1.5 rounded-md border border-emerald-300/10 bg-background px-2">
          <Search className="h-3.5 w-3.5 text-muted-foreground" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search message…"
            className="w-full bg-transparent py-1.5 text-[12px] text-foreground placeholder:text-muted-foreground focus:outline-none"
          />
        </label>
        <input
          value={route}
          onChange={(e) => setRoute(e.target.value)}
          placeholder="Route (e.g. /)"
          className="rounded-md border border-emerald-300/10 bg-background px-2 py-1.5 text-[12px] text-foreground placeholder:text-muted-foreground"
        />
        <input
          value={userId}
          onChange={(e) => setUserId(e.target.value)}
          placeholder="User ID (uuid)"
          className="rounded-md border border-emerald-300/10 bg-background px-2 py-1.5 text-[12px] font-mono text-foreground placeholder:text-muted-foreground"
        />
        <input
          value={sessionId}
          onChange={(e) => setSessionId(e.target.value)}
          placeholder="Session ID (last 12 of token)"
          className="rounded-md border border-emerald-300/10 bg-background px-2 py-1.5 text-[12px] font-mono text-foreground placeholder:text-muted-foreground"
        />
        <input
          type="date"
          value={from}
          onChange={(e) => setFrom(e.target.value)}
          className="rounded-md border border-emerald-300/10 bg-background px-2 py-1.5 text-[12px] text-foreground"
        />
        <input
          type="date"
          value={to}
          onChange={(e) => setTo(e.target.value)}
          className="rounded-md border border-emerald-300/10 bg-background px-2 py-1.5 text-[12px] text-foreground"
        />
      </section>

      {/* Totals */}
      <section className="grid grid-cols-3 gap-2">
        <Stat label="Error groups" value={error ? "—" : totals.groups} />
        <Stat label="Total occurrences" value={error ? "—" : totals.occurrences} />
        <Stat label="Affected users" value={error ? "—" : totals.affectedUsers} />
      </section>

      <PipelineHealthPanel />

      {/* Table */}
      <section
        ref={tableRef}
        id="client-errors-table"
        data-admin-scroll-region
        role="region"
        aria-label="Client errors table"
        tabIndex={0}
        className="w-full overflow-x-auto rounded-lg border border-emerald-300/10 bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
      >
        {isLoading ? (
          <div className="grid place-items-center py-16 text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin" />
          </div>
        ) : error || (data ?? []).length === 0 ? (
          <EmptyOrFailed failed={!!error} from={from} to={to} />
        ) : (
          <table className="min-w-max text-left text-[12px]">
            <thead className="bg-background text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
              <tr>
                <th className="px-3 py-2">Last seen</th>
                <th className="px-3 py-2">Source</th>
                <th className="px-3 py-2">Message</th>
                <th className="px-3 py-2">Route</th>
                <th className="px-3 py-2">User</th>
                <th className="px-3 py-2 text-right">Count</th>
                <th className="px-3 py-2"></th>
              </tr>
            </thead>
            <tbody>
              {(data ?? []).map((r) => {
                const highlighted = !!r.user_id && r.user_id === highlightUser;
                return (
                  <tr
                    key={r.id}
                    data-user-id={r.user_id ?? ""}
                    className={`cursor-pointer border-t border-emerald-300/5 hover:bg-emerald-300/5 transition-shadow duration-500 ${highlighted ? "ring-2 ring-emerald-400/70 shadow-[0_0_0_4px_rgba(16,185,129,0.15)]" : ""}`}
                    onClick={() => setSelected(r)}
                  >
                    <td className="px-3 py-2 font-mono text-[11px] text-muted-foreground">
                      {new Date(r.last_seen_at).toLocaleString()}
                    </td>
                    <td className="px-3 py-2 text-emerald-300">{r.source ?? "—"}</td>
                    <td className="max-w-[380px] truncate px-3 py-2 text-foreground">
                      {r.message}
                    </td>
                    <td className="px-3 py-2 font-mono text-muted-foreground">{r.route ?? "—"}</td>
                    <td className="px-3 py-2 font-mono text-[11px] text-muted-foreground">
                      {r.user_id ? (
                        <div
                          className="flex items-center gap-1.5"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <span title={r.user_id}>{people[r.user_id] || `${r.user_id.slice(0, 8)}…`}</span>
                          <button
                            onClick={() => jumpToUser(r.user_id!)}
                            className="rounded border border-emerald-300/20 bg-emerald-300/10 px-1.5 py-0.5 text-[10px] text-foreground hover:bg-emerald-300/20"
                            title="Filter client_errors to this user and scroll"
                          >
                            client_errors
                          </button>
                          <Link
                            to="/admin/personal-motivation-errors"
                            search={{ userId: r.user_id }}
                            className="inline-flex items-center gap-0.5 rounded border border-emerald-300/20 bg-emerald-300/10 px-1.5 py-0.5 text-[10px] text-foreground hover:bg-emerald-300/20"
                            title="Open personal_motivation_errors for this user"
                          >
                            motivation <ExternalLink className="h-2.5 w-2.5" />
                          </Link>
                        </div>
                      ) : (
                        <span className="text-muted-foreground">anon</span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-foreground">
                      {r.occurrences}
                    </td>
                    <td className="px-3 py-2 text-muted-foreground">
                      <ChevronRight className="h-3.5 w-3.5" />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      <Dialog open={!!selected} onOpenChange={(v) => !v && setSelected(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Error detail</DialogTitle>
          </DialogHeader>
          {selected && (
            <div className="space-y-3 text-[12px]">
              <Field k="Source" v={selected.source ?? "—"} />
              <Field k="Message" v={selected.message} mono />
              <Field k="Route" v={selected.route ?? "—"} mono />
              <div className="grid grid-cols-2 gap-2">
                <Field k="Occurrences" v={String(selected.occurrences)} />
                <Field k="First seen" v={new Date(selected.first_seen_at).toLocaleString()} />
                <Field k="Last seen" v={new Date(selected.last_seen_at).toLocaleString()} />
                <Field k="User" v={selected.user_id
                  ? `${people[selected.user_id] ? people[selected.user_id] + " · " : ""}${selected.user_id}`
                  : "anonymous"} mono />
                <Field k="Session" v={selected.session_id ?? "—"} mono />
              </div>
              <div>
                <p className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Stack</p>
                <pre className="mt-1 max-h-72 overflow-auto rounded-md border border-emerald-300/10 bg-background p-2 font-mono text-[10px] text-muted-foreground/80">
                  {selected.stack ?? "no stack"}
                </pre>
              </div>
              <div>
                <p className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
                  Context
                </p>
                <pre className="mt-1 max-h-40 overflow-auto rounded-md border border-emerald-300/10 bg-background p-2 font-mono text-[10px] text-muted-foreground/80">
                  {JSON.stringify(selected.context ?? {}, null, 2)}
                </pre>
              </div>
              <div>
                <p className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
                  User agent
                </p>
                <p className="mt-1 break-words font-mono text-[11px] text-muted-foreground/80">
                  {selected.user_agent ?? "—"}
                </p>
              </div>
              <OccurrencesPanel dedupeKey={selected.dedupe_key ?? selected.id} />
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

const OCCURRENCE_PAGE_SIZE = 50;

function OccurrencesPanel({ dedupeKey }: { dedupeKey: string }) {
  const fn = useServerFn(getErrorOccurrences);
  const [routeFilter, setRouteFilter] = useState("");
  const [sourceFilter, setSourceFilter] = useState("");
  const [windowH, setWindowH] = useState<"1" | "24" | "168" | "720" | "">("");
  const [sort, setSort] = useState<"occurred_desc" | "occurred_asc">("occurred_desc");
  const [offset, setOffset] = useState(0);
  // 021 T030: a changed group or filter starts from the first page.
  useEffect(() => {
    setOffset(0);
  }, [dedupeKey, routeFilter, sourceFilter, windowH, sort]);
  const fromIso = useMemo(() => {
    if (!windowH) return undefined;
    return new Date(Date.now() - Number(windowH) * 3600_000).toISOString();
  }, [windowH]);
  const { data, isLoading, error } = useQuery({
    queryKey: ["error-occurrences", dedupeKey, routeFilter, sourceFilter, windowH, sort, offset],
    queryFn: () =>
      fn({
        data: {
          dedupe_key: dedupeKey,
          limit: OCCURRENCE_PAGE_SIZE,
          offset,
          route: routeFilter || undefined,
          source: sourceFilter || undefined,
          from: fromIso,
          sort,
        },
      }),
    staleTime: 15_000,
  });
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
          Per-occurrence history{" "}
          {data
            ? `· ${data.total} occurrences · ${data.affected_users} users and ${data.anonymous_instances} anon browsers on this page`
            : ""}
        </p>
        <div className="flex flex-wrap items-center gap-1.5">
          <input
            value={routeFilter}
            onChange={(e) => setRouteFilter(e.target.value)}
            placeholder="route contains…"
            className="rounded border border-emerald-300/10 bg-background px-2 py-1 text-[11px] text-foreground placeholder:text-muted-foreground"
          />
          <input
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value)}
            placeholder="source ="
            className="w-28 rounded border border-emerald-300/10 bg-background px-2 py-1 text-[11px] text-foreground placeholder:text-muted-foreground"
          />
          <select
            value={windowH}
            onChange={(e) => setWindowH(e.target.value as typeof windowH)}
            className="rounded border border-emerald-300/10 bg-background px-2 py-1 text-[11px] text-foreground"
          >
            <option value="">All time</option>
            <option value="1">Last 1h</option>
            <option value="24">Last 24h</option>
            <option value="168">Last 7d</option>
            <option value="720">Last 30d</option>
          </select>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as typeof sort)}
            className="rounded border border-emerald-300/10 bg-background px-2 py-1 text-[11px] text-foreground"
          >
            <option value="occurred_desc">Newest first</option>
            <option value="occurred_asc">Oldest first</option>
          </select>
        </div>
      </div>
      {data && (
        <AdminPager
          offset={offset}
          limit={OCCURRENCE_PAGE_SIZE}
          total={data.total}
          rowCount={data.rows.length}
          onPage={setOffset}
        />
      )}
      {isLoading ? (
        <div className="mt-2 flex items-center gap-2 text-muted-foreground">
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> loading occurrences…
        </div>
      ) : error ? (
        isAdminDenied(error) ? (
          <div className="mt-2">
            <AdminAccessDeniedNotice surface="Error occurrences read" error={error} />
          </div>
        ) : (
          <p className="mt-2 text-rose-300">{(error as Error).message}</p>
        )
      ) : !data?.rows?.length ? (
        <p className="mt-2 text-muted-foreground">
          No individual occurrences recorded yet for this group.
        </p>
      ) : (
        <div className="mt-2 max-h-72 overflow-auto rounded-md border border-emerald-300/10 bg-background">
          <table className="w-full text-[11px]">
            <thead className="sticky top-0 bg-background text-muted-foreground">
              <tr>
                <th className="px-2 py-1 text-left">When</th>
                <th className="px-2 py-1 text-left">Who</th>
                <th className="px-2 py-1 text-left">Route</th>
                <th className="px-2 py-1 text-left">Browser</th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((o) => (
                <tr key={o.id} className="border-t border-emerald-300/5">
                  <td className="px-2 py-1 font-mono text-muted-foreground">
                    {new Date(o.occurred_at).toLocaleString()}
                  </td>
                  <td className="px-2 py-1 text-foreground">
                    {o.who?.kind === "user" ? (
                      <span className="inline-flex items-center gap-1">
                        <UserIcon className="h-3 w-3 text-emerald-300" />
                        {o.who.label}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-muted-foreground">
                        <UsersIcon className="h-3 w-3" />
                        {o.who?.label ?? "anon"}
                      </span>
                    )}
                  </td>
                  <td className="px-2 py-1 font-mono text-muted-foreground">{o.route ?? "—"}</td>
                  <td className="px-2 py-1 text-muted-foreground">{o.user_agent_summary ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function EmptyOrFailed({ failed, from, to }: { failed: boolean; from: string; to: string }) {
  return failed ? (
    <p className="py-16 text-center text-[12px] text-rose-200">
      The error list could not be read. Use Retry above.
    </p>
  ) : (
    <p className="py-16 text-center text-[12px] text-muted-foreground">
      No errors between {from} and {to} match those filters. Widen the date range to look further back.
    </p>
  );
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-lg border border-emerald-300/10 bg-background p-3">
      <p className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">{label}</p>
      <p className="font-display text-2xl font-bold text-foreground">{value}</p>
    </div>
  );
}

function Field({ k, v, mono }: { k: string; v: string; mono?: boolean }) {
  return (
    <div>
      <p className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">{k}</p>
      <p className={`mt-0.5 break-words text-foreground ${mono ? "font-mono text-[11px]" : ""}`}>
        {v}
      </p>
    </div>
  );
}

function PipelineHealthPanel() {
  const healthFn = useServerFn(getErrorPipelineHealth);
  const verifyFn = useServerFn(runErrorPipelineVerification);
  const [verifyResult, setVerifyResult] = useState<null | {
    label: string;
    inserted: number;
    deleted: number;
    verified_at: string;
  }>(null);
  const [verifying, setVerifying] = useState(false);
  const [verifyErr, setVerifyErr] = useState<string | null>(null);

  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ["error-pipeline-health"],
    queryFn: () => healthFn({ data: {} }),
    staleTime: 30_000,
  });

  const runVerify = async () => {
    setVerifying(true);
    setVerifyErr(null);
    setVerifyResult(null);
    try {
      const res = await verifyFn({ data: {} });
      setVerifyResult(res);
      refetch();
    } catch (e: unknown) {
      setVerifyErr(e instanceof Error ? e.message : "Verification failed");
    } finally {
      setVerifying(false);
    }
  };

  if (error && isAdminDenied(error)) {
    return <AdminAccessDeniedNotice surface="Error pipeline health" error={error} />;
  }

  const lastRun = data?.last_prune_runs?.[0];
  const dropTotals = data?.drop_totals ?? {};

  return (
    <section className="rounded-lg border border-emerald-300/10 bg-background p-3 space-y-3">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-sm font-semibold text-foreground">
            Error pipeline health
          </h2>
          <p className="text-[11px] text-muted-foreground">
            Last prune run, guest-ingest drop counters, and one-shot verification (inserts a
            labelled marker row then deletes it).
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => refetch()}
            className="inline-flex items-center gap-1.5 rounded-md border border-emerald-300/20 bg-emerald-300/10 px-2.5 py-1 text-[11px] text-foreground hover:bg-emerald-300/20"
          >
            <RefreshCw className={`h-3 w-3 ${isFetching ? "animate-spin" : ""}`} /> Refresh
          </button>
          <button
            onClick={runVerify}
            disabled={verifying}
            className="inline-flex items-center gap-1.5 rounded-md border border-emerald-300/30 bg-emerald-300/20 px-2.5 py-1 text-[11px] font-medium text-foreground hover:bg-emerald-300/30 disabled:opacity-40"
          >
            {verifying ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
            Run one-shot verify
          </button>
        </div>
      </header>

      {isLoading ? (
        <div className="flex items-center gap-2 text-muted-foreground">
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> loading…
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="rounded-md border border-emerald-300/10 bg-background p-2.5">
            <p className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
              Last prune run
            </p>
            {lastRun ? (
              <>
                <p className="mt-1 font-mono text-[12px] text-foreground">
                  {new Date(lastRun.ran_at).toLocaleString()} · {lastRun.deleted_count} rows deleted
                  · {lastRun.triggered_by}
                </p>
                {data!.last_prune_runs.length > 1 && (
                  <details className="mt-1.5">
                    <summary className="cursor-pointer text-[11px] text-muted-foreground">
                      History ({data!.last_prune_runs.length})
                    </summary>
                    <ul className="mt-1 space-y-0.5 font-mono text-[10.5px] text-muted-foreground">
                      {data!.last_prune_runs.slice(1).map((r) => (
                        <li key={r.id}>
                          {new Date(r.ran_at).toLocaleString()} · {r.deleted_count} ·{" "}
                          {r.triggered_by}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </>
            ) : (
              <p className="mt-1 text-[12px] text-muted-foreground">No prune runs recorded yet.</p>
            )}
          </div>

          <div className="rounded-md border border-emerald-300/10 bg-background p-2.5">
            <p className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
              Guest ingest drops (total: {data?.drop_total_count ?? 0})
            </p>
            {Object.keys(dropTotals).length === 0 ? (
              <p className="mt-1 text-[12px] text-muted-foreground">No drops recorded.</p>
            ) : (
              <ul className="mt-1 space-y-0.5 font-mono text-[11.5px] text-foreground">
                {Object.entries(dropTotals).map(([reason, n]) => (
                  <li key={reason}>
                    <span className="text-emerald-300">{reason}</span> · {n}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {data && data.recent_drops.length > 0 && (
        <details>
          <summary className="cursor-pointer text-[11px] text-muted-foreground">
            Recent dropped reports by dedupe key ({data.recent_drops.length})
          </summary>
          <div className="mt-2 max-h-56 overflow-auto rounded-md border border-emerald-300/10 bg-background">
            <table className="w-full text-left text-[11px]">
              <thead className="sticky top-0 bg-background text-muted-foreground">
                <tr>
                  <th className="px-2 py-1">Reason</th>
                  <th className="px-2 py-1">Dedupe key</th>
                  <th className="px-2 py-1 text-right">Count</th>
                  <th className="px-2 py-1">Last dropped</th>
                </tr>
              </thead>
              <tbody>
                {data.recent_drops.map((d) => (
                  <tr
                    key={d.reason + "::" + d.dedupe_key}
                    className="border-t border-emerald-300/5"
                  >
                    <td className="px-2 py-1 text-emerald-300">{d.reason}</td>
                    <td className="max-w-[280px] truncate px-2 py-1 font-mono text-foreground">
                      {d.dedupe_key || "—"}
                    </td>
                    <td className="px-2 py-1 text-right font-mono text-foreground">
                      {d.drop_count}
                    </td>
                    <td className="px-2 py-1 font-mono text-muted-foreground">
                      {new Date(d.last_dropped_at).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}

      {verifyResult && (
        <div className="rounded-md border border-emerald-300/30 bg-emerald-300/10 px-2.5 py-2 text-[12px] text-foreground">
          ✓ Verified <span className="font-mono">{verifyResult.label}</span> — inserted{" "}
          {verifyResult.inserted}, deleted {verifyResult.deleted} at{" "}
          {new Date(verifyResult.verified_at).toLocaleTimeString()}.
        </div>
      )}
      {verifyErr && (
        <div className="rounded-md border border-rose-300/30 bg-rose-300/10 px-2.5 py-2 text-[12px] text-rose-100">
          {verifyErr}
        </div>
      )}
    </section>
  );
}
