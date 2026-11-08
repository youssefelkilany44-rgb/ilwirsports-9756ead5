import { csvSafeCell } from "@/lib/csv-safe";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { toast } from "sonner";
import { Bell, Mail, Ticket, Loader2, Download, Search } from "lucide-react";
import { getAdminUserEngagement, adminUserAction } from "@/lib/admin-user-engagement.functions";

type Tier = "VIP" | "Active" | "Churning" | "New" | "Dormant";
type Channel = "push" | "email" | "discount";

const TIER_STYLES: Record<Tier, string> = {
  VIP: "border-amber-500/40 bg-amber-500/10 text-amber-200",
  Active: "border-emerald-500/40 bg-emerald-500/10 text-emerald-200",
  Churning: "border-orange-500/40 bg-orange-500/10 text-orange-200",
  New: "border-sky-500/40 bg-sky-500/10 text-sky-200",
  Dormant: "border-zinc-500/30 bg-zinc-500/10 text-zinc-300",
};

const PAGE_SIZE = 25;

type UserRow = {
  id: string;
  name: string;
  score: number;
  tier: Tier;
  attended: number;
  sessionsCount: number;
  noShow: number;
  lateCancel: number;
  lastActive: string | null;
  createdAt: string;
  suggestions: string[];
};

function downloadCsv(filename: string, rows: (string | number | null | undefined)[][]) {
  const esc = csvSafeCell;
  const csv = rows.map((r) => r.map(esc).join(",")).join("\n");
  const blob = new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function UsersEngagementAnalytics() {
  const fetcher = useServerFn(getAdminUserEngagement);
  const actionFn = useServerFn(adminUserAction);
  const qc = useQueryClient();

  const q = useQuery({
    queryKey: ["admin-user-engagement"],
    queryFn: () => fetcher(),
    staleTime: 60_000,
  });

  // Track per-row pending so the right button shows a spinner and we can
  // de-dupe rapid taps. Key: `${userId}:${channel}`.
  const [pendingKeys, setPendingKeys] = useState<Set<string>>(new Set());

  const action = useMutation({
    mutationFn: async (vars: { userId: string; channel: Channel }) => {
      const key = `${vars.userId}:${vars.channel}`;
      setPendingKeys((s) => new Set(s).add(key));
      const tId = toast.loading(
        vars.channel === "discount"
          ? "Issuing discount…"
          : vars.channel === "email"
            ? "Sending email…"
            : "Sending push…",
      );
      try {
        const res: any = await actionFn({ data: vars });
        if (vars.channel === "discount" && res?.code) {
          toast.success(`Discount ${res.code} issued`, { id: tId });
        } else {
          toast.success(vars.channel === "email" ? "Email queued" : "Push queued", { id: tId });
        }
        return res;
      } catch (e: any) {
        toast.error(e?.message ?? "Action failed", {
          id: tId,
          action: {
            label: "Retry",
            onClick: () => action.mutate(vars),
          },
        });
        throw e;
      } finally {
        setPendingKeys((s) => {
          const n = new Set(s);
          n.delete(key);
          return n;
        });
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-user-engagement"] });
    },
  });

  const fire = (userId: string, channel: Channel) => {
    const key = `${userId}:${channel}`;
    if (pendingKeys.has(key)) return;
    action.mutate({ userId, channel });
  };
  const isPending = (userId: string, channel: Channel) => pendingKeys.has(`${userId}:${channel}`);

  // --- Filters / search / pagination state for the full user list ---
  const [tierFilter, setTierFilter] = useState<"All" | Tier>("All");
  const [minScore, setMinScore] = useState(0);
  const [maxScore, setMaxScore] = useState(100);
  const [atRiskOnly, setAtRiskOnly] = useState(false);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);

  const allUsers: UserRow[] = (q.data?.users ?? []) as UserRow[];
  const filtered = useMemo(() => {
    const ql = query.trim().toLowerCase();
    return allUsers.filter((u) => {
      if (tierFilter !== "All" && u.tier !== tierFilter) return false;
      if (u.score < minScore || u.score > maxScore) return false;
      if (atRiskOnly && !(u.tier === "Churning" || u.tier === "Dormant")) return false;
      if (ql && !(u.name.toLowerCase().includes(ql) || u.id.toLowerCase().includes(ql)))
        return false;
      return true;
    });
  }, [allUsers, tierFilter, minScore, maxScore, atRiskOnly, query]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const pageSafe = Math.min(page, totalPages);
  const paged = filtered.slice((pageSafe - 1) * PAGE_SIZE, pageSafe * PAGE_SIZE);

  const data = q.data;
  const funnelMax = useMemo(
    () => Math.max(1, ...(data?.funnel ?? []).map((f: any) => f.count)),
    [data],
  );

  if (q.isLoading) {
    return (
      <div className="flex items-center gap-2 p-6 text-emerald-200/60">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading user engagement…
      </div>
    );
  }
  if (!data) return (
    <div role="alert" className="m-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-400/30 bg-rose-500/10 p-4 text-sm text-foreground" data-testid="admin-users-engagement-error">
      <div>
        <p className="font-semibold">User engagement data could not be loaded</p>
        <p className="mt-1 text-xs text-muted-foreground">
          This is a data-request failure, not proof that there are no users. Check your admin access
          and try again; no engagement counts are shown until the query succeeds.
        </p>
      </div>
      <button type="button" onClick={() => q.refetch()} className="min-h-11 rounded-lg border border-rose-300/40 px-4 font-semibold hover:bg-rose-500/10">
        Retry
      </button>
    </div>
  );

  // ----- CSV exports -----
  const exportPainPoints = () => {
    const rows: (string | number)[][] = [["section", "user_id", "name"]];
    const push = (section: string, users: { id: string; name: string }[]) => {
      for (const u of users) rows.push([section, u.id, u.name]);
    };
    push("browsed_never_booked", data.painPoints.browsedNeverBooked.users);
    push("no_show", data.painPoints.noShow.users);
    push("one_session_only", data.painPoints.oneSessionOnly.users);
    push("payment_abandoned", data.painPoints.paymentAbandoned.users);
    downloadCsv(`pain-points-${Date.now()}.csv`, rows);
  };

  const exportUserList = (title: string, rows: UserRow[]) => {
    const csvRows: (string | number | null)[][] = [
      ["id", "name", "tier", "score", "sessions", "no_show", "late_cancel", "last_active"],
      ...rows.map((u) => [
        u.id,
        u.name,
        u.tier,
        u.score,
        u.sessionsCount,
        u.noShow,
        u.lateCancel,
        u.lastActive,
      ]),
    ];
    downloadCsv(`${title}-${Date.now()}.csv`, csvRows);
  };

  return (
    <div className="space-y-6">
      {/* Stickiness — real DAU/WAU/MAU from session views + presence heartbeats */}
      <section>
        <h2 className="mb-3 text-xs uppercase tracking-[0.2em] text-emerald-200/60">
          Activity (real, last 30 days)
        </h2>
        <div className="grid grid-cols-3 gap-3">
          <StickinessCard label="DAU" value={data.dau} hint="unique actives today" />
          <StickinessCard label="WAU" value={data.wau} hint="unique actives 7d" />
          <StickinessCard label="MAU" value={data.mau} hint="unique actives 30d" />
        </div>
        {(data.activityTrend ?? []).length > 0 && (
          <div className="mt-3 h-48 rounded-xl border border-emerald-900/40 bg-black/30 p-3">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.activityTrend}>
                <CartesianGrid stroke="#064e3b" strokeDasharray="3 3" />
                <XAxis dataKey="day" stroke="#6ee7b7" fontSize={9} interval={4} />
                <YAxis stroke="#6ee7b7" fontSize={10} allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    background: "#02080a",
                    border: "1px solid #064e3b",
                    borderRadius: 8,
                    color: "#d1fae5",
                  }}
                />
                <Bar dataKey="active" fill="#00d9ff" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
        {data.mau === 0 && (
          <p className="mt-2 text-[11px] text-emerald-200/50">
            No recorded activity in the last 30 days yet — counts will populate as players browse
            sessions or send heartbeats.
          </p>
        )}
      </section>

      {/* Tiers */}
      <section>
        <h2 className="mb-3 text-xs uppercase tracking-[0.2em] text-emerald-200/60">User Tiers</h2>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          {(Object.keys(data.tiers) as Tier[]).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => {
                setTierFilter(t);
                setPage(1);
              }}
              className={`rounded-xl border p-4 text-left transition hover:opacity-90 ${TIER_STYLES[t]}`}
            >
              <div className="text-[10px] uppercase tracking-wide opacity-70">{t}</div>
              <div className="mt-1 font-display text-2xl">{data.tiers[t]}</div>
            </button>
          ))}
        </div>
      </section>

      {/* Funnel */}
      <section>
        <h2 className="mb-3 text-xs uppercase tracking-[0.2em] text-emerald-200/60">User Funnel</h2>
        <div className="space-y-2 rounded-xl border border-emerald-900/40 bg-black/30 p-4">
          {data.funnel.map((f: any, i: number) => {
            const prev = i === 0 ? f.count : data.funnel[i - 1].count;
            const drop = prev - f.count;
            const widthPct = (f.count / funnelMax) * 100;
            return (
              <div key={f.stage}>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-emerald-50">{f.stage}</span>
                  <span className="text-emerald-200/70">
                    {f.count}
                    {i > 0 && drop > 0 && <span className="ml-2 text-rose-300/80">−{drop}</span>}
                  </span>
                </div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-emerald-950/60">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-emerald-300"
                    style={{ width: `${widthPct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Score distribution */}
      <section>
        <h2 className="mb-3 text-xs uppercase tracking-[0.2em] text-emerald-200/60">
          Engagement Score Distribution
        </h2>
        <div className="h-60 rounded-xl border border-emerald-900/40 bg-black/30 p-3">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data.distribution}>
              <CartesianGrid stroke="#064e3b" strokeDasharray="3 3" />
              <XAxis dataKey="bucket" stroke="#6ee7b7" fontSize={10} />
              <YAxis stroke="#6ee7b7" fontSize={10} />
              <Tooltip
                contentStyle={{
                  background: "#02080a",
                  border: "1px solid #064e3b",
                  borderRadius: 8,
                  color: "#d1fae5",
                }}
              />
              <Bar dataKey="count" fill="#10b981" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Pain Points */}
      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-xs uppercase tracking-[0.2em] text-emerald-200/60">Pain Points</h2>
          <button
            type="button"
            onClick={exportPainPoints}
            className="inline-flex items-center gap-1 rounded-md border border-emerald-900/50 bg-black/40 px-2 py-1 text-[11px] text-emerald-100 hover:bg-emerald-950/40"
          >
            <Download className="h-3 w-3" /> Export CSV
          </button>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <PainPoint
            title="Browsed but never booked"
            total={data.painPoints.browsedNeverBooked.total}
            users={data.painPoints.browsedNeverBooked.users}
            onAction={fire}
            isPending={isPending}
          />
          <PainPoint
            title="No-show after joining"
            total={data.painPoints.noShow.total}
            users={data.painPoints.noShow.users}
            onAction={fire}
            isPending={isPending}
          />
          <PainPoint
            title="One-session-only users"
            total={data.painPoints.oneSessionOnly.total}
            users={data.painPoints.oneSessionOnly.users}
            onAction={fire}
            isPending={isPending}
          />
          <PainPoint
            title="Payment abandoned at checkout"
            total={data.painPoints.paymentAbandoned.total}
            users={data.painPoints.paymentAbandoned.users}
            onAction={fire}
            isPending={isPending}
          />
        </div>
      </section>

      {/* Top VIPs */}
      <UserTable
        title="Top VIPs"
        rows={data.topVips}
        onAction={fire}
        isPending={isPending}
        onExport={() => exportUserList("top-vips", data.topVips as UserRow[])}
      />

      {/* At-risk */}
      <UserTable
        title="At-Risk Users"
        rows={data.atRisk}
        onAction={fire}
        isPending={isPending}
        showSuggestions
        onExport={() => exportUserList("at-risk-users", data.atRisk as UserRow[])}
      />

      {/* All users — filters, search, pagination */}
      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xs uppercase tracking-[0.2em] text-emerald-200/60">
            All Users ({filtered.length})
          </h2>
          <button
            type="button"
            onClick={() => exportUserList("users-filtered", filtered)}
            className="inline-flex items-center gap-1 rounded-md border border-emerald-900/50 bg-black/40 px-2 py-1 text-[11px] text-emerald-100 hover:bg-emerald-950/40"
          >
            <Download className="h-3 w-3" /> Export filtered CSV
          </button>
        </div>

        <div className="mb-3 grid gap-2 rounded-xl border border-emerald-900/40 bg-black/30 p-3 md:grid-cols-5">
          <label className="relative md:col-span-2">
            <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-emerald-200/50" />
            <input
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search name or id…"
              className="w-full rounded-md border border-emerald-900/50 bg-black/40 py-1.5 pl-7 pr-2 text-xs text-emerald-50 placeholder:text-emerald-200/40"
            />
          </label>
          <select
            value={tierFilter}
            onChange={(e) => {
              setTierFilter(e.target.value as any);
              setPage(1);
            }}
            className="rounded-md border border-emerald-900/50 bg-black/40 px-2 py-1.5 text-xs text-emerald-50"
          >
            <option value="All">All tiers</option>
            <option value="VIP">VIP</option>
            <option value="Active">Active</option>
            <option value="Churning">Churning</option>
            <option value="New">New</option>
            <option value="Dormant">Dormant</option>
          </select>
          <div className="flex items-center gap-1 text-xs text-emerald-100">
            <input
              type="number"
              min={0}
              max={100}
              value={minScore}
              onChange={(e) => {
                setMinScore(Number(e.target.value) || 0);
                setPage(1);
              }}
              className="w-14 rounded-md border border-emerald-900/50 bg-black/40 px-1 py-1 text-right"
            />
            <span className="text-emerald-200/60">–</span>
            <input
              type="number"
              min={0}
              max={100}
              value={maxScore}
              onChange={(e) => {
                setMaxScore(Number(e.target.value) || 0);
                setPage(1);
              }}
              className="w-14 rounded-md border border-emerald-900/50 bg-black/40 px-1 py-1 text-right"
            />
            <span className="ml-1 text-emerald-200/60">score</span>
          </div>
          <label className="flex items-center gap-2 text-xs text-emerald-100">
            <input
              type="checkbox"
              checked={atRiskOnly}
              onChange={(e) => {
                setAtRiskOnly(e.target.checked);
                setPage(1);
              }}
            />
            At-risk only
          </label>
        </div>

        <UserTable title="" rows={paged} onAction={fire} isPending={isPending} showSuggestions />

        <div className="mt-3 flex items-center justify-between text-xs text-emerald-200/70">
          <span>
            Page {pageSafe} of {totalPages}
          </span>
          <div className="flex gap-1">
            <button
              type="button"
              disabled={pageSafe <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-md border border-emerald-900/50 bg-black/40 px-2 py-1 disabled:opacity-40"
            >
              Prev
            </button>
            <button
              type="button"
              disabled={pageSafe >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="rounded-md border border-emerald-900/50 bg-black/40 px-2 py-1 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}

function PainPoint({
  title,
  total,
  users,
  onAction,
  isPending,
}: {
  title: string;
  total: number;
  users: { id: string; name: string }[];
  onAction: (id: string, channel: Channel) => void;
  isPending: (id: string, channel: Channel) => boolean;
}) {
  return (
    <div className="rounded-xl border border-emerald-900/40 bg-black/30 p-4">
      <div className="flex items-center justify-between">
        <div className="text-sm font-medium text-emerald-50">{title}</div>
        <div className="text-xs text-emerald-200/60">{total} users</div>
      </div>
      <ul className="mt-2 divide-y divide-emerald-900/40">
        {users.length === 0 && <li className="py-3 text-xs text-emerald-200/50">None.</li>}
        {users.map((u) => (
          <li key={u.id} className="flex items-center justify-between py-2 text-xs">
            <span className="truncate text-emerald-100">{u.name}</span>
            <div className="flex shrink-0 gap-1">
              <ActionBtn
                icon={Bell}
                label="Push"
                pending={isPending(u.id, "push")}
                onClick={() => onAction(u.id, "push")}
              />
              <ActionBtn
                icon={Mail}
                label="Email"
                pending={isPending(u.id, "email")}
                onClick={() => onAction(u.id, "email")}
              />
              <ActionBtn
                icon={Ticket}
                label="Discount"
                pending={isPending(u.id, "discount")}
                onClick={() => onAction(u.id, "discount")}
              />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function UserTable({
  title,
  rows,
  onAction,
  isPending,
  showSuggestions,
  onExport,
}: {
  title: string;
  rows: any[];
  onAction: (id: string, channel: Channel) => void;
  isPending: (id: string, channel: Channel) => boolean;
  showSuggestions?: boolean;
  onExport?: () => void;
}) {
  return (
    <section>
      {(title || onExport) && (
        <div className="mb-3 flex items-center justify-between">
          {title && (
            <h2 className="text-xs uppercase tracking-[0.2em] text-emerald-200/60">{title}</h2>
          )}
          {onExport && (
            <button
              type="button"
              onClick={onExport}
              className="inline-flex items-center gap-1 rounded-md border border-emerald-900/50 bg-black/40 px-2 py-1 text-[11px] text-emerald-100 hover:bg-emerald-950/40"
            >
              <Download className="h-3 w-3" /> Export CSV
            </button>
          )}
        </div>
      )}
      <div className="overflow-hidden rounded-xl border border-emerald-900/40 bg-black/30">
        <table className="w-full text-sm">
          <thead className="bg-emerald-950/40 text-emerald-200/60">
            <tr>
              <th className="px-3 py-2 text-left font-medium">User</th>
              <th className="px-3 py-2 text-left font-medium">Tier</th>
              <th className="px-3 py-2 text-right font-medium">Score</th>
              <th className="px-3 py-2 text-right font-medium">Sessions</th>
              <th className="px-3 py-2 text-right font-medium">No-show</th>
              {showSuggestions && <th className="px-3 py-2 text-left font-medium">Suggested</th>}
              <th className="px-3 py-2 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td
                  colSpan={showSuggestions ? 7 : 6}
                  className="px-3 py-6 text-center text-emerald-200/40"
                >
                  No users.
                </td>
              </tr>
            )}
            {rows.map((u) => (
              <tr key={u.id} className="border-t border-emerald-900/30">
                <td className="px-3 py-2 text-emerald-50">{u.name}</td>
                <td className="px-3 py-2">
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] ${TIER_STYLES[u.tier as Tier]}`}
                  >
                    {u.tier}
                  </span>
                </td>
                <td className="px-3 py-2 text-right font-mono text-emerald-100">{u.score}</td>
                <td className="px-3 py-2 text-right text-emerald-100">{u.sessionsCount}</td>
                <td className="px-3 py-2 text-right text-rose-300/80">{u.noShow}</td>
                {showSuggestions && (
                  <td className="px-3 py-2 text-xs text-emerald-200/70">
                    {u.suggestions?.[0] ?? "—"}
                  </td>
                )}
                <td className="px-3 py-2">
                  <div className="flex justify-end gap-1">
                    <ActionBtn
                      icon={Bell}
                      label="Push"
                      pending={isPending(u.id, "push")}
                      onClick={() => onAction(u.id, "push")}
                    />
                    <ActionBtn
                      icon={Mail}
                      label="Email"
                      pending={isPending(u.id, "email")}
                      onClick={() => onAction(u.id, "email")}
                    />
                    <ActionBtn
                      icon={Ticket}
                      label="Discount"
                      pending={isPending(u.id, "discount")}
                      onClick={() => onAction(u.id, "discount")}
                    />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function ActionBtn({
  icon: Icon,
  label,
  onClick,
  pending,
}: {
  icon: any;
  label: string;
  onClick: () => void;
  pending?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      disabled={pending}
      title={label}
      className="inline-flex items-center gap-1 rounded-md border border-emerald-900/50 bg-black/40 px-2 py-1 text-[10px] text-emerald-100 hover:bg-emerald-950/40 disabled:opacity-50"
    >
      {pending ? <Loader2 className="h-3 w-3 animate-spin" /> : <Icon className="h-3 w-3" />}
      {label}
    </button>
  );
}

function StickinessCard({
  label,
  value,
  hint,
}: {
  label: string;
  value: number;
  hint: string;
}) {
  return (
    <div className="rounded-xl border border-emerald-900/40 bg-emerald-950/30 p-3">
      <div className="text-[10px] uppercase tracking-widest text-emerald-200/50">{label}</div>
      <div className="mt-1 font-display text-2xl tabular-nums text-emerald-50">{value}</div>
      <div className="text-[10px] text-emerald-200/40">{hint}</div>
    </div>
  );
}
