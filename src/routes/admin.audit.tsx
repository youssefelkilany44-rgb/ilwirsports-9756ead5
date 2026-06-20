/**
 * /admin/audit — Mission Control B2 viewer.
 *
 * Lists rows from admin_audit_log written by writeAdminAudit(...) with
 * before/after JSON diff. Admin-gated by the parent /admin route + the
 * server fn re-check + RLS.
 */
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { ScrollText, RefreshCw, ChevronRight } from "lucide-react";
import { z } from "zod";
import {
  listAdminAuditMutations,
  listAdminAuditActions,
} from "@/lib/admin-audit-list.functions";

export const Route = createFileRoute("/admin/audit")({
  validateSearch: (s: Record<string, unknown>) =>
    z.object({ focus: z.string().uuid().optional() }).parse(s),
  head: () => ({
    meta: [
      { title: "Admin Audit · ILWIR" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: AdminAuditPage,
});

const PAGE_SIZE = 50;

function AdminAuditPage() {
  const listFn = useServerFn(listAdminAuditMutations);
  const actionsFn = useServerFn(listAdminAuditActions);
  const { focus } = Route.useSearch();


  const [page, setPage] = useState(0);
  const [actions, setActions] = useState<string[]>([]);
  const [targetTables, setTargetTables] = useState<string[]>([]);
  const [actorId, setActorId] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const { data: facets } = useQuery({
    queryKey: ["admin-audit-facets"],
    queryFn: () => actionsFn(),
    staleTime: 60_000,
  });

  const query = useQuery({
    queryKey: ["admin-audit-mutations", page, actions, targetTables, actorId, from, to],
    queryFn: () =>
      listFn({
        data: {
          actions: actions.length ? actions : undefined,
          targetTables: targetTables.length ? targetTables : undefined,
          actorId: actorId || undefined,
          from: from ? new Date(from).toISOString() : undefined,
          to: to ? new Date(to + "T23:59:59").toISOString() : undefined,
          limit: PAGE_SIZE,
          offset: page * PAGE_SIZE,
        },
      }),
    staleTime: 0,
  });

  const rows = query.data?.rows ?? [];
  const total = query.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-5 pb-24 md:p-8">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-emerald-300/60">
            Mission Control
          </p>
          <h1 className="mt-1 flex items-center gap-2 font-display text-3xl font-black text-emerald-50">
            <ScrollText className="h-6 w-6" /> Audit log
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-emerald-100/60">
            Every admin mutation through Mission Control with before/after snapshots.
          </p>
        </div>
        <button
          onClick={() => query.refetch()}
          disabled={query.isFetching}
          className="inline-flex items-center gap-1.5 rounded-md border border-emerald-900/40 bg-black/40 px-3 py-1.5 text-xs text-emerald-100 hover:border-emerald-400/40"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${query.isFetching ? "animate-spin" : ""}`} /> Refresh
        </button>
      </header>

      <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
        <MultiSelect
          label="Actions"
          options={facets?.actions ?? []}
          value={actions}
          onChange={(v) => { setActions(v); setPage(0); }}
          testId="audit-filter-actions"
        />
        <MultiSelect
          label="Target tables"
          options={facets?.targetTables ?? []}
          value={targetTables}
          onChange={(v) => { setTargetTables(v); setPage(0); }}
          testId="audit-filter-tables"
        />
        <input
          placeholder="Actor user id (uuid)"
          value={actorId}
          onChange={(e) => { setActorId(e.target.value.trim()); setPage(0); }}
          className="rounded-md border border-emerald-900/40 bg-black/40 px-2 py-1.5 text-xs text-emerald-100 placeholder:text-emerald-200/30"
          data-testid="audit-filter-actor"
        />
        <input
          type="date"
          value={from}
          onChange={(e) => { setFrom(e.target.value); setPage(0); }}
          className="rounded-md border border-emerald-900/40 bg-black/40 px-2 py-1.5 text-xs text-emerald-100"
          data-testid="audit-filter-from"
        />
        <input
          type="date"
          value={to}
          onChange={(e) => { setTo(e.target.value); setPage(0); }}
          className="rounded-md border border-emerald-900/40 bg-black/40 px-2 py-1.5 text-xs text-emerald-100"
          data-testid="audit-filter-to"
        />
      </div>

      {query.error && (
        <p className="rounded-xl border border-rose-500/30 bg-rose-500/5 p-4 text-sm text-rose-300">
          {(query.error as Error).message}
        </p>
      )}

      {query.isLoading ? (
        <div className="h-40 animate-pulse rounded-xl border border-emerald-900/30 bg-emerald-500/[0.02]" />
      ) : rows.length === 0 ? (
        <div className="rounded-2xl border border-emerald-900/40 bg-black/40 p-10 text-center text-sm text-emerald-200/60">
          No admin actions logged yet. Mutations through Mission Control will appear here.
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-emerald-900/40 bg-black/40">
          <table className="min-w-full text-left text-xs text-emerald-100/80">
            <thead className="bg-emerald-500/[0.04] text-[10px] uppercase tracking-widest text-emerald-200/50">
              <tr>
                <th className="px-3 py-2"></th>
                <th className="px-3 py-2">When</th>
                <th className="px-3 py-2">Actor</th>
                <th className="px-3 py-2">Action</th>
                <th className="px-3 py-2">Target</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r: any) => <AuditRow key={r.id} row={r} focused={r.id === focus} />)}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex items-center justify-between text-xs text-emerald-200/60">
        <span>{total} entries · page {page + 1} of {totalPages}</span>
        <div className="flex gap-2">
          <button
            onClick={() => setPage((p) => Math.max(0, p - 1))}
            disabled={page === 0}
            className="rounded-md border border-emerald-900/40 px-3 py-1.5 disabled:opacity-40"
          >Prev</button>
          <button
            onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
            disabled={page >= totalPages - 1}
            className="rounded-md border border-emerald-900/40 px-3 py-1.5 disabled:opacity-40"
          >Next</button>
        </div>
      </div>
    </div>
  );
}

function AuditRow({ row, focused = false }: { row: any; focused?: boolean }) {
  const [open, setOpen] = useState(focused);
  const ref = useRef<HTMLTableRowElement | null>(null);
  useEffect(() => {
    if (focused) {
      setOpen(true);
      ref.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [focused]);
  const actorLabel = row.actor?.display_name ?? row.actor?.username ?? row.actor_email ?? row.actor_id?.slice(0, 8) ?? "—";
  const when = (() => {
    try { return new Date(row.created_at).toLocaleString(); } catch { return row.created_at; }
  })();
  return (
    <>
      <tr
        ref={ref}
        className={`cursor-pointer border-t border-emerald-900/30 hover:bg-emerald-500/[0.04] ${focused ? "bg-emerald-500/[0.06] ring-1 ring-emerald-400/30" : ""}`}
        onClick={() => setOpen((o) => !o)}
        data-testid="audit-row"
      >
        <td className="w-6 px-3 py-2 text-emerald-200/40">
          <ChevronRight className={`h-3.5 w-3.5 transition-transform ${open ? "rotate-90" : ""}`} />
        </td>
        <td className="whitespace-nowrap px-3 py-2 text-emerald-200/60">{when}</td>
        <td className="px-3 py-2">
          <div>{actorLabel}</div>
          <div className="text-[10px] text-emerald-200/40">{row.actor_id?.slice(0, 8)}</div>
        </td>
        <td className="px-3 py-2 font-medium text-emerald-200">{row.action}</td>
        <td className="px-3 py-2 text-emerald-200/70">
          {row.target_table ?? "—"}
          {row.target_id && (
            <div className="text-[10px] text-emerald-200/40">{String(row.target_id).slice(0, 12)}</div>
          )}
        </td>
      </tr>
      {open && (
        <tr className="border-t border-emerald-900/30 bg-black/60">
          <td colSpan={5} className="px-3 py-3">
            <DiffPanes before={row.before} after={row.after} metadata={row.metadata} />
          </td>
        </tr>
      )}
    </>
  );
}

function DiffPanes({
  before, after, metadata,
}: { before: unknown; after: unknown; metadata: unknown }) {
  const changedKeys = useMemo(() => {
    if (!before || !after || typeof before !== "object" || typeof after !== "object") return new Set<string>();
    const keys = new Set<string>();
    const b = before as Record<string, unknown>;
    const a = after as Record<string, unknown>;
    for (const k of new Set([...Object.keys(b), ...Object.keys(a)])) {
      if (JSON.stringify(b[k]) !== JSON.stringify(a[k])) keys.add(k);
    }
    return keys;
  }, [before, after]);

  return (
    <div className="grid gap-3 md:grid-cols-2">
      <Pane title="Before" data={before} highlight={changedKeys} tone="rose" />
      <Pane title="After" data={after} highlight={changedKeys} tone="emerald" />
      {metadata != null && Object.keys(metadata as object).length > 0 && (
        <div className="md:col-span-2">
          <p className="mb-1 text-[10px] uppercase tracking-widest text-emerald-200/40">Metadata</p>
          <pre className="overflow-x-auto rounded-lg bg-black/40 p-2 text-[11px] leading-relaxed text-emerald-100/70 ring-1 ring-emerald-500/10">
{JSON.stringify(metadata, null, 2)}
          </pre>
        </div>
      )}
    </div>
  );
}

function Pane({
  title, data, highlight, tone,
}: {
  title: string;
  data: unknown;
  highlight: Set<string>;
  tone: "rose" | "emerald";
}) {
  const ring = tone === "rose" ? "ring-rose-500/20" : "ring-emerald-500/20";
  const tag = tone === "rose" ? "text-rose-300/70" : "text-emerald-300/70";
  if (data == null) {
    return (
      <div>
        <p className={`mb-1 text-[10px] uppercase tracking-widest ${tag}`}>{title}</p>
        <pre className={`rounded-lg bg-black/40 p-2 text-[11px] text-emerald-200/40 ring-1 ${ring}`}>null</pre>
      </div>
    );
  }
  const obj = data as Record<string, unknown>;
  return (
    <div>
      <p className={`mb-1 text-[10px] uppercase tracking-widest ${tag}`}>{title}</p>
      <pre className={`overflow-x-auto rounded-lg bg-black/40 p-2 text-[11px] leading-relaxed ring-1 ${ring}`}>
{Object.entries(obj).map(([k, v]) => {
  const isHi = highlight.has(k);
  const cls = isHi
    ? tone === "rose" ? "text-rose-300" : "text-emerald-300"
    : "text-emerald-100/60";
  return (
    <div key={k} className={cls}>
      <span className="opacity-60">{k}:</span> {JSON.stringify(v)}
    </div>
  );
})}
      </pre>
    </div>
  );
}

function MultiSelect({
  label, options, value, onChange, testId,
}: {
  label: string;
  options: string[];
  value: string[];
  onChange: (v: string[]) => void;
  testId?: string;
}) {
  return (
    <select
      multiple
      value={value}
      onChange={(e) => onChange(Array.from(e.target.selectedOptions).map((o) => o.value))}
      className="min-h-[36px] rounded-md border border-emerald-900/40 bg-black/40 px-2 py-1.5 text-xs text-emerald-100"
      data-testid={testId}
      aria-label={label}
    >
      {options.length === 0 ? (
        <option disabled>{label}: (none yet)</option>
      ) : (
        options.map((o) => <option key={o} value={o}>{o}</option>)
      )}
    </select>
  );
}
