import * as React from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Crown, Loader2, RotateCcw, Eye, Search, X, Filter } from "lucide-react";
import { getMvpAuditLog, searchProfilesForAudit, MVP_CATEGORIES } from "@/lib/mvp.functions";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

export const Route = createFileRoute("/admin/mvp")({
  head: () => ({ meta: [{ title: "MVP Audit · ILWIR" }] }),
  component: MvpAuditPage,
});

function fmtDateTime(iso: string) {
  return new Date(iso).toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

const ACTION_META: Record<string, { label: string; tone: string; icon: any }> = {
  award: { label: "Award", tone: "border-gold/50 bg-gold/10 text-gold", icon: Crown },
  revoke: {
    label: "Revoke",
    tone: "border-destructive/50 bg-destructive/10 text-destructive",
    icon: RotateCcw,
  },
  suggestions_view: {
    label: "Suggestions shown",
    tone: "border-emerald-core/40 bg-emerald-core/10 text-emerald-glow",
    icon: Eye,
  },
};

type ProfilePick = { id: string; display_name: string | null; avatar_url: string | null };

function ProfilePicker({
  label,
  value,
  onChange,
}: {
  label: string;
  value: ProfilePick | null;
  onChange: (p: ProfilePick | null) => void;
}) {
  const [q, setQ] = React.useState("");
  const [open, setOpen] = React.useState(false);
  const search = useServerFn(searchProfilesForAudit);
  const { data, isFetching } = useQuery({
    queryKey: ["audit-profile-search", q],
    queryFn: () => search({ data: { q } }),
    enabled: q.trim().length >= 2,
  });

  return (
    <div className="relative">
      <label className="text-[10px] font-bold uppercase tracking-[0.22em] text-mist">{label}</label>
      {value ? (
        <div className="mt-1 flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-2">
          <span className="flex-1 truncate text-sm text-pearl">
            {value.display_name ?? value.id.slice(0, 8)}
          </span>
          <button
            type="button"
            onClick={() => onChange(null)}
            className="text-mist hover:text-pearl"
            aria-label="Clear"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : (
        <div className="relative mt-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-mist" />
          <input
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            onBlur={() => window.setTimeout(() => setOpen(false), 150)}
            placeholder="Search by name…"
            className="w-full rounded-xl border border-border bg-card px-9 py-2 text-sm text-pearl placeholder:text-mist/60"
          />
          {open && q.trim().length >= 2 && (
            <div className="absolute z-30 mt-1 max-h-64 w-full overflow-auto rounded-xl border border-border bg-onyx shadow-elegant">
              {isFetching ? (
                <div className="p-3 text-xs text-mist">Searching…</div>
              ) : data?.profiles?.length ? (
                data.profiles.map((p: any) => (
                  <button
                    type="button"
                    key={p.id}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      onChange(p);
                      setQ("");
                      setOpen(false);
                    }}
                    className="block w-full px-3 py-2 text-left text-sm text-pearl hover:bg-card/60"
                  >
                    {p.display_name ?? p.id.slice(0, 8)}
                  </button>
                ))
              ) : (
                <div className="p-3 text-xs text-mist">No matches.</div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function MvpAuditPage() {
  const fn = useServerFn(getMvpAuditLog);

  const [from, setFrom] = React.useState("");
  const [to, setTo] = React.useState("");
  const [category, setCategory] = React.useState<string>("");
  const [action, setAction] = React.useState<string>("");
  const [host, setHost] = React.useState<ProfilePick | null>(null);
  const [target, setTarget] = React.useState<ProfilePick | null>(null);
  const [q, setQ] = React.useState("");
  const [debouncedQ, setDebouncedQ] = React.useState("");

  React.useEffect(() => {
    const t = window.setTimeout(() => setDebouncedQ(q), 250);
    return () => window.clearTimeout(t);
  }, [q]);

  const filters = React.useMemo(() => {
    const f: any = { limit: 200 };
    if (from) f.from = new Date(from).toISOString();
    if (to) f.to = new Date(to).toISOString();
    if (category) f.category = category;
    if (action) f.action = action;
    if (host?.id) f.host_id = host.id;
    if (target?.id) f.target_user_id = target.id;
    if (debouncedQ.trim()) f.q = debouncedQ.trim();
    return f;
  }, [from, to, category, action, host, target, debouncedQ]);

  const { data, isLoading, isFetching, error } = useQuery({
    queryKey: ["admin-mvp-audit", filters],
    queryFn: () => fn({ data: filters }),
    refetchInterval: 60_000,
  });

  const entries = (data as any)?.entries ?? [];
  const hasFilters = !!from || !!to || !!category || !!action || !!host || !!target || !!debouncedQ;

  const clearAll = () => {
    setFrom("");
    setTo("");
    setCategory("");
    setAction("");
    setHost(null);
    setTarget(null);
    setQ("");
  };

  return (
    <div className="p-5 md:p-8 lg:p-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-emerald-glow">
            Fairness audit
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold text-pearl">MVP Decision Log</h1>
          <p className="mt-1 text-sm text-mist">
            Every MVP award, revocation, and suggestion view recorded for fairness review.
          </p>
        </div>
        <Link
          to="/admin"
          className="rounded-full border border-border bg-card px-3 py-1.5 text-xs font-bold uppercase tracking-[0.18em] text-mist"
        >
          Back
        </Link>
      </div>

      {/* Filters */}
      <section className="mt-6 rounded-3xl border border-border bg-card/60 p-4 backdrop-blur-xl">
        <div className="flex items-center justify-between gap-2">
          <p className="inline-flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.22em] text-emerald-glow">
            <Filter className="h-3.5 w-3.5" /> Filters
          </p>
          {hasFilters && (
            <button
              type="button"
              onClick={clearAll}
              className="inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-mist hover:text-pearl"
            >
              <X className="h-3 w-3" /> Clear all
            </button>
          )}
        </div>

        <div className="mt-3 grid gap-3 md:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="text-[10px] font-bold uppercase tracking-[0.22em] text-mist">
              From
            </label>
            <input
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-sm text-pearl"
            />
          </div>
          <div>
            <label className="text-[10px] font-bold uppercase tracking-[0.22em] text-mist">
              To
            </label>
            <input
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-sm text-pearl"
            />
          </div>
          <div>
            <label className="text-[10px] font-bold uppercase tracking-[0.22em] text-mist">
              Category
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-sm text-pearl"
            >
              <option value="">All</option>
              {MVP_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-[10px] font-bold uppercase tracking-[0.22em] text-mist">
              Action
            </label>
            <select
              value={action}
              onChange={(e) => setAction(e.target.value)}
              className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-sm text-pearl"
            >
              <option value="">All</option>
              <option value="award">Award</option>
              <option value="revoke">Revoke</option>
              <option value="suggestions_view">Suggestions shown</option>
            </select>
          </div>

          <ProfilePicker label="Host" value={host} onChange={setHost} />
          <ProfilePicker label="Affected player" value={target} onChange={setTarget} />

          <div className="md:col-span-2">
            <label className="text-[10px] font-bold uppercase tracking-[0.22em] text-mist">
              Search
            </label>
            <div className="relative mt-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-mist" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Reason, session, name…"
                className="w-full rounded-xl border border-border bg-card px-9 py-2 text-sm text-pearl placeholder:text-mist/60"
              />
            </div>
          </div>
        </div>

        <div className="mt-3 flex items-center justify-between text-[10px] uppercase tracking-[0.22em] text-mist">
          <span>
            {entries.length} {entries.length === 1 ? "entry" : "entries"}
          </span>
          {isFetching && !isLoading && (
            <span className="inline-flex items-center gap-1">
              <Loader2 className="h-3 w-3 animate-spin" /> Updating
            </span>
          )}
        </div>
      </section>

      {error ? (
        <div className="mt-6 rounded-2xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
          {(error as Error).message}
        </div>
      ) : isLoading ? (
        <div className="grid place-items-center py-16 text-mist">
          <Loader2 className="h-5 w-5 animate-spin" />
        </div>
      ) : entries.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-border bg-card/60 p-8 text-center text-mist">
          {hasFilters ? "No entries match the current filters." : "No MVP activity yet."}
        </div>
      ) : (
        <div className="mt-6 overflow-x-auto rounded-3xl border border-border bg-card/60">
          <table className="w-full text-left text-sm">
            <thead className="bg-onyx/40 text-[10px] uppercase tracking-[0.18em] text-mist">
              <tr>
                <th className="px-4 py-3">When</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Host</th>
                <th className="px-4 py-3">Player</th>
                <th className="px-4 py-3">Session</th>
                <th className="px-4 py-3">Notes</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((e: any) => {
                const meta = ACTION_META[e.action] ?? {
                  label: e.action,
                  tone: "border-border bg-card text-mist",
                  icon: DiamondIcon,
                };
                const Icon = meta.icon;
                return (
                  <tr key={e.id} className="border-t border-border/60 align-top">
                    <td className="whitespace-nowrap px-4 py-3 text-mist">
                      {fmtDateTime(e.created_at)}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.18em] ${meta.tone}`}
                      >
                        <Icon className="h-3 w-3" />
                        {meta.label}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-pearl">{e.category ?? "—"}</td>
                    <td className="px-4 py-3 text-pearl">{e.actor?.display_name ?? "—"}</td>
                    <td className="px-4 py-3 text-pearl">
                      {e.target?.display_name ?? "—"}
                      {e.ai_suggested && (
                        <span className="ml-1.5 rounded-full border border-emerald-core/40 bg-emerald-core/10 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.18em] text-emerald-glow">
                          AI
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {e.session_id ? (
                        <Link
                          to="/sessions/$sessionId"
                          params={{ sessionId: e.session_id }}
                          className="text-emerald-glow underline-offset-2 hover:underline"
                        >
                          {e.session?.title ?? e.session_id.slice(0, 8)}
                        </Link>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="max-w-[280px] px-4 py-3 text-mist">
                      {e.reason ??
                        (e.action === "suggestions_view"
                          ? `${e.metadata?.candidate_ids?.length ?? 0} candidates`
                          : "—")}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
