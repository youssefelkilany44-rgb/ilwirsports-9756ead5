import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { motion, useReducedMotion } from "framer-motion";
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
import { TrendingUp, Activity, Target, Zap } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { getEtaAccuracy } from "@/lib/eta-accuracy.functions";
import { cn } from "@/lib/utils";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

function fmtShort(iso: string) {
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

/**
 * ETA Intelligence — premium predicted-vs-actual unlock card with a
 * graceful onboarding state for new users (and any transient server
 * errors). Never renders an empty dark box.
 */
export function EtaAccuracyChart() {
  const reduced = useReducedMotion();
  const { user } = useAuth();
  const fn = useServerFn(getEtaAccuracy);
  const { data, isLoading, isError } = useQuery({
    queryKey: ["eta", "accuracy", user?.id ?? null],
    enabled: !!user,
    // Auth-gated server fn: signed-out / expired sessions throw a raw
    // `Response` (401). Swallow it so it never escapes as an unhandled
    // "[object Response]" runtime error — the chart shows its onboarding
    // state instead.
    queryFn: async () => {
      try {
        return await fn({});
      } catch {
        return null;
      }
    },
    staleTime: 60_000,
    retry: false,
    throwOnError: false,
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

  // Confidence: tighter average error → higher %. Capped between 30% and 99%.
  const confidence =
    meanAbs == null ? null : Math.max(30, Math.min(99, Math.round(100 - meanAbs * 12)));

  // Recent trend: are the last 3 predictions more accurate than the first 3?
  const trend = (() => {
    if (chartData.length < 4) return null;
    const head = chartData.slice(0, 3).reduce((a, p) => a + Math.abs(p.error), 0) / 3;
    const tail = chartData.slice(-3).reduce((a, p) => a + Math.abs(p.error), 0) / 3;
    if (Math.abs(head - tail) < 0.3) return { dir: "flat" as const, delta: 0 };
    return tail < head
      ? { dir: "up" as const, delta: +(head - tail).toFixed(1) }
      : { dir: "down" as const, delta: +(tail - head).toFixed(1) };
  })();

  const hasData = chartData.length > 0;
  const showOnboarding = !isLoading && (isError || !hasData);

  return (
    <motion.section
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
      className="relative mt-8 overflow-hidden rounded-3xl border border-border bg-card/70 p-5 backdrop-blur-2xl shadow-depth-2"
    >
      {/* Ambient emerald/gold aura — purely decorative, GPU-friendly. */}
      <div
        aria-hidden
        className="pointer-events-none absolute -top-24 right-[-40px] h-64 w-64 rounded-full opacity-25 blur-3xl"
        style={{
          background: "radial-gradient(closest-side, var(--emerald-glow), transparent 70%)",
        }}
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -bottom-24 left-[-40px] h-64 w-64 rounded-full opacity-20 blur-3xl"
        style={{ background: "radial-gradient(closest-side, var(--gold), transparent 70%)" }}
      />

      <header className="relative flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] uppercase tracking-[0.3em] text-mist">ETA Intelligence</p>
          <h2 className="mt-1 flex items-center gap-2 font-display text-lg font-bold text-pearl">
            <TrendingUp className="h-4 w-4 text-emerald-glow" /> Prediction accuracy
          </h2>
          <p className="mt-1 text-[12px] text-mist">
            How closely your AI reward engine forecasts each unlock.
          </p>
        </div>
        {confidence != null && (
          <div className="shrink-0 rounded-2xl border border-emerald-core/30 bg-emerald-core/10 px-3 py-2 text-right">
            <p className="text-[9px] uppercase tracking-[0.22em] text-emerald-glow">Confidence</p>
            <p className="font-display text-lg font-bold text-pearl tabular-nums leading-none">
              {confidence}%
            </p>
          </div>
        )}
      </header>

      {/* Mini stat row — only when we have data. */}
      {hasData && (
        <div className="relative mt-4 grid grid-cols-3 gap-2">
          <Stat
            icon={<Target className="h-3.5 w-3.5" />}
            label="Avg drift"
            value={meanAbs != null ? `±${meanAbs.toFixed(1)}d` : "—"}
            tone="gold"
          />
          <Stat
            icon={<Activity className="h-3.5 w-3.5" />}
            label="Resolved"
            value={`${chartData.length}`}
            tone="emerald"
          />
          <Stat
            icon={<Zap className="h-3.5 w-3.5" />}
            label="Trend"
            value={
              trend == null
                ? "—"
                : trend.dir === "up"
                  ? `↑ tighter`
                  : trend.dir === "down"
                    ? `↓ wider`
                    : "steady"
            }
            tone={trend?.dir === "up" ? "emerald" : trend?.dir === "down" ? "destructive" : "muted"}
          />
        </div>
      )}

      {isLoading ? (
        <div className="relative mt-5 h-52 overflow-hidden rounded-2xl border border-border/60 bg-card/40">
          <div
            className="absolute inset-0 animate-pulse"
            style={{
              background:
                "linear-gradient(110deg, transparent 30%, color-mix(in oklab, var(--emerald-glow) 10%, transparent) 50%, transparent 70%)",
            }}
          />
        </div>
      ) : showOnboarding ? (
        <OnboardingPanel pending={pending.length} errored={isError} reduced={!!reduced} />
      ) : (
        <div className="relative mt-5 h-56 w-full">
          <ResponsiveContainer>
            <BarChart data={chartData} margin={{ top: 8, right: 8, left: -12, bottom: 4 }}>
              <defs>
                <linearGradient id="etaBarEmerald" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--emerald-glow)" stopOpacity={1} />
                  <stop offset="100%" stopColor="var(--emerald-core)" stopOpacity={0.7} />
                </linearGradient>
                <linearGradient id="etaBarGold" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--gold)" stopOpacity={1} />
                  <stop offset="100%" stopColor="var(--gold-soft)" stopOpacity={0.7} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="2 4" stroke="hsl(var(--border))" opacity={0.4} />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
                tickLine={false}
                axisLine={false}
              />
              <YAxis
                tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
                tickLine={false}
                axisLine={false}
                width={40}
                label={{
                  value: "days off",
                  angle: -90,
                  position: "insideLeft",
                  style: { fontSize: 9, fill: "hsl(var(--muted-foreground))" },
                }}
              />
              <Tooltip
                cursor={{ fill: "hsl(var(--muted) / 0.2)" }}
                contentStyle={{
                  background: "hsl(var(--background))",
                  border: "1px solid hsl(var(--border))",
                  borderRadius: 12,
                  fontSize: 11,
                }}
                formatter={(v: number) => [`${v > 0 ? "+" : ""}${v}d`, "Off by"]}
                labelFormatter={(_l, payload) => {
                  const p = payload?.[0]?.payload as any;
                  if (!p) return "";
                  return `Lv ${p.level} · predicted ${fmtShort(p.predicted)} · actual ${fmtShort(p.actual)}`;
                }}
              />
              <Bar dataKey="error" radius={[6, 6, 0, 0]} isAnimationActive={!reduced}>
                {chartData.map((p, i) => (
                  <Cell
                    key={i}
                    fill={
                      Math.abs(p.error) <= 1
                        ? "url(#etaBarEmerald)"
                        : Math.abs(p.error) <= 3
                          ? "url(#etaBarGold)"
                          : "hsl(var(--destructive))"
                    }
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}

      <p className="relative mt-3 text-[10px] uppercase tracking-[0.18em] text-mist">
        green ≤ 1d · gold ≤ 3d · red &gt; 3d off
      </p>
    </motion.section>
  );
}

function Stat({
  icon,
  label,
  value,
  tone,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  tone: "emerald" | "gold" | "destructive" | "muted";
}) {
  const toneCls =
    tone === "emerald"
      ? "border-emerald-core/30 text-emerald-glow"
      : tone === "gold"
        ? "border-gold/30 text-gold"
        : tone === "destructive"
          ? "border-destructive/40 text-destructive"
          : "border-border text-mist";
  return (
    <div
      className={cn("flex flex-col gap-1 rounded-2xl border bg-background/40 px-3 py-2", toneCls)}
    >
      <span className="flex items-center gap-1 text-[9px] uppercase tracking-[0.18em] opacity-80">
        {icon} {label}
      </span>
      <span className="font-display text-sm font-bold text-pearl tabular-nums">{value}</span>
    </div>
  );
}

function OnboardingPanel({
  pending,
  errored,
  reduced,
}: {
  pending: number;
  errored: boolean;
  reduced: boolean;
}) {
  return (
    <div className="relative mt-5 overflow-hidden rounded-2xl border border-border/60 bg-gradient-to-br from-card/80 to-background/60 px-5 py-7 text-center">
      {/* Glowing orb illustration */}
      <div className="relative mx-auto mb-4 h-16 w-16">
        <div
          aria-hidden
          className="absolute inset-0 rounded-full opacity-70"
          style={{
            background: "radial-gradient(closest-side, var(--emerald-glow), transparent 70%)",
          }}
        />
        <div className="absolute inset-2 grid place-items-center rounded-full border border-emerald-core/40 bg-card/80 backdrop-blur">
          <DiamondIcon className="h-6 w-6 text-emerald-glow" />
        </div>
      </div>

      <p className="font-display text-sm font-bold text-pearl">
        {errored
          ? "Reconnecting your reward engine…"
          : "Your AI reward engine is learning your rhythm."}
      </p>
      <p className="mx-auto mt-1 max-w-[26ch] text-[12px] leading-relaxed text-mist">
        {errored
          ? "We'll show prediction insights as soon as the signal returns."
          : "Play sessions. Build consistency. Unlock precision."}
      </p>

      {pending > 0 && !errored && (
        <div className="mx-auto mt-4 inline-flex items-center gap-1.5 rounded-full border border-gold/30 bg-gold/10 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-gold">
          <Activity className="h-3 w-3" /> {pending} prediction{pending === 1 ? "" : "s"} in flight
        </div>
      )}
    </div>
  );
}
