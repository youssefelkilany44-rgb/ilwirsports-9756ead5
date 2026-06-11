import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { toast } from "sonner";
import { Bell, Mail, Ticket, Loader2 } from "lucide-react";
import {
  getAdminUserEngagement,
  adminUserAction,
} from "@/lib/admin-user-engagement.functions";

type Tier = "VIP" | "Active" | "Churning" | "New" | "Dormant";

const TIER_STYLES: Record<Tier, string> = {
  VIP: "border-amber-500/40 bg-amber-500/10 text-amber-200",
  Active: "border-emerald-500/40 bg-emerald-500/10 text-emerald-200",
  Churning: "border-orange-500/40 bg-orange-500/10 text-orange-200",
  New: "border-sky-500/40 bg-sky-500/10 text-sky-200",
  Dormant: "border-zinc-500/30 bg-zinc-500/10 text-zinc-300",
};

export function UsersEngagementAnalytics() {
  const fetcher = useServerFn(getAdminUserEngagement);
  const actionFn = useServerFn(adminUserAction);
  const qc = useQueryClient();

  const q = useQuery({
    queryKey: ["admin-user-engagement"],
    queryFn: () => fetcher(),
    staleTime: 60_000,
  });

  const action = useMutation({
    mutationFn: (vars: { userId: string; channel: "push" | "email" | "discount" }) =>
      actionFn({ data: vars }),
    onSuccess: (res: any, vars) => {
      if (vars.channel === "discount" && res?.code) {
        toast.success(`Discount ${res.code} issued`);
      } else {
        toast.success(`${vars.channel === "email" ? "Email" : "Push"} queued`);
      }
      qc.invalidateQueries({ queryKey: ["admin-user-engagement"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Action failed"),
  });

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
  if (!data) return <div className="p-6 text-rose-300">Failed to load.</div>;

  const fire = (userId: string, channel: "push" | "email" | "discount") =>
    action.mutate({ userId, channel });

  return (
    <div className="space-y-6">
      {/* Tiers */}
      <section>
        <h2 className="mb-3 text-xs uppercase tracking-[0.2em] text-emerald-200/60">User Tiers</h2>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          {(Object.keys(data.tiers) as Tier[]).map((t) => (
            <div key={t} className={`rounded-xl border p-4 ${TIER_STYLES[t]}`}>
              <div className="text-[10px] uppercase tracking-wide opacity-70">{t}</div>
              <div className="mt-1 font-display text-2xl">{data.tiers[t]}</div>
            </div>
          ))}
        </div>
      </section>

      {/* Funnel */}
      <section>
        <h2 className="mb-3 text-xs uppercase tracking-[0.2em] text-emerald-200/60">
          User Funnel
        </h2>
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
                    {i > 0 && drop > 0 && (
                      <span className="ml-2 text-rose-300/80">−{drop}</span>
                    )}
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
        <h2 className="mb-3 text-xs uppercase tracking-[0.2em] text-emerald-200/60">
          Pain Points
        </h2>
        <div className="grid gap-3 md:grid-cols-2">
          <PainPoint title="Browsed but never booked" total={data.painPoints.browsedNeverBooked.total} users={data.painPoints.browsedNeverBooked.users} onAction={fire} />
          <PainPoint title="No-show after joining" total={data.painPoints.noShow.total} users={data.painPoints.noShow.users} onAction={fire} />
          <PainPoint title="One-session-only users" total={data.painPoints.oneSessionOnly.total} users={data.painPoints.oneSessionOnly.users} onAction={fire} />
          <PainPoint title="Payment abandoned at checkout" total={data.painPoints.paymentAbandoned.total} users={data.painPoints.paymentAbandoned.users} onAction={fire} />
        </div>
      </section>

      {/* Top VIPs */}
      <UserTable title="Top VIPs" rows={data.topVips} onAction={fire} pending={action.isPending} />

      {/* At-risk */}
      <UserTable title="At-Risk Users" rows={data.atRisk} onAction={fire} pending={action.isPending} showSuggestions />
    </div>
  );
}

function PainPoint({
  title, total, users, onAction,
}: {
  title: string;
  total: number;
  users: { id: string; name: string }[];
  onAction: (id: string, channel: "push" | "email" | "discount") => void;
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
              <ActionBtn icon={Bell} label="Push" onClick={() => onAction(u.id, "push")} />
              <ActionBtn icon={Mail} label="Email" onClick={() => onAction(u.id, "email")} />
              <ActionBtn icon={Ticket} label="Discount" onClick={() => onAction(u.id, "discount")} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function UserTable({
  title, rows, onAction, pending, showSuggestions,
}: {
  title: string;
  rows: any[];
  onAction: (id: string, channel: "push" | "email" | "discount") => void;
  pending: boolean;
  showSuggestions?: boolean;
}) {
  return (
    <section>
      <h2 className="mb-3 text-xs uppercase tracking-[0.2em] text-emerald-200/60">{title}</h2>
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
              <tr><td colSpan={showSuggestions ? 7 : 6} className="px-3 py-6 text-center text-emerald-200/40">No users.</td></tr>
            )}
            {rows.map((u) => (
              <tr key={u.id} className="border-t border-emerald-900/30">
                <td className="px-3 py-2 text-emerald-50">{u.name}</td>
                <td className="px-3 py-2">
                  <span className={`rounded-full border px-2 py-0.5 text-[10px] ${TIER_STYLES[u.tier as Tier]}`}>{u.tier}</span>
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
                    <ActionBtn icon={Bell} label="Push" onClick={() => onAction(u.id, "push")} disabled={pending} />
                    <ActionBtn icon={Mail} label="Email" onClick={() => onAction(u.id, "email")} disabled={pending} />
                    <ActionBtn icon={Ticket} label="Discount" onClick={() => onAction(u.id, "discount")} disabled={pending} />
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
  icon: Icon, label, onClick, disabled,
}: { icon: any; label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={label}
      className="inline-flex items-center gap-1 rounded-md border border-emerald-900/50 bg-black/40 px-2 py-1 text-[10px] text-emerald-100 hover:bg-emerald-950/40 disabled:opacity-50"
    >
      <Icon className="h-3 w-3" /> {label}
    </button>
  );
}
