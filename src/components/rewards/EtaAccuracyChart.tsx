import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { TrendingUp } from "lucide-react";
import { getEtaAccuracy } from "@/lib/eta-accuracy.functions";

function fmtShort(iso: string) {
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

/**
 * Predicted vs actual unlock dates over time. Each bar is a resolved
 * prediction; the bar height is the prediction error in days (negative =
 * unlocked earlier than predicted). Pending predictions render as a faint
 * marker so users see what's still being tracked.
 */
export function EtaAccuracyChart() {
  const fn = useServerFn(getEtaAccuracy);
  const { data, isLoading } = useQuery({
    queryKey: ["eta", "accuracy"],
    queryFn: () => fn({}),
    staleTime: 60_000,
  });

  const points = data?.points ?? [];
  const resolved = points.filter((p) => p.actualUnlockDate && p.accuracyDays != null);
  const pending = points.filter((p) => !p.actualUnlockDate);

  const chartData = resolved.map((p) => ({
    label: fmtShort(p.predictedUnlockDate),
    error: p.accuracyDays!,
    level: p.rewardLevel,
    predicted: p.predictedUnlockDate,
    actual: p.actualUnlockDate!,
  }));

  const meanAbs =
    chartData.length > 0
      ? chartData.reduce((a, p) => a + Math.abs(p.error), 0) / chartData.length
      : null;

  return (
    <section className="mt-8 rounded-3xl border border-border bg-card/60 p-5 backdrop-blur-xl">
      <header className="flex items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-display text-lg font-bold text-pearl">
            <TrendingUp className="h-4 w-4 text-emerald-glow" /> Prediction accuracy
          </h2>
          <p className="mt-1 text-[12px] text-mist">
            How close each ETA was to the day you actually unlocked.
          </p>
        </div>
        {meanAbs != null && (
          <div className="rounded-full border border-gold/40 bg-gold/10 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-gold">
            avg ±{meanAbs.toFixed(1)}d
          </div>
        )}
      </header>

      {isLoading ? (
        <div className="mt-4 h-48 animate-pulse rounded-2xl border border-border bg-card/40" />
      ) : chartData.length === 0 ? (
        <div className="mt-4 rounded-2xl border border-dashed border-border/60 bg-onyx/30 px-4 py-8 text-center text-[12px] text-mist">
          No resolved unlocks yet. As you reach reward tiers we'll chart how
          close each ETA was — bars below zero mean you arrived early.
          {pending.length > 0 && (
            <p className="mt-2 text-[11px] text-mist/70">
              {pending.length} prediction{pending.length === 1 ? "" : "s"} in flight.
            </p>
          )}
        </div>
      ) : (
        <div className="mt-4 h-56 w-full">
          <ResponsiveContainer>
            <BarChart data={chartData} margin={{ top: 8, right: 8, left: -12, bottom: 4 }}>
              <CartesianGrid strokeDasharray="2 4" stroke="hsl(var(--border))" opacity={0.4} />
              <XAxis dataKey="label" tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} tickLine={false} axisLine={false} />
              <YAxis
                tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
                tickLine={false}
                axisLine={false}
                width={40}
                label={{ value: "days off", angle: -90, position: "insideLeft", style: { fontSize: 9, fill: "hsl(var(--muted-foreground))" } }}
              />
              <Tooltip
                cursor={{ fill: "hsl(var(--muted) / 0.2)" }}
                contentStyle={{
                  background: "hsl(var(--background))",
                  border: "1px solid hsl(var(--border))",
                  borderRadius: 12,
                  fontSize: 11,
                }}
                formatter={(v: number) => [
                  `${v > 0 ? "+" : ""}${v}d`,
                  "Off by",
                ]}
                labelFormatter={(_l, payload) => {
                  const p = payload?.[0]?.payload as any;
                  if (!p) return "";
                  return `Lv ${p.level} · predicted ${fmtShort(p.predicted)} · actual ${fmtShort(p.actual)}`;
                }}
              />
              <Bar dataKey="error" radius={[6, 6, 0, 0]}>
                {chartData.map((p, i) => (
                  <Cell
                    key={i}
                    fill={
                      Math.abs(p.error) <= 1
                        ? "var(--emerald-glow)"
                        : Math.abs(p.error) <= 3
                          ? "var(--gold-soft)"
                          : "hsl(var(--destructive))"
                    }
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}

      <p className="mt-3 text-[10px] uppercase tracking-[0.18em] text-mist/60">
        green ≤ 1d · gold ≤ 3d · red &gt; 3d off
      </p>
    </section>
  );
}
