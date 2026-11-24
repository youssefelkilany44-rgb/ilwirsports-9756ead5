import { createFileRoute } from "@tanstack/react-router";
import { AdminTabGuide } from "@/components/admin/AdminTabGuide";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import {
  Loader2,
  Image as ImageIcon,
  MoveRight,
  Activity,
  RefreshCw,
  type LucideIcon,
} from "lucide-react";

/**
 * Admin perf dashboard.
 *
 * Reads the three perf events emitted by `src/lib/perf.ts`
 *   - perf.image_load   (per surface)
 *   - perf.scroll_fps   (per surface)
 *   - perf.tab_switch_tti (versioned route-to-frame or legacy route-effect timing)
 *
 * Aggregates p50 / p95 / count and renders simple bar charts so we can
 * compare release-over-release without reaching for a separate analytics
 * tool. Range selector lets ops pick a window (1h / 24h / 7d).
 */

export const Route = createFileRoute("/admin/perf")({
  head: () => ({
    meta: [{ title: "Performance · ILWIR Admin" }, { name: "robots", content: "noindex,nofollow" }],
  }),
  component: AdminPerfPage,
});

type Row = { name: string; props: Record<string, unknown> | null; created_at: string };

const RANGES = [
  { id: "1h", label: "Last hour", hours: 1 },
  { id: "24h", label: "Last 24 hours", hours: 24 },
  { id: "7d", label: "Last 7 days", hours: 24 * 7 },
] as const;

function quantile(sorted: number[], q: number) {
  if (!sorted.length) return 0;
  const i = Math.min(sorted.length - 1, Math.floor(q * (sorted.length - 1)));
  return sorted[i];
}

function aggregate(values: number[]) {
  if (!values.length) return { count: 0, p50: 0, p95: 0, avg: 0, min: 0, max: 0 };
  const sorted = [...values].sort((a, b) => a - b);
  const sum = sorted.reduce((a, b) => a + b, 0);
  return {
    count: sorted.length,
    p50: Math.round(quantile(sorted, 0.5)),
    p95: Math.round(quantile(sorted, 0.95)),
    avg: Math.round(sum / sorted.length),
    min: sorted[0],
    max: sorted[sorted.length - 1],
  };
}

function AdminPerfPage() {
  const [range, setRange] = useState<(typeof RANGES)[number]["id"]>("24h");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function load() {
    setLoading(true);
    setErr(null);
    const hours = RANGES.find((r) => r.id === range)!.hours;
    const since = new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();
    const { data, error } = await supabase
      .from("analytics_events")
      .select("name, props, created_at")
      .in("name", ["perf.image_load", "perf.scroll_fps", "perf.tab_switch_tti"])
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(10000);
    if (error) setErr(error.message);
    else setRows((data ?? []) as Row[]);
    setLoading(false);
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range]);

  const buckets = useMemo(() => {
    const image = new Map<string, number[]>();
    const imageCacheHits = new Map<string, number>();
    const imageFormats = new Map<string, Map<string, number>>();
    const fps = new Map<string, { avg: number[]; min: number[]; ratio: number[] }>();
    const tab = new Map<string, number[]>();

    for (const r of rows ?? []) {
      const p = r.props ?? {};
      if (r.name === "perf.image_load") {
        const surface = String(p.surface ?? "unknown");
        if (!image.has(surface)) image.set(surface, []);
        if (typeof p.ms === "number") image.get(surface)!.push(p.ms);
        if (p.cached) imageCacheHits.set(surface, (imageCacheHits.get(surface) ?? 0) + 1);
        const f = String(p.format ?? "origin");
        if (!imageFormats.has(surface)) imageFormats.set(surface, new Map());
        imageFormats.get(surface)!.set(f, (imageFormats.get(surface)!.get(f) ?? 0) + 1);
      } else if (r.name === "perf.scroll_fps") {
        const surface = String(p.surface ?? "unknown");
        if (!fps.has(surface)) fps.set(surface, { avg: [], min: [], ratio: [] });
        const b = fps.get(surface)!;
        if (typeof p.avg_fps === "number") b.avg.push(p.avg_fps);
        if (typeof p.min_fps === "number") b.min.push(p.min_fps);
        if (typeof p.virt_ratio === "number") b.ratio.push(p.virt_ratio);
      } else if (r.name === "perf.tab_switch_tti") {
        const measurement =
          p.measurement === "route_to_next_frame" && p.measurement_version === 2
            ? "Next frame"
            : "Legacy route effect";
        const key = `${p.from ?? "?"} → ${p.to ?? "?"} · ${measurement}`;
        if (!tab.has(key)) tab.set(key, []);
        if (typeof p.ms === "number") tab.get(key)!.push(p.ms);
      }
    }

    const imageRows = Array.from(image.entries())
      .map(([surface, values]) => {
        const a = aggregate(values);
        const formats = imageFormats.get(surface);
        const fmtSummary = formats
          ? Array.from(formats.entries())
              .sort((x, y) => y[1] - x[1])
              .map(([f, n]) => `${f} ${Math.round((n / a.count) * 100)}%`)
              .join(" · ")
          : "";
        return {
          surface,
          ...a,
          cacheRate: a.count ? (imageCacheHits.get(surface) ?? 0) / a.count : 0,
          formats: fmtSummary,
        };
      })
      .sort((a, b) => b.p95 - a.p95);

    const fpsRows = Array.from(fps.entries())
      .map(([surface, b]) => ({
        surface,
        avgFps: aggregate(b.avg),
        minFps: aggregate(b.min),
        virtRatio: b.ratio.length
          ? Number((b.ratio.reduce((s, x) => s + x, 0) / b.ratio.length).toFixed(2))
          : null,
      }))
      .sort((a, b) => a.minFps.p50 - b.minFps.p50);

    const tabRows = Array.from(tab.entries())
      .map(([route, values]) => ({ route, ...aggregate(values) }))
      .sort((a, b) => b.p95 - a.p95);

    return { imageRows, fpsRows, tabRows };
  }, [rows]);

  return (
    <div className="p-6 space-y-8">
      <AdminTabGuide
        title="Performance — real-user page speed"
        storageKey="perf"
        summary="Real-device numbers emitted by the app itself: image decode time, scroll frame-rate, and tab navigation timing. Compare release-over-release to catch regressions before users complain."
        bullets={[
          "p50 = typical user, p95 = worst 5% (the ones who churn).",
          "Red flags: image p95 > 1500ms, scroll min-fps < 45, tab-switch p95 > 800ms.",
          "Pick 1h during an active release, 7d for trend baselines.",
        ]}
      />
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-foreground">Performance</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Real-user image, scroll and tab-switch metrics. Compare release-over-release.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex overflow-hidden rounded-lg border border-border bg-card">
            {RANGES.map((r) => (
              <button
                key={r.id}
                onClick={() => setRange(r.id)}
                className={
                  "px-3 py-1.5 text-xs font-medium transition " +
                  (range === r.id
                    ? "bg-emerald-500/15 text-foreground"
                    : "text-muted-foreground hover:text-foreground")
                }
              >
                {r.label}
              </button>
            ))}
          </div>
          <button
            onClick={load}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs text-foreground hover:bg-emerald-500/10 disabled:opacity-50"
          >
            <RefreshCw className={loading ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"} />
            Refresh
          </button>
        </div>
      </header>

      {err && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-950/30 p-3 text-sm text-rose-200">
          {err}
        </div>
      )}

      {!rows ? (
        <div className="flex items-center gap-2 text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading metrics…
        </div>
      ) : (
        <>
          <Section
            icon={ImageIcon}
            title="Image load (perf.image_load)"
            subtitle="Decode time per image, by surface. Lower is better. Cache % shows browser-cached hits."
          >
            <BarTable
              empty="No image_load events in this range."
              rows={buckets.imageRows}
              columns={[
                { key: "surface", label: "Surface", className: "text-foreground" },
                { key: "count", label: "n", numeric: true },
                {
                  key: "p50",
                  label: "p50 ms",
                  numeric: true,
                  bar: { max: maxOf(buckets.imageRows, "p95") },
                },
                {
                  key: "p95",
                  label: "p95 ms",
                  numeric: true,
                  bar: { max: maxOf(buckets.imageRows, "p95"), color: "amber" },
                },
                {
                  key: "cacheRate",
                  label: "Cache",
                  numeric: true,
                  format: (v) => `${Math.round(Number(v) * 100)}%`,
                },
                {
                  key: "formats",
                  label: "Format mix",
                  className: "text-muted-foreground text-[11px]",
                },
              ]}
            />
          </Section>

          <Section
            icon={Activity}
            title="Scroll FPS (perf.scroll_fps)"
            subtitle="Frame rate during scroll, by surface. Higher is better. virt_ratio = rendered rows ÷ total rows."
          >
            <BarTable
              empty="No scroll_fps events in this range."
              rows={buckets.fpsRows.map((r) => ({
                surface: r.surface,
                count: r.avgFps.count,
                avgP50: r.avgFps.p50,
                minP50: r.minFps.p50,
                minP05: r.minFps.min,
                virtRatio: r.virtRatio ?? "—",
              }))}
              columns={[
                { key: "surface", label: "Surface", className: "text-foreground" },
                { key: "count", label: "n", numeric: true },
                {
                  key: "avgP50",
                  label: "avg fps p50",
                  numeric: true,
                  bar: { max: 60, color: "emerald" },
                },
                {
                  key: "minP50",
                  label: "min fps p50",
                  numeric: true,
                  bar: { max: 60, color: "amber" },
                },
                { key: "minP05", label: "worst min", numeric: true },
                { key: "virtRatio", label: "virt ratio", numeric: true },
              ]}
            />
          </Section>

          <Section
            icon={MoveRight}
            title="Tab navigation timing"
            subtitle="Click to the next animation frame after route commit; the callback precedes paint. Legacy route-effect samples are grouped separately. These are not TTI or Core Web Vitals."
          >
            <BarTable
              empty="No tab_switch_tti events in this range."
              rows={buckets.tabRows}
              columns={[
                { key: "route", label: "Route", className: "text-foreground" },
                { key: "count", label: "n", numeric: true },
                {
                  key: "p50",
                  label: "p50 ms",
                  numeric: true,
                  bar: { max: maxOf(buckets.tabRows, "p95") },
                },
                {
                  key: "p95",
                  label: "p95 ms",
                  numeric: true,
                  bar: { max: maxOf(buckets.tabRows, "p95"), color: "amber" },
                },
                { key: "max", label: "max", numeric: true },
              ]}
            />
          </Section>
        </>
      )}
    </div>
  );
}

function maxOf<T extends Record<string, unknown>>(rows: T[], key: string) {
  return Math.max(1, ...rows.map((r) => Number(r[key]) || 0));
}

function Section({
  icon: Icon,
  title,
  subtitle,
  children,
}: {
  icon: LucideIcon;
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <section>
      <div className="mb-3 flex items-center gap-2">
        <Icon className="h-4 w-4 text-emerald-300/80" />
        <h2 className="font-display text-base font-semibold text-foreground">{title}</h2>
      </div>
      <p className="mb-3 text-xs text-muted-foreground">{subtitle}</p>
      {children}
    </section>
  );
}

type Column = {
  key: string;
  label: string;
  numeric?: boolean;
  className?: string;
  format?: (v: unknown) => string;
  bar?: { max: number; color?: "emerald" | "amber" };
};

function BarTable({
  rows,
  columns,
  empty,
}: {
  rows: Record<string, unknown>[];
  columns: Column[];
  empty: string;
}) {
  if (!rows.length) {
    return (
      <div className="rounded-xl border border-border bg-card p-4 text-center text-sm text-muted-foreground">
        {empty}
      </div>
    );
  }
  return (
    <div
      data-admin-scroll-region
      role="region"
      aria-label="Performance data table"
      tabIndex={0}
      className="w-full overflow-x-auto rounded-xl border border-border bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
    >
      <table className="min-w-max text-sm">
        <thead className="bg-card text-muted-foreground">
          <tr>
            {columns.map((c) => (
              <th
                key={c.key}
                className={"px-3 py-2 font-medium " + (c.numeric ? "text-right" : "text-left")}
              >
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i} className="border-t border-border">
              {columns.map((c) => {
                const raw = row[c.key];
                const display = c.format ? c.format(raw) : String(raw ?? "—");
                if (c.bar && typeof raw === "number") {
                  const pct = Math.min(100, (raw / Math.max(1, c.bar.max)) * 100);
                  const color = c.bar.color === "amber" ? "bg-amber-400/80" : "bg-emerald-400";
                  return (
                    <td key={c.key} className="px-3 py-2 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <span className="text-foreground">{display}</span>
                        <div className="h-1.5 w-16 overflow-hidden rounded-full bg-emerald-950/60">
                          <div className={`h-full ${color}`} style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    </td>
                  );
                }
                return (
                  <td
                    key={c.key}
                    className={
                      "px-3 py-2 " +
                      (c.numeric ? "text-right text-foreground " : "") +
                      (c.className ?? "")
                    }
                  >
                    {display}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
