import { useMemo, useState } from "react";
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CalendarDays, Flame } from "lucide-react";
import { useMotionPreference } from "@/hooks/use-motion-preference";
import { hapticSelection } from "@/lib/haptics";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";

export interface ConsistencyDayRow {
  date: string;
  count: number;
  hasLog?: boolean;
}

interface DeenConsistencyStatsProps {
  streak: number;
  weekly: ConsistencyDayRow[];
  monthly?: ConsistencyDayRow[];
}

function formatShortDate(iso: string, localeTag: string): string {
  const parts = iso.split("-");
  if (parts.length !== 3) return iso;
  const d = new Date(`${iso}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(localeTag, { month: "short", day: "numeric", timeZone: "UTC" });
}

/**
 * DEEN-05 — Consistency Stats powered by Recharts.
 * Displays private weekly & monthly saved daily prayer counts in the user's
 * local timezone, distinguishes recorded logs from unlogged days, and never
 * frames logged activity as a religious-merit score.
 */
export function DeenConsistencyStats({ streak, weekly, monthly }: DeenConsistencyStatsProps) {
  const { t, locale } = useI18n();
  const [range, setRange] = useState<"weekly" | "monthly">("weekly");
  const { reduced } = useMotionPreference();

  const rows = useMemo(() => {
    const src = range === "monthly" && monthly && monthly.length > 0 ? monthly : weekly;
    return src.map((r) => {
      const saved = r.hasLog ?? r.count > 0;
      return {
        ...r,
        saved,
        label: formatShortDate(r.date, locale),
        displayCount: saved ? r.count : 0,
      };
    });
  }, [range, weekly, monthly]);

  const savedDays = rows.filter((r) => r.saved).length;
  const unloggedDays = rows.length - savedDays;
  const fullFiveDays = rows.filter((r) => r.count >= 5).length;
  const rangeLabel =
    rows.length > 0 ? `${rows[0].label} – ${rows[rows.length - 1].label}` : "No dates yet";

  return (
    <section
      aria-labelledby="deen-consistency-heading"
      data-testid="deen-consistency-stats"
      className="rounded-2xl border border-border bg-card/85 p-4 shadow-sm backdrop-blur-sm sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold tracking-wider text-emerald-ink uppercase">
            {t("deen.privateLog")}
          </p>
          <h2 id="deen-consistency-heading" className="font-display text-lg font-bold text-pearl">
            {t("deen.consistencyStats")}
          </h2>
          <p className="mt-0.5 inline-flex items-center gap-1.5 text-xs text-mist">
            <CalendarDays className="h-3.5 w-3.5" aria-hidden />
            {rangeLabel}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex items-center gap-1.5 rounded-xl border border-gold/35 bg-gold/10 px-3 py-1.5 text-xs font-semibold text-pearl">
            <Flame className="h-3.5 w-3.5 text-gold-ink" aria-hidden />
            <span>{streak}d streak</span>
          </div>

          <div
            role="tablist"
            aria-label={t("deen.consistencyRange")}
            className="inline-flex rounded-xl border border-border bg-obsidian/70 p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={range === "weekly"}
              data-testid="consistency-range-weekly"
              onClick={() => {
                hapticSelection();
                setRange("weekly");
              }}
              className={cn(
                "min-h-8 rounded-lg px-2.5 text-xs font-semibold transition",
                range === "weekly" ? "bg-emerald-glow/20 text-pearl" : "text-mist hover:text-pearl",
              )}
            >
              7d
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={range === "monthly"}
              data-testid="consistency-range-monthly"
              onClick={() => {
                hapticSelection();
                setRange("monthly");
              }}
              className={cn(
                "min-h-8 rounded-lg px-2.5 text-xs font-semibold transition",
                range === "monthly" ? "bg-emerald-glow/20 text-pearl" : "text-mist hover:text-pearl",
              )}
            >
              30d
            </button>
          </div>
        </div>
      </div>

      <p className="sr-only">
        {`Showing ${rows.length} local days (${rangeLabel}): ${savedDays} days with saved logs, ${fullFiveDays} days with all 5 daily prayers logged, and ${unloggedDays} days with no log recorded.`}
      </p>

      <div className="mt-4 h-44 w-full" aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} margin={{ top: 6, right: 6, left: -24, bottom: 0 }}>
            <XAxis
              dataKey="label"
              tick={{ fontSize: 10, fill: "var(--mist)" }}
              interval={range === "monthly" ? 4 : 0}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              domain={[0, 5]}
              ticks={[0, 1, 2, 3, 4, 5]}
              tick={{ fontSize: 10, fill: "var(--mist)" }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              cursor={{ fill: "color-mix(in oklab, var(--border) 25%, transparent)" }}
              contentStyle={{
                backgroundColor: "var(--card)",
                borderColor: "var(--border)",
                borderRadius: "12px",
                fontSize: "12px",
                color: "var(--pearl)",
              }}
              formatter={(value: unknown, _name: unknown, item: any) => {
                if (!item?.payload?.saved) return ["No log recorded", "Status"];
                return [`${value} / 5 logged`, "Daily log"];
              }}
            />
            <Bar
              dataKey="displayCount"
              radius={[6, 6, 0, 0]}
              isAnimationActive={!reduced}
              animationDuration={420}
            >
              {rows.map((entry) => (
                <Cell
                  key={entry.date}
                  fill={
                    !entry.saved
                      ? "color-mix(in oklab, var(--border) 40%, transparent)"
                      : entry.count >= 5
                        ? "var(--gold)"
                        : "var(--emerald-glow)"
                  }
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3 text-[11px] text-mist">
        <div className="flex flex-wrap items-center gap-3">
          <span>
            <strong className="text-pearl">{savedDays}</strong> logged{" "}
            {savedDays === 1 ? "day" : "days"}
          </span>
          <span>
            <strong className="text-pearl">{unloggedDays}</strong> unlogged
          </span>
          <span>
            <strong className="text-pearl">{fullFiveDays}</strong> full 5/5
          </span>
        </div>
        <span>Personal habit log only — never a measure of spiritual worth.</span>
      </div>
    </section>
  );
}
