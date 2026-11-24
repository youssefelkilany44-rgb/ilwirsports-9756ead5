import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getAdminUsersGeo } from "@/lib/admin-users-geo.functions";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export function UsersAnalytics() {
  const fn = useServerFn(getAdminUsersGeo);
  const q = useQuery({
    queryKey: ["admin-users-geo"],
    queryFn: () => fn(),
    staleTime: 60_000,
  });

  if (q.isLoading) {
    return (
      <div className="rounded-xl border border-emerald-900/40 bg-emerald-950/20 p-8 text-center text-sm text-emerald-200/60">
        Loading analytics…
      </div>
    );
  }

  if (q.isError || !q.data?.totals) {
    return (
      <div role="alert" className="rounded-xl border border-rose-400/30 bg-rose-500/10 p-4 text-sm text-foreground">
        <p className="font-semibold">User analytics could not be loaded</p>
        <p className="mt-1 text-xs text-muted-foreground">
          Counts are unavailable until the data request succeeds.
        </p>
        <button
          type="button"
          onClick={() => void q.refetch()}
          className="mt-3 min-h-11 rounded-lg border border-rose-300/40 px-4 font-semibold"
        >
          Retry
        </button>
      </div>
    );
  }

  const totals = q.data.totals;
  const growth = q.data?.growth ?? [];
  const topSports = q.data?.topSports ?? [];
  const topCities = (q.data?.cities ?? [])
    .slice()
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Stat label="Total users" value={totals.users} />
        <Stat label="Countries" value={totals.countries} />
        <Stat label="Online now" value={totals.onlineNow} />
        <Stat label="Active (7d)" value={totals.active7d} />
        <Stat label="Unmapped city" value={totals.unmapped} />
      </div>

      <Card title="Signups per month">
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={growth}>
              <CartesianGrid stroke="#064e3b" strokeDasharray="3 3" />
              <XAxis dataKey="month" stroke="#6ee7b7" fontSize={11} />
              <YAxis stroke="#6ee7b7" fontSize={11} />
              <Tooltip
                contentStyle={{
                  background: "#02080a",
                  border: "1px solid #064e3b",
                  borderRadius: 8,
                  color: "#d1fae5",
                }}
              />
              <Line type="monotone" dataKey="count" stroke="#10b981" strokeWidth={2} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card title="Top sports">
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={topSports}>
                <CartesianGrid stroke="#064e3b" strokeDasharray="3 3" />
                <XAxis
                  dataKey="name"
                  stroke="#6ee7b7"
                  fontSize={10}
                  interval={0}
                  angle={-25}
                  textAnchor="end"
                  height={60}
                />
                <YAxis stroke="#6ee7b7" fontSize={11} />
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
        </Card>

        <Card title="Top cities">
          <ul className="divide-y divide-emerald-900/40">
            {topCities.map((c) => (
              <li key={c.city} className="flex items-center justify-between py-2 text-xs">
                <div>
                  <div className="text-sm font-medium text-emerald-100">{c.city}</div>
                  <div className="text-emerald-200/50">
                    {c.country} · top: {c.topSport}
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-semibold text-emerald-100">{c.count}</div>
                  <div className="text-emerald-200/50">{c.active7d} active</div>
                </div>
              </li>
            ))}
            {topCities.length === 0 && (
              <li className="py-4 text-center text-xs text-emerald-200/50">No data yet.</li>
            )}
          </ul>
        </Card>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number | string | null | undefined }) {
  return (
    <div className="rounded-xl border border-emerald-900/40 bg-emerald-950/30 p-3">
      <div className="text-[10px] uppercase tracking-wide text-emerald-200/50">{label}</div>
      <div className="mt-1 text-lg font-semibold text-emerald-50">{value ?? "Unavailable"}</div>
    </div>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-emerald-900/40 bg-emerald-950/20 p-4">
      <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-emerald-200/60">
        {title}
      </div>
      {children}
    </div>
  );
}
