/**
 * /admin/invite-tokens — staff analytics for premium signed invites.
 *
 * Surfaces token health (active / expired / exhausted / revoked),
 * 14-day creation + redemption series, top-minting hosts (abuse
 * pattern surface), and the latest 50 codes with usage telemetry.
 */
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { Activity, CheckCircle2, Clock, Hash, ShieldOff, TrendingUp, Users2 } from "lucide-react";
import { getInviteTokenAnalytics } from "@/lib/invite-tokens.functions";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

export const Route = createFileRoute("/admin/invite-tokens")({
  head: () => ({ meta: [{ title: "Invite Tokens · ILWIR Admin" }] }),
  component: InviteTokensAdmin,
});

function fmtRel(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  const m = Math.round(ms / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24);
  return `${d}d ago`;
}
function fmtAbs(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });
}

function StatusPill({ status }: { status: string }) {
  const map: Record<string, string> = {
    active: "bg-emerald-core/15 text-emerald-glow border-emerald-core/30",
    expired: "bg-amber-500/10 text-amber-300 border-amber-500/30",
    exhausted: "bg-orange-500/10 text-orange-300 border-orange-500/30",
    revoked: "bg-rose-500/10 text-rose-300 border-rose-500/30",
  };
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.15em] ${map[status] ?? ""}`}
    >
      {status}
    </span>
  );
}

function InviteTokensAdmin() {
  const fn = useServerFn(getInviteTokenAnalytics);
  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ["admin", "invite-tokens"],
    queryFn: () => fn(),
    refetchInterval: 60_000,
  });

  const maxDay = useMemo(() => {
    if (!data?.series?.length) return 1;
    return Math.max(1, ...data.series.map((d) => Math.max(d.created, d.redeemed)));
  }, [data]);

  if (isLoading) {
    return (
      <div className="grid min-h-dvh place-items-center bg-background">
        <p className="text-sm text-mist">Loading invite analytics…</p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="grid min-h-dvh place-items-center bg-background px-6 text-center">
        <div>
          <p className="text-xs uppercase tracking-[0.25em] text-rose-300">Access denied</p>
          <h1 className="mt-3 font-display text-2xl text-pearl">
            {error instanceof Error ? error.message : "Couldn't load analytics."}
          </h1>
          <Link
            to="/admin"
            className="mt-6 inline-block rounded-full border border-emerald-core/30 px-5 py-2 text-xs uppercase tracking-[0.2em] text-pearl"
          >
            Back to admin
          </Link>
        </div>
      </div>
    );
  }

  const t = data.totals;
  const cards = [
    { label: "Created", value: t.created, icon: Hash, hint: `last ${t.windowDays}d` },
    { label: "Redemptions", value: t.redemptions, icon: TrendingUp, hint: "total uses" },
    { label: "Active", value: t.active, icon: CheckCircle2, hint: "redeemable now" },
    { label: "Expired", value: t.expired, icon: Clock, hint: "ttl elapsed" },
    { label: "Exhausted", value: t.exhausted, icon: Activity, hint: "max uses hit" },
    { label: "Revoked", value: t.revoked, icon: ShieldOff, hint: "host killed" },
  ];

  return (
    <div className="min-h-dvh bg-background px-6 py-10 text-pearl">
      <div className="mx-auto max-w-6xl">
        <header className="mb-8 flex items-center justify-between">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.35em] text-emerald-glow">
              ILWIR · ADMIN
            </p>
            <h1 className="mt-2 font-display text-3xl font-bold">Invite token health</h1>
            <p className="mt-1 text-sm text-mist">
              Premium signed invites · last {t.windowDays} days ·{" "}
              {isFetching ? "refreshing…" : "auto-refresh 60s"}
            </p>
          </div>
          <button
            onClick={() => refetch()}
            className="rounded-full border border-emerald-core/30 px-4 py-2 text-xs uppercase tracking-[0.2em]"
          >
            Refresh
          </button>
        </header>

        <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {cards.map((c) => (
            <div
              key={c.label}
              className="rounded-2xl border border-emerald-core/15 bg-emerald-core/5 p-4"
            >
              <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.2em] text-mist">
                <c.icon className="h-3.5 w-3.5" /> {c.label}
              </div>
              <div className="mt-2 font-display text-2xl font-bold text-pearl">
                {c.value.toLocaleString()}
              </div>
              <div className="mt-1 text-[10px] text-mist">{c.hint}</div>
            </div>
          ))}
        </section>

        <section className="mt-8 rounded-2xl border border-emerald-core/15 bg-emerald-core/5 p-5">
          <h2 className="font-display text-sm uppercase tracking-[0.25em] text-mist">
            14-day flow
          </h2>
          {data.series.length === 0 ? (
            <p className="mt-4 text-sm text-mist">No activity in this window.</p>
          ) : (
            <div className="mt-4 flex h-32 items-end gap-2">
              {data.series.map((d) => (
                <div key={d.day} className="flex flex-1 flex-col items-center gap-1">
                  <div className="flex h-24 w-full items-end gap-0.5">
                    <div
                      className="flex-1 rounded-t-sm bg-emerald-glow/70"
                      style={{ height: `${(d.created / maxDay) * 100}%` }}
                      title={`${d.created} created`}
                    />
                    <div
                      className="flex-1 rounded-t-sm bg-amber-400/80"
                      style={{ height: `${(d.redeemed / maxDay) * 100}%` }}
                      title={`${d.redeemed} redeemed`}
                    />
                  </div>
                  <div className="text-[9px] uppercase tracking-wider text-mist">
                    {d.day.slice(5)}
                  </div>
                </div>
              ))}
            </div>
          )}
          <div className="mt-3 flex items-center gap-4 text-[10px] uppercase tracking-[0.2em] text-mist">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-sm bg-emerald-glow/70" /> Created
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-sm bg-amber-400/80" /> Redeemed
            </span>
          </div>
        </section>

        <div className="mt-8 grid gap-6 lg:grid-cols-[2fr_1fr]">
          <section className="rounded-2xl border border-emerald-core/15 bg-emerald-core/5 p-5">
            <h2 className="flex items-center gap-2 font-display text-sm uppercase tracking-[0.25em] text-mist">
              <DiamondIcon className="h-3.5 w-3.5" /> Recent invites
            </h2>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-[10px] uppercase tracking-[0.15em] text-mist">
                  <tr>
                    <th className="py-2">Status</th>
                    <th>Uses</th>
                    <th>Expires</th>
                    <th>Last activity</th>
                    <th>Sig</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-emerald-core/10">
                  {data.recent.map((r) => (
                    <tr key={r.id} className="align-middle">
                      <td className="py-2">
                        <StatusPill status={r.status} />
                      </td>
                      <td className="font-mono text-pearl">
                        {r.uses}
                        <span className="text-mist"> / {r.maxUses}</span>
                      </td>
                      <td className="text-mist">{fmtAbs(r.expiresAt)}</td>
                      <td className="text-mist">{fmtRel(r.createdAt)}</td>
                      <td className="font-mono text-[10px] text-mist">
                        …{r.signatureSuffix.slice(-4)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {data.recent.length === 0 && (
                <p className="py-6 text-center text-sm text-mist">No invites minted yet.</p>
              )}
            </div>
          </section>

          <section className="rounded-2xl border border-emerald-core/15 bg-emerald-core/5 p-5">
            <h2 className="flex items-center gap-2 font-display text-sm uppercase tracking-[0.25em] text-mist">
              <Users2 className="h-3.5 w-3.5" /> Top hosts
            </h2>
            <ul className="mt-4 space-y-2 text-sm">
              {data.topHosts.length === 0 && <li className="text-mist">No mints yet.</li>}
              {data.topHosts.map((h) => (
                <li
                  key={h.userId}
                  className="flex items-center justify-between rounded-lg bg-background/40 px-3 py-2"
                >
                  <div>
                    <div className="text-pearl">
                      {h.displayName ?? h.username ?? h.userId.slice(0, 8)}
                    </div>
                    {h.username && <div className="text-[10px] text-mist">@{h.username}</div>}
                  </div>
                  <span className="font-display text-lg font-bold text-emerald-glow">
                    {h.count}
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-4 text-[10px] uppercase tracking-[0.2em] text-mist">
              Watch for outliers — hosts minting unusually many codes warrant a closer look.
            </p>
          </section>
        </div>

        <p className="mt-10 text-center text-[10px] uppercase tracking-[0.35em] text-mist">
          No Ego. Just ILWIR.
        </p>
      </div>
    </div>
  );
}
