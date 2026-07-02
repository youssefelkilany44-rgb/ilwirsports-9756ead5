import { createFileRoute } from "@tanstack/react-router";
import { AdminTabGuide } from "@/components/admin/AdminTabGuide";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Loader2, ArrowDown, TrendingDown, Users } from "lucide-react";

export const Route = createFileRoute("/admin/funnel")({
  head: () => ({ meta: [{ title: "Join funnel · Admin" }, { name: "robots", content: "noindex,nofollow" }] }),
  component: FunnelPage,
});

const STEPS: { key: string; label: string; sub: string }[] = [
  { key: "join_attempt", label: "Join attempt", sub: "User tapped Join" },
  { key: "join_success", label: "Join success", sub: "Slot/waitlist confirmed" },
  { key: "qr_unlocked", label: "QR unlocked", sub: "Pass live for scan" },
  { key: "chat_unlocked", label: "Chat unlocked", sub: "Group chat available" },
  { key: "xp_granted", label: "XP granted", sub: "Attendance scanned" },
];

const RANGES = [
  { key: "24h", label: "24h", hours: 24 },
  { key: "7d", label: "7d", hours: 24 * 7 },
  { key: "30d", label: "30d", hours: 24 * 30 },
] as const;

type Row = { name: string; props: any };

function FunnelPage() {
  const [range, setRange] = useState<(typeof RANGES)[number]["key"]>("7d");
  const sinceMs = useMemo(() => {
    const r = RANGES.find((x) => x.key === range)!;
    return Date.now() - r.hours * 3600_000;
  }, [range]);

  const { data, isLoading, error } = useQuery({
    queryKey: ["admin-funnel", range],
    queryFn: async (): Promise<Row[]> => {
      const since = new Date(sinceMs).toISOString();
      const { data, error } = await supabase
        .from("analytics_events")
        .select("name, props")
        .in("name", STEPS.map((s) => s.key))
        .gte("created_at", since)
        .limit(10000);
      if (error) throw error;
      return (data ?? []) as Row[];
    },
  });

  const counts = useMemo(() => {
    const all: Record<string, number> = {};
    const free: Record<string, number> = {};
    const paid: Record<string, number> = {};
    for (const s of STEPS) {
      all[s.key] = 0;
      free[s.key] = 0;
      paid[s.key] = 0;
    }
    for (const row of data ?? []) {
      if (!(row.name in all)) continue;
      all[row.name]++;
      const flow = row.props?.flow ?? row.props?.outcome;
      const fee = row.props?.fee_cents;
      const isPaid = flow === "paid" || (typeof fee === "number" && fee > 0);
      const isFree = flow === "free" || flow === "waitlist" || (typeof fee === "number" && fee === 0);
      if (isPaid) paid[row.name]++;
      else if (isFree) free[row.name]++;
    }
    return { all, free, paid };
  }, [data]);

  return (
    <div className="space-y-6 p-4 md:p-6">
      <AdminTabGuide
        title="Join Funnel — session joining, not sign-up"
        storageKey="funnel"
        summary="This tracks what happens AFTER a user joins a session: Join attempt → Join success → QR unlocked → Chat unlocked → XP granted. It is NOT the sign-up onboarding wizard — that lives on the Analytics page. A sharp drop between two steps here usually means a bug or UX regression on that specific screen."
        bullets={["Use the range buttons to compare 24h / 7d / 30d.", "Free vs paid split shows whether payment friction is the bottleneck."]}
      />
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-emerald-200/40">
            Conversion intelligence
          </p>
          <h1 className="font-display text-2xl font-bold text-emerald-50">Join Funnel</h1>
          <p className="mt-1 text-sm text-emerald-200/60">
            Step-by-step drop-off across the join → QR → chat → XP journey.
          </p>
        </div>
        <div className="inline-flex rounded-lg border border-emerald-900/40 bg-black/40 p-1">
          {RANGES.map((r) => (
            <button
              key={r.key}
              onClick={() => setRange(r.key)}
              className={`rounded-md px-3 py-1 text-xs font-semibold transition ${
                range === r.key
                  ? "bg-emerald-500/20 text-emerald-50"
                  : "text-emerald-200/50 hover:text-emerald-100"
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>
      </header>

      {error && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-200">
          {(error as Error).message}
        </div>
      )}

      {isLoading ? (
        <div className="flex h-64 items-center justify-center">
          <Loader2 className="h-5 w-5 animate-spin text-emerald-300/60" />
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-3">
          <FunnelColumn title="All" tone="emerald" counts={counts.all} icon={<Users className="h-4 w-4" />} />
          <FunnelColumn title="Free flow" tone="cyan" counts={counts.free} />
          <FunnelColumn title="Paid flow" tone="gold" counts={counts.paid} />
        </div>
      )}
    </div>
  );
}

function FunnelColumn({
  title,
  tone,
  counts,
  icon,
}: {
  title: string;
  tone: "emerald" | "cyan" | "gold";
  counts: Record<string, number>;
  icon?: React.ReactNode;
}) {
  const top = counts[STEPS[0].key] || 0;
  const accent =
    tone === "emerald"
      ? "from-emerald-500/30 to-emerald-500/5 text-emerald-200 border-emerald-400/20"
      : tone === "cyan"
        ? "from-cyan-500/30 to-cyan-500/5 text-cyan-200 border-cyan-400/20"
        : "from-amber-500/30 to-amber-500/5 text-amber-200 border-amber-400/20";

  return (
    <div className="rounded-2xl border border-emerald-900/40 bg-black/30 p-4">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          {icon}
          <h2 className="font-display text-sm font-bold uppercase tracking-[0.2em] text-emerald-100">
            {title}
          </h2>
        </div>
        <span className="text-[10px] uppercase tracking-[0.18em] text-emerald-200/40">
          n = {top}
        </span>
      </div>

      <div className="space-y-2">
        {STEPS.map((s, i) => {
          const value = counts[s.key] || 0;
          const pctOfTop = top > 0 ? (value / top) * 100 : 0;
          const prev = i > 0 ? counts[STEPS[i - 1].key] || 0 : value;
          const drop = i > 0 && prev > 0 ? ((prev - value) / prev) * 100 : 0;
          return (
            <div key={s.key}>
              {i > 0 && (
                <div className="ml-4 flex items-center gap-1 py-0.5 text-[10px] text-rose-300/70">
                  <ArrowDown className="h-3 w-3" />
                  {drop > 0 ? (
                    <span className="inline-flex items-center gap-1">
                      <TrendingDown className="h-3 w-3" />
                      {drop.toFixed(1)}% drop ({prev - value})
                    </span>
                  ) : (
                    <span className="text-emerald-300/60">no drop</span>
                  )}
                </div>
              )}
              <div
                className={`relative overflow-hidden rounded-lg border bg-gradient-to-r ${accent} p-3`}
              >
                <div
                  className="absolute inset-y-0 left-0 bg-white/5"
                  style={{ width: `${pctOfTop}%` }}
                  aria-hidden
                />
                <div className="relative flex items-center justify-between">
                  <div>
                    <p className="text-xs font-semibold">{s.label}</p>
                    <p className="text-[10px] opacity-60">{s.sub}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-display text-lg font-bold tabular-nums">{value}</p>
                    <p className="text-[10px] opacity-60">{pctOfTop.toFixed(1)}%</p>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
