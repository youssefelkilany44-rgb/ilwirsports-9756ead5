import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Brain, RefreshCw, AlertCircle, TrendingUp, TrendingDown, Heart, PackageX, ExternalLink, Download, Copy, FileText, Eye, Loader2, X } from "lucide-react";
import { getStoreBrainInsights } from "@/lib/store-brain.functions";
import { copyTextWithFallback } from "@/lib/clipboard";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

export const Route = createFileRoute("/admin/store/brain")({ component: StoreBrainPanel });

function money(cents: number, currency: string) {
  return `${(cents / 100).toFixed(2)} ${currency}`;
}
function pct(v: number | null, digits = 1) {
  if (v === null || Number.isNaN(v)) return "—";
  return `${(v * 100).toFixed(digits)}%`;
}

const WEEK_OPTIONS = [
  { value: 0, label: "This week" },
  { value: 1, label: "1 week ago" },
  { value: 2, label: "2 weeks ago" },
  { value: 3, label: "3 weeks ago" },
];

function StoreBrainPanel() {
  const fn = useServerFn(getStoreBrainInsights);
  const qc = useQueryClient();
  const [weeksAgo, setWeeksAgo] = useState(0);
  const [exporting, setExporting] = useState<null | "json" | "pdf">(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const { data: fetchedData, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ["store-brain-insights", weeksAgo],
    queryFn: () => fn({ data: { weeksAgo } }),
    staleTime: 60_000,
  });
  // A failed refetch may retain cached data; never present it as live/complete.
  const data = error ? undefined : fetchedData;

  async function regenerate() {
    try {
      await qc.invalidateQueries({ queryKey: ["store-brain-insights", weeksAgo] });
      const res = await refetch();
      if (res.error) throw res.error;
      toast.success("Store Brain refreshed");
    } catch (e: any) {
      toast.error("Couldn't refresh Store Brain", { description: e?.message ?? String(e) });
    }
  }

  const weekLabel = WEEK_OPTIONS.find((w) => w.value === weeksAgo)?.label ?? `week -${weeksAgo}`;

  function buildSummaryText() {
    if (!data) return "";
    const k = data.kpi;
    const lines = [
      `Store Brain — ${weekLabel}`,
      `Generated: ${new Date(data.generatedAt).toLocaleString()}`,
      `Window: ${(data as any).windowStart ?? ""} → ${(data as any).windowEnd ?? ""}`,
      "",
      "KPIs (7 days):",
      `  • Product views: ${k.views}`,
      `  • Add to cart: ${k.addToCart}`,
      `  • Orders created (server): ${k.checkoutStarts}`,
      `  • Payment-success events: ${k.paidOrders}`,
      `  • Recorded event value (not reconciled provider-captured revenue): ${money(k.revenueCents, k.currency)}` +
        (data.revenueDeltaPct !== null ? ` (${pct(data.revenueDeltaPct, 0)} vs prev 7d)` : ""),
      `  • Event-value average: ${k.aovCents !== null ? money(k.aovCents, k.currency) : "—"}`,
      `  • Payment events / view events: ${pct(k.conversionRate)}`,
      `  • Payment events / cart-add events: ${pct(k.cartConversion)}`,
      "",
      `Recorded paid-order line value (not net revenue): ${data.topProducts.map((p) => `${p.title} (${p.units}× · ${money(p.revenueCents, k.currency)})`).join("; ") || "none"}`,
      `Products without paid-order lines: ${data.lowPerformers.map((p: any) => p.title).join("; ") || "none"}`,
      `Wishlist demand: ${data.wishlistDemand.map((p) => `${p.title} (${p.saves})`).join("; ") || "none"}`,
      `Local feed generator: ${data.feed.available ? `${data.feed.included} eligible; at least ${data.feed.skipped.length} skipped in sample` : "unavailable"}; provider acceptance unverified`,
      "",
      "Draft experiments:",
      ...data.experiments.flatMap((x, i) => [
        `  ${i + 1}. ${x.title} [${x.risk} risk]`,
        `     Evidence: ${x.evidence.observation} (${x.evidence.source}, ${x.evidence.windowStart} to ${x.evidence.windowEnd})`,
        `     Why: ${x.reason}`,
        `     Action: ${x.proposedAction}`,
        `     Expected: ${x.expectedImpact}`,
        `     Measure: ${x.measurement}`,
        `     Rollback: ${x.rollbackPlan}`,
        `     State: ${x.approvalState}; flag: ${x.featureFlagKey}`,
      ]),
    ];
    return lines.join("\n");
  }

  function buildPayload() {
    if (!data) return null;
    return {
      generatedAt: data.generatedAt,
      window: {
        label: weekLabel,
        weeksAgo,
        start: (data as any).windowStart,
        end: (data as any).windowEnd,
      },
      kpi: data.kpi,
      finance: data.finance,
      revenueDeltaPct: data.revenueDeltaPct,
      topProducts: data.topProducts,
      lowPerformers: data.lowPerformers,
      wishlistDemand: data.wishlistDemand,
      feed: data.feed,
      experiments: data.experiments,
      dataSources: data.dataSources,
    };
  }

  function download(filename: string, blob: Blob) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  async function exportJson() {
    const payload = buildPayload();
    if (!payload) return;
    setExporting("json");
    try {
      const slug = weekLabel.replace(/\s+/g, "-").toLowerCase();
      download(
        `store-brain-${slug}-${new Date().toISOString().slice(0, 10)}.json`,
        new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }),
      );
      toast.success(`Exported JSON for ${weekLabel}`);
    } catch (e: any) {
      toast.error("Couldn't export JSON", { description: e?.message ?? String(e) });
    } finally {
      setExporting(null);
    }
  }

  async function exportPdf() {
    if (!data) return;
    setExporting("pdf");
    let jsPDF: any;
    let autoTable: any;
    try {
      const [pdfMod, autoTableMod] = await Promise.all([
        import("jspdf"),
        import("jspdf-autotable"),
      ]);
      jsPDF = (pdfMod as any).default ?? (pdfMod as any).jsPDF;
      autoTable = (autoTableMod as any).default ?? autoTableMod;
      if (!jsPDF) throw new Error("jsPDF module failed to load");
    } catch (e: any) {
      toast.error("Couldn't load PDF library", { description: e?.message ?? String(e) });
      setExporting(null);
      return;
    }
    try {
      const doc = new jsPDF({ unit: "pt", format: "a4" });
      doc.setFontSize(16);
      doc.text(`Store Brain — ${weekLabel}`, 40, 40);
      doc.setFontSize(10);
      doc.text(`Generated: ${new Date(data.generatedAt).toLocaleString()}`, 40, 58);
      const k = data.kpi;
      autoTable(doc, {
        startY: 80,
        head: [["Metric", "Value"]],
        body: [
          ["Product views", String(k.views)],
          ["Add to cart", String(k.addToCart)],
          ["Orders created (server)", String(k.checkoutStarts)],
          ["Payment-success events", String(k.paidOrders)],
          [
            "Recorded event value; not provider capture",
            money(k.revenueCents, k.currency) +
              (data.revenueDeltaPct !== null ? ` (${pct(data.revenueDeltaPct, 0)} vs prev)` : ""),
          ],
          ["Event-value average", k.aovCents !== null ? money(k.aovCents, k.currency) : "—"],
          ["Payment events / view events", pct(k.conversionRate)],
          ["Payment events / cart-add events", pct(k.cartConversion)],
        ],
        styles: { fontSize: 9 },
        headStyles: { fillColor: [30, 30, 30] },
      });
      autoTable(doc, {
        head: [["Draft experiment", "Risk", "Why / Impact / Flag"]],
        body: data.experiments.map((x) => [
          x.title,
          x.risk,
          `Evidence: ${x.evidence.observation} (${x.evidence.source})\nRange: ${x.evidence.windowStart} to ${x.evidence.windowEnd}\nAction: ${x.proposedAction}\nExpected: ${x.expectedImpact}\nMeasure: ${x.measurement}\nRollback: ${x.rollbackPlan}\nState: ${x.approvalState}\nFlag: ${x.featureFlagKey}`,
        ]),
        styles: { fontSize: 9, cellWidth: "wrap" },
        headStyles: { fillColor: [30, 60, 30] },
      });
      const slug = weekLabel.replace(/\s+/g, "-").toLowerCase();
      doc.save(`store-brain-${slug}-${new Date().toISOString().slice(0, 10)}.pdf`);
      toast.success(`Exported PDF for ${weekLabel}`);
    } catch (e: any) {
      toast.error("Couldn't export PDF", { description: e?.message ?? String(e) });
    } finally {
      setExporting(null);
    }
  }

  async function copySummary() {
    const ok = await copyTextWithFallback(buildSummaryText());
    ok ? toast.success("Summary copied") : toast.error("Copy failed");
  }

  async function copyExperiments() {
    if (!data) return;
    const text = data.experiments
      .map(
        (x, i) =>
          `${i + 1}. ${x.title} [${x.risk} risk, ${x.approvalState}]\n   Evidence: ${x.evidence.observation} (${x.evidence.source}, ${x.evidence.windowStart} to ${x.evidence.windowEnd})\n   Action: ${x.proposedAction}\n   Expected: ${x.expectedImpact}\n   Measure: ${x.measurement}\n   Rollback: ${x.rollbackPlan}\n   Flag: ${x.featureFlagKey}`,
      )
      .join("\n\n");
    const ok = await copyTextWithFallback(text);
    ok ? toast.success("Experiments copied") : toast.error("Copy failed");
  }

  async function copyOneExperiment(i: number) {
    if (!data) return;
    const x = data.experiments[i];
    const text = `${x.title} [${x.risk} risk, ${x.approvalState}]\nEvidence: ${x.evidence.observation} (${x.evidence.source}, ${x.evidence.windowStart} to ${x.evidence.windowEnd})\nAction: ${x.proposedAction}\nExpected: ${x.expectedImpact}\nMeasure: ${x.measurement}\nRollback: ${x.rollbackPlan}\nFlag: ${x.featureFlagKey}`;
    const ok = await copyTextWithFallback(text);
    ok ? toast.success("Experiment copied") : toast.error("Copy failed");
  }

  return (
    <div className="mx-4 my-6 md:mx-10 md:my-8 space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Brain className="h-5 w-5 text-emerald-300" />
            <h1 className="font-display text-2xl font-bold text-foreground">Store Brain</h1>
          </div>
          <p className="mt-1 text-sm text-foreground/60">
            Plain-language weekly read of your store from real first-party data. Suggestions are
            drafts only — nothing publishes automatically.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={weeksAgo}
            onChange={(e) => setWeeksAgo(Number(e.target.value))}
            disabled={isFetching}
            className="rounded-full border border-border bg-card px-3 py-2 text-xs text-foreground disabled:opacity-50"
            aria-label="Select week"
          >
            {WEEK_OPTIONS.map((w) => (
              <option key={w.value} value={w.value}>
                {w.label}
              </option>
            ))}
          </select>
          <button
            onClick={() => setPreviewOpen(true)}
            disabled={!data || isFetching}
            className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-4 py-2 text-xs font-semibold text-foreground hover:bg-card disabled:opacity-50"
          >
            <Eye className="h-3.5 w-3.5" />
            Preview
          </button>
          <button
            onClick={exportJson}
            disabled={!data || isFetching || exporting !== null}
            className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-4 py-2 text-xs font-semibold text-foreground hover:bg-card disabled:opacity-50"
          >
            {exporting === "json" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            {exporting === "json" ? "Preparing…" : "Export JSON"}
          </button>
          <button
            onClick={exportPdf}
            disabled={!data || isFetching || exporting !== null}
            className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-4 py-2 text-xs font-semibold text-foreground hover:bg-card disabled:opacity-50"
          >
            {exporting === "pdf" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <FileText className="h-3.5 w-3.5" />
            )}
            {exporting === "pdf" ? "Generating PDF…" : "Export PDF"}
          </button>
          <button
            onClick={copySummary}
            disabled={!data || isFetching}
            className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-4 py-2 text-xs font-semibold text-foreground hover:bg-card disabled:opacity-50"
          >
            <Copy className="h-3.5 w-3.5" />
            Copy summary
          </button>
          <button
            onClick={regenerate}
            disabled={isFetching}
            className="inline-flex items-center gap-2 rounded-full bg-emerald-500 px-4 py-2 text-xs font-semibold text-emerald-950 shadow-[0_0_24px_rgba(52,211,153,0.35)] hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isFetching ? (
              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <DiamondIcon className="h-3.5 w-3.5" />
            )}
            {isFetching ? "Thinking…" : "Generate improvement plan"}
          </button>
        </div>
      </header>

      {error && (
        <div className="rounded-2xl border border-rose-900/50 bg-rose-500/10 p-4 text-sm text-rose-100">
          <div className="mb-1 flex items-center gap-2 font-semibold text-rose-200">
            <AlertCircle className="h-4 w-4" /> We couldn't build the Store Brain for {weekLabel}
          </div>
          <p className="text-rose-200/80">
            This usually clears up in a minute — the store data source was slow or unavailable.
            Nothing was published.
          </p>
          <button
            onClick={regenerate}
            className="mt-3 rounded-full border border-rose-400/40 bg-rose-500/10 px-3 py-1 text-xs font-semibold text-rose-100 hover:bg-rose-500/20"
          >
            Try again
          </button>
        </div>
      )}

      {isLoading && !data && (
        <div className="rounded-2xl border border-border bg-card p-6 text-sm text-foreground/70">
          Reading your store activity for {weekLabel}…
        </div>
      )}

      {!isLoading && !data && !error && (
        <div className="rounded-2xl border border-border bg-card p-6 text-sm text-foreground/70">
          <strong className="text-foreground">Export not available for {weekLabel}.</strong>{" "}
          Generate an improvement plan first — Preview, Copy summary, Export JSON and Export PDF all
          need Store Brain data for the selected week.
        </div>
      )}

      {data && (
        <>
          {data.dataIsLimited && (
            <div className="flex items-start gap-2 rounded-2xl border border-amber-900/40 bg-amber-500/5 p-4 text-sm text-amber-100/90">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <strong>Not enough data for {weekLabel} yet.</strong> We had {data.kpi.views} views,{" "}
                {data.kpi.addToCart} add-to-carts, {data.kpi.checkoutStarts} server-created orders, and{" "}
                {data.kpi.paidOrders} payment-success events in this window. Numbers below are
                directional — the more real activity you accumulate, the sharper this gets. Try a
                more recent week, or come back after more traffic.
              </div>
            </div>
          )}

          <p role="note" className="text-xs text-amber-200/90">Payment values and ratios below come from separate event counts, NOT unique-customer conversion or signed provider-captured revenue. Paid-order product figures are gross item-line sums, not discounted/refunded net revenue. Use the authoritative finance view for settled merchandise revenue.</p>
          <section className="space-y-3">
            <h2 className="text-sm font-semibold">Reconciled order finance · Malaysia calendar week</h2>
            <p className="text-xs text-muted-foreground">Orders created in the selected calendar week; refunds as recorded at this read. This is net captured order value, not merchandise net sales or cash-flow accounting. Prior week uses equal elapsed time. Profit is unavailable without verified historical costs.</p>
            <p className="text-xs">{new Date(data.finance.window.start).toLocaleString("en-MY",{timeZone:"Asia/Kuala_Lumpur"})} – {new Date(data.finance.window.end).toLocaleString("en-MY",{timeZone:"Asia/Kuala_Lumpur"})} MYT</p>
            {data.finance.state==="unavailable" ? <p role="alert">Finance unavailable: {data.finance.reason}</p> : data.finance.rows.map(row=><div key={row.currency} className="space-y-2">
              <h3 className="text-xs font-medium">{row.currency}</h3>
              {row.state==="unavailable"?<p role="alert">Reconcile payment and refund records before reporting this currency.</p>:<div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                <Kpi label="Gross captured" value={money(row.grossCents!,row.currency)}/>
                <Kpi label="Confirmed refunds" value={money(row.refundCents!,row.currency)}/>
                <Kpi label="Net captured value" value={money(row.netCents!,row.currency)}/>
                <Kpi label="Gross captured AOV" value={row.aovCents===null?"Unavailable":money(row.aovCents,row.currency)}/>
                <Kpi label="Captured orders" value={String(row.paidOrders)}/>
                <Kpi label="Prior-week net" value={money(row.previousNetCents!,row.currency)}/>
                <Kpi label="Repeat registered buyers" value={String(row.repeatAccountBuyers)}/>
                <Kpi label="Returning registered buyers" value={pct(row.returningRate)}/>
              </div>}
            </div>)}
            <p className="text-xs text-muted-foreground">Returning buyer rate = current registered buyers with a qualifying purchase in the comparable prior week / current registered buyers. Guests excluded from account retention; sandbox and free orders excluded from finance.</p>
          </section>
          {/* KPI grid */}
          <section>
            <h2 className="mb-3 text-xs uppercase tracking-widest text-muted-foreground">
              {weeksAgo === 0
                ? "Last 7 days"
                : `${WEEK_OPTIONS.find((w) => w.value === weeksAgo)?.label} · 7 days`}
            </h2>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <Kpi label="Product views" value={data.kpi.views.toLocaleString()} />
              <Kpi label="Add to cart" value={data.kpi.addToCart.toLocaleString()} />
              <Kpi label="Orders created" value={data.kpi.checkoutStarts.toLocaleString()} />
              <Kpi label="Payment-success events" value={data.kpi.paidOrders.toLocaleString()} />
              <Kpi
                label="Recorded payment-event value"
                value={money(data.kpi.revenueCents, data.kpi.currency)}
                hint={
                  data.revenueDeltaPct !== null ? (
                    <span
                      className={data.revenueDeltaPct >= 0 ? "text-emerald-300" : "text-rose-300"}
                    >
                      {data.revenueDeltaPct >= 0 ? (
                        <TrendingUp className="mr-1 inline h-3 w-3" />
                      ) : (
                        <TrendingDown className="mr-1 inline h-3 w-3" />
                      )}
                      {pct(data.revenueDeltaPct, 0)} vs prev 7d
                    </span>
                  ) : null
                }
              />
              <Kpi
                label="Event-value average"
                value={
                  data.kpi.aovCents !== null ? money(data.kpi.aovCents, data.kpi.currency) : "—"
                }
              />
              <Kpi label="Payment events / view events" value={pct(data.kpi.conversionRate)} />
              <Kpi label="Payment events / cart-add events" value={pct(data.kpi.cartConversion)} />
            </div>
          </section>

          <div className="grid gap-4 md:grid-cols-2">
            <Panel title="Paid-order lines (gross item value, 7d)" icon={<TrendingUp className="h-4 w-4" />}>
              {data.topProducts.length === 0 ? (
                <Empty>No paid-order lines in this verified source window.</Empty>
              ) : (
                <ul className="space-y-2 text-sm text-foreground">
                  {data.topProducts.map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-3">
                      <span className="truncate">{p.title}</span>
                      <span className="shrink-0 font-mono text-xs text-emerald-300">
                        {p.units}× · {money(p.revenueCents, data.kpi.currency)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>

            <Panel title="Products without paid-order lines · 7d" icon={<PackageX className="h-4 w-4" />}>
              {data.lowPerformers.length === 0 ? (
                <Empty>No unmatched active products in this window; this is not verified sales.</Empty>
              ) : (
                <ul className="space-y-2 text-sm text-foreground">
                  {data.lowPerformers.map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-3">
                      <span className="truncate">{p.title}</span>
                      {p.slug && (
                        <a
                          href={`/admin/store/products?edit=${encodeURIComponent(p.id)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="shrink-0 text-xs text-emerald-300 hover:underline"
                        >
                          Edit <ExternalLink className="inline h-3 w-3" />
                        </a>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Panel>

            <Panel title="Wishlist demand · 7d" icon={<Heart className="h-4 w-4" />}>
              {data.wishlistDemand.length === 0 ? (
                <Empty>No wishlist saves yet.</Empty>
              ) : (
                <ul className="space-y-2 text-sm text-foreground">
                  {data.wishlistDemand.map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-3">
                      <span className="truncate">{p.title}</span>
                      <span className="shrink-0 font-mono text-xs text-emerald-300">
                        {p.saves} saved
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>

            <Panel title="Ad-feed issues" icon={<AlertCircle className="h-4 w-4" />}>
              <div className="mb-2 text-xs text-foreground/60">
                {data.feed.available ? `${data.feed.included} products eligible in the local feed generator. Provider submission or acceptance is unverified.` : "Local feed generator unavailable. No provider acceptance can be inferred."}
              </div>
              {data.feed.skipped.length === 0 ? (
                <Empty>{data.feed.available ? "No skipped items in this local sample; check provider diagnostics separately." : "Unable to check local exclusions."}</Empty>
              ) : (
                <ul className="space-y-2 text-sm text-foreground">
                  {data.feed.skipped.map((s, i) => (
                    <li key={i} className="flex items-center justify-between gap-3">
                      <span className="truncate">{s.title ?? s.slug ?? "Untitled"}</span>
                      <span className="shrink-0 text-xs text-amber-300">{s.reason}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </div>

          {/* Experiments */}
          <section>
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-xs uppercase tracking-widest text-muted-foreground">
                Suggested experiments · drafts for human review
              </h2>
              <button
                onClick={copyExperiments}
                className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-[11px] text-foreground hover:bg-card"
              >
                <Copy className="h-3 w-3" /> Copy all
              </button>
            </div>
            {data.experiments.length === 0 ? (
              <div className="rounded-2xl border border-border bg-card p-4 text-sm text-foreground/60">
                No experiments generated for {weekLabel} — data was too sparse to make a confident
                suggestion. Try a more recent week.
              </div>
            ) : (
              <div className="grid gap-3 md:grid-cols-3">
                {data.experiments.map((x, i) => (
                  <div
                    key={i}
                    className="rounded-2xl border border-border bg-gradient-to-b from-emerald-500/5 to-black/40 p-4"
                  >
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <h3 className="font-display text-sm font-semibold text-foreground">
                        {x.title}
                      </h3>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] uppercase tracking-widest ${
                          x.risk === "low"
                            ? "bg-emerald-500/15 text-muted-foreground"
                            : x.risk === "medium"
                              ? "bg-amber-500/15 text-amber-200"
                              : "bg-rose-500/15 text-rose-200"
                        }`}
                      >
                        {x.risk} risk
                      </span>
                    </div>
                    <p className="text-xs text-foreground/70">{x.reason}</p>
                    <p className="mt-2 text-[11px] text-foreground/60">{x.evidence.observation} · {x.evidence.source} · {new Date(x.evidence.windowStart).toLocaleDateString()}–{new Date(x.evidence.windowEnd).toLocaleDateString()}</p>
                    <p className="mt-2 text-xs text-foreground/80"><strong>Proposed action:</strong> {x.proposedAction}</p>
                    <p className="mt-2 text-xs text-foreground/80"><strong>Measurement:</strong> {x.measurement}</p>
                    <p className="mt-2 text-xs text-foreground/80"><strong>Rollback:</strong> {x.rollbackPlan}</p>
                    <p className="mt-2 text-[11px] text-amber-200">Approval: {x.approvalState} · no action executed</p>
                    <p className="mt-2 text-xs text-foreground/90">
                      <span className="text-muted-foreground">Expected impact:</span>{" "}
                      {x.expectedImpact}
                    </p>
                    <div className="mt-3 flex items-center justify-between gap-2">
                      <div className="rounded-lg border border-border bg-card px-2 py-1 font-mono text-[11px] text-emerald-300">
                        flag: {x.featureFlagKey}
                      </div>
                      <button
                        onClick={() => copyOneExperiment(i)}
                        className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-2 py-1 text-[11px] text-foreground hover:bg-card"
                        aria-label="Copy this experiment"
                      >
                        <Copy className="h-3 w-3" /> Copy
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
            <p className="mt-3 text-[11px] text-foreground/40">
              These are drafts. Nothing is enabled until you review and act.
            </p>
          </section>

          <footer className="text-[11px] text-foreground/40">
            Sources: {data.dataSources.join(" · ")} · generated{" "}
            {new Date(data.generatedAt).toLocaleString()}
          </footer>
        </>
      )}

      {previewOpen && data && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-card p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Store Brain preview"
          onClick={() => setPreviewOpen(false)}
        >
          <div
            className="relative max-h-[85vh] w-full max-w-3xl overflow-hidden rounded-2xl border border-emerald-900/60 bg-card shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border px-5 py-3">
              <div>
                <div className="text-[10px] uppercase tracking-widest text-muted-foreground">
                  Preview · {weekLabel}
                </div>
                <div className="font-display text-sm font-semibold text-foreground">
                  Store Brain summary & experiments
                </div>
              </div>
              <button
                onClick={() => setPreviewOpen(false)}
                aria-label="Close preview"
                className="rounded-full p-1.5 text-foreground/70 hover:bg-emerald-900/30 hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-[60vh] overflow-y-auto px-5 py-4">
              <pre className="whitespace-pre-wrap font-mono text-[12px] leading-relaxed text-foreground/90">
                {buildSummaryText()}
              </pre>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border bg-card px-5 py-3">
              <button
                onClick={copySummary}
                className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1.5 text-xs text-foreground hover:bg-card"
              >
                <Copy className="h-3.5 w-3.5" /> Copy summary
              </button>
              <button
                onClick={exportJson}
                disabled={exporting !== null}
                className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1.5 text-xs text-foreground hover:bg-card disabled:opacity-50"
              >
                {exporting === "json" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                {exporting === "json" ? "Preparing…" : "Download JSON"}
              </button>
              <button
                onClick={exportPdf}
                disabled={exporting !== null}
                className="inline-flex items-center gap-2 rounded-full bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-emerald-950 hover:bg-emerald-400 disabled:opacity-50"
              >
                {exporting === "pdf" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <FileText className="h-3.5 w-3.5" />
                )}
                {exporting === "pdf" ? "Generating…" : "Download PDF"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Kpi({ label, value, hint }: { label: string; value: string; hint?: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-4">
      <div className="text-[11px] uppercase tracking-widest text-muted-foreground">{label}</div>
      <div className="mt-1 font-display text-xl font-bold text-foreground">{value}</div>
      {hint && <div className="mt-1 text-[11px]">{hint}</div>}
    </div>
  );
}

function Panel({
  title,
  icon,
  children,
}: {
  title: string;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-border bg-card p-4">
      <div className="mb-3 flex items-center gap-2 text-xs uppercase tracking-widest text-muted-foreground">
        {icon} {title}
      </div>
      {children}
    </div>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="text-xs text-foreground/50">{children}</p>;
}
