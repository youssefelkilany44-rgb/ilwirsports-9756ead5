import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Link2,
  Loader2,
  MonitorSmartphone,
  Smartphone,
  Monitor,
  ShieldCheck,
  TriangleAlert,
  CircleCheck,
  CircleX,
} from "lucide-react";
import { requireAdminSession } from "@/lib/admin-guard";
import { StoreAdminSurfaceState } from "@/components/admin/StoreAdminSurfaceState";
import { importProductFromUrl, saveImportDraft, listRecentImportDraftHistory, listRecentImportJobs, retryRecordedImportJob } from "@/lib/product-import.functions";
import { normalizeImportedProduct, type NormalizedImport } from "@/lib/product-import-normalize";
import type { ImportAttempt } from "@/lib/product-source-types";

export const Route = createFileRoute("/admin/store/import")({
  head: () => ({ meta: [{ title: "Import · Catalog · ILWIR" }] }),
  beforeLoad: ({ location }) => requireAdminSession("admin.store.import", location.pathname),
  component: ImportPage,
});

type Phase =
  | { kind: "idle" }
  | { kind: "working"; label: string }
  | { kind: "preview"; normalized: NormalizedImport; saveError?: string }
  | {
      kind: "saved";
      draft: { id: string; slug: string; title: string };
      normalized: NormalizedImport;
    }
  | { kind: "failed"; message: string; recovery: string[] };

function FieldRow({ label, value, review }: { label: string; value: string; review?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-border/60 py-2 last:border-0">
      <span className="shrink-0 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
        {label}
      </span>
      <span className="flex min-w-0 items-center justify-end gap-1.5 text-right text-[13px] text-foreground">
        {review && (
          <TriangleAlert
            className="h-3.5 w-3.5 shrink-0 text-amber-300"
            aria-label="Needs review"
          />
        )}
        <span className="min-w-0 break-words">{value}</span>
      </span>
    </div>
  );
}

function ImportPage() {
  const queryClient = useQueryClient();
  const loadImportHistory = useServerFn(listRecentImportDraftHistory);
  const loadImportJobs = useServerFn(listRecentImportJobs);
  const retryImport = useServerFn(retryRecordedImportJob);
  const importJobs = useQuery({
    queryKey: ["store-import-jobs"],
    queryFn: () => loadImportJobs({ data: { limit: 25 } }),
    staleTime: 20_000,
  });
  const [lastRetryMessage, setLastRetryMessage] = useState<string | null>(null);
  const recentImports = useQuery({
    queryKey: ["store-import-history"],
    queryFn: () => loadImportHistory({ data: { limit: 20 } }),
    staleTime: 30_000,
  });
  const [url, setUrl] = useState("");
  const [extractorAttempts, setExtractorAttempts] = useState<ImportAttempt[]>([]);
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [mobilePreview, setMobilePreview] = useState(true);
  const [requestId, setRequestId] = useState<string | null>(null);
  const previewFn = useServerFn(importProductFromUrl);
  const saveFn = useServerFn(saveImportDraft);

  const scrape = useMutation({
    mutationFn: (req: { url: string; requestId: string; preferredExtractor?: "firecrawl_product" }) => previewFn({ data: req }),
    onSuccess: (preview: any, request) => {
      const sourceUrl = request.url;
      setRequestId(request.requestId);
      void queryClient.invalidateQueries({ queryKey: ["store-import-jobs"] });
      setExtractorAttempts(Array.isArray(preview.attempts) ? preview.attempts : []);
      if (!preview.title && !preview.description && (preview.images ?? []).length === 0) {
        setPhase({
          kind: "failed",
          message:
            preview.message ?? "The source could not be read. No product facts were invented.",
          recovery: preview.recovery ?? [],
        });
        return;
      }
      setPhase({
        kind: "preview",
        normalized: normalizeImportedProduct({
          url: sourceUrl,
          title: preview.title,
          description: preview.description,
          images: preview.images ?? [],
          price_cents: preview.price_cents,
          currency: preview.currency,
          brand: preview.brand,
          product_type: preview.product_type,
          gtin: preview.gtin,
          mpn: preview.mpn,
          // Preserve verified option dimensions in the same canonical draft writer.
          // Source prices/stock remain untrusted claims, not retail stock.
          variants: Array.isArray(preview.canonical?.variants) ? preview.canonical.variants : [],
          source_product_id: preview.canonical?.source_product_id ?? null,
          stock_signal: preview.canonical?.stock_signal ?? null,
          shipping_facts: preview.canonical?.shipping_facts ?? null,
          confidence: preview.canonical?.confidence ?? null,
          extractor: preview.canonical?.extractor ?? null,
          warnings: Array.isArray(preview.canonical?.warnings) ? preview.canonical.warnings : [],
        }),
      });
    },
    onError: (e: any) => {
      setExtractorAttempts([]);
      void queryClient.invalidateQueries({ queryKey: ["store-import-jobs"] });
      setPhase({ kind: "failed", message: e?.message ?? "Import failed.", recovery: [] });
    },
  });

  const save = useMutation({
    mutationFn: ({
      normalized: n,
      requestId,
    }: {
      normalized: NormalizedImport;
      requestId: string;
    }) =>
      saveFn({
        data: {
          requestId,
          url: n.sourceUrl,
          title: n.title,
          description: n.description,
          supplierPriceCents: n.supplierPriceCents,
          currency: n.currency,
          images: n.images,
          brandClaim: n.brandClaim,
          productType: n.productType,
          gtin: n.gtin,
          mpn: n.mpn,
          sourceProductId: n.sourceProductId,
          confidence: n.extractionConfidence,
          extractor: n.extractor,
          extractionWarnings: n.extractionWarnings,
          stockSignal: n.stockSignal,
          shippingFacts: n.shippingFacts,
          variants: n.variants.map((v) => ({
            size: v.size,
            color: v.color,
            sku: v.sku,
            price_cents: v.supplierPriceCents,
            stock: v.stockClaim,
            gtin: v.gtin,
            mpn: v.mpn,
            raw_options: v.rawOptions,
            source_variant_id: v.sourceVariantId,
          })),
        },
      }),
    onSuccess: (draft: any, input) => {
      setPhase({ kind: "saved", draft, normalized: input.normalized });
      void queryClient.invalidateQueries({ queryKey: ["store-import-history"] });
      void queryClient.invalidateQueries({ queryKey: ["store-import-jobs"] });
    },
    onError: (e: any, input) =>
      setPhase({
        kind: "preview",
        normalized: input.normalized,
        saveError: e?.message ?? "Draft save could not be confirmed. Retry to recover this draft.",
      }),
  });

  const retry = useMutation({
    mutationFn: (id: string) => retryImport({ data: { requestId: id } }),
    onSuccess: (result: any) => {
      setLastRetryMessage(result.ok
        ? "A previously failed import was recovered into a private draft. Review it in Products."
        : result.message ?? "Import not complete; see the classified attempt receipt.");
      void queryClient.invalidateQueries({ queryKey: ["store-import-jobs"] });
      void queryClient.invalidateQueries({ queryKey: ["store-import-history"] });
    },
    onError: (error: any) => {
      setLastRetryMessage(error?.message ?? "Retry could not be confirmed.");
      void queryClient.invalidateQueries({ queryKey: ["store-import-jobs"] });
    },
  });

  const busy = scrape.isPending || save.isPending || retry.isPending;
  const normalized = phase.kind === "preview" || phase.kind === "saved" ? phase.normalized : null;

  function startPreview(preferredExtractor?: "firecrawl_product") {
    if (!url.trim()) return;
    setExtractorAttempts([]);
    setPhase({ kind: "working", label: preferredExtractor ? "Requesting Firecrawl product preview…" : "Reading the source page…" });
    const nextRequestId = crypto.randomUUID();
    setRequestId(nextRequestId);
    scrape.mutate({ url: url.trim(), requestId: nextRequestId,
      ...(preferredExtractor ? { preferredExtractor } : {}) });
  }

  return (
    <div className="mx-auto w-full max-w-3xl p-6 md:p-10">
      <div className="flex items-center gap-3">
        <Link2 className="h-6 w-6 text-emerald-300" aria-hidden />
        <h1 className="font-display text-3xl font-bold text-foreground">Import</h1>
      </div>
      <p className="mt-1 max-w-[62ch] text-[13px] text-muted-foreground">
        Paste one supplier link. The facts it can prove become an{" "}
        <strong className="text-foreground">admin draft</strong> — never a published product, never
        a charge, never a feed entry. Publishing stays an explicit approval in Products, after every
        blocker below is cleared.
      </p>

      <form
        className="mt-5"
        onSubmit={(e) => {
          e.preventDefault();
          startPreview();
        }}
      >
        <label
          htmlFor="import-url"
          className="mb-1 block text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground"
        >
          Supplier product URL
        </label>
        <input
          id="import-url"
          type="url"
          inputMode="url"
          autoComplete="off"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://shopee.com.my/… or aliexpress.com/…"
          aria-describedby="import-url-hint"
          className="min-h-[44px] w-full rounded-xl border border-border bg-card px-4 text-sm text-foreground outline-none placeholder:text-muted-foreground/60 focus:border-emerald-500/60"
        />
        <p id="import-url-hint" className="mt-1 text-[11.5px] text-muted-foreground">
          Shopee, AliExpress, Amazon, TikTok Shop, or any public product page. Private or
          login-walled pages are refused, not guessed.
        </p>
        <button
          type="submit"
          disabled={busy || !url.trim()}
          className="mt-3 inline-flex min-h-[44px] items-center gap-2 rounded-full bg-emerald-500 px-5 text-sm font-semibold text-emerald-950 hover:bg-emerald-400 disabled:opacity-50"
        >
          {scrape.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
          {scrape.isPending ? "Reading…" : "Preview import"}
        </button>
        <button type="button" onClick={() => startPreview("firecrawl_product")}
          disabled={busy || !url.trim()}
          className="mt-3 ms-3 inline-flex min-h-[44px] items-center rounded-full border border-border px-4 text-xs text-foreground disabled:opacity-50">
          Retry with Firecrawl
        </button>
        <p className="mt-2 text-xs text-muted-foreground">
          Firecrawl is opt-in and uses provider credits when configured.
          A configured connector alone does not prove an extraction succeeded.
        </p>
      </form>

      {extractorAttempts.length > 0 && (
        <details className="mt-4 rounded-xl border border-border/60 p-3" data-testid="import-extractor-attempts">
          <summary className="cursor-pointer text-xs font-semibold text-foreground">Extraction diagnostics (not a provider acceptance receipt)</summary>
          <ol className="mt-2 space-y-1">
            {extractorAttempts.map((attempt, i) => (
              <li key={i} className="break-words text-xs text-muted-foreground">
                <span className={attempt.status === "failed" ? "text-rose-300" : attempt.status === "success" ? "text-emerald-300" : ""}>
                  {attempt.stage}: {attempt.status}
                </span>
                {" — "}{attempt.detail}
              </li>
            ))}
          </ol>
        </details>
      )}

      <section aria-label="Import attempt jobs" className="mt-6 rounded-xl border border-border bg-card/40 p-4" data-testid="store-import-jobs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-foreground">Extraction jobs and retries</h2>
            <p className="text-xs text-muted-foreground">
              Durable, private attempt receipts. Failed extraction never publishes or invents stock.
              Retry uses the same request ID and a bounded server-side cooldown.
            </p>
          </div>
          <button type="button" onClick={() => void importJobs.refetch()}
            disabled={importJobs.isFetching}
            className="min-h-11 rounded-full border border-border px-4 text-xs text-foreground disabled:opacity-50">
            {importJobs.isFetching ? "Refreshing…" : "Refresh jobs"}
          </button>
        </div>
        {lastRetryMessage && <p role="status" className="mt-3 text-xs text-foreground">{lastRetryMessage}</p>}
        {importJobs.isError ? (
          <p role="alert" className="mt-3 text-xs text-rose-300">
            Job history unavailable; extraction attempts cannot be certified.
          </p>
        ) : importJobs.isLoading ? (
          <p role="status" className="mt-3 text-xs text-muted-foreground">Loading import attempts…</p>
        ) : importJobs.data?.enabled === false ? (
          <p className="mt-3 text-xs text-amber-200">
            Persistent job ledger is not activated. Agent 5 must review the database migration
            before enabling the importer retry worker.
          </p>
        ) : importJobs.data?.entries.length ? (
          <ul className="mt-3 divide-y divide-border/60">
            {importJobs.data.entries.map((job) => (
              <li key={job.request_id} className="min-w-0 space-y-2 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-foreground">
                      {job.source_host ?? "Structured JSON"} · {job.state.replaceAll("_", " ")}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {job.source_provider ?? "Source unknown"} · {job.extractor ?? "Default reader"} ·
                      {" "}attempt {job.attempt_count}/{job.max_attempts}
                    </p>
                  </div>
                  {job.source_kind === "url" && job.state === "retry_wait" && (
                    <button type="button" onClick={() => retry.mutate(job.request_id)}
                      disabled={busy || (!!job.next_retry_at && Date.parse(job.next_retry_at) > Date.now())}
                      className="min-h-11 rounded-full border border-border px-4 text-xs text-foreground disabled:opacity-50">
                      Retry to private draft
                    </button>
                  )}
                </div>
                {job.last_error_code && (
                  <p className="break-words text-xs text-rose-300">
                    {job.last_error_stage ?? "import"}: {job.last_error_code} —
                    {" "}{job.last_error_summary ?? "No verified product data was saved."}
                  </p>
                )}
                {job.next_retry_at && <p className="text-xs text-muted-foreground">
                  Next eligible retry: {new Date(job.next_retry_at).toLocaleString()}
                </p>}
                {job.draft_id && <Link to="/admin/store/products"
                  className="inline-flex min-h-10 items-center text-xs text-emerald-300 underline underline-offset-2">
                  Open saved product in Products
                </Link>}
                {job.attempts.length > 0 && <details className="text-xs text-muted-foreground">
                  <summary className="cursor-pointer">Attempt evidence ({job.attempts.length})</summary>
                  <ul className="mt-1 list-disc ps-5">
                    {job.attempts.map((attempt, index) =>
                      <li key={index} className="break-words">
                        {attempt.stage} · {attempt.status} — {attempt.detail}
                      </li>)}
                  </ul>
                </details>}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-xs text-muted-foreground">No persisted extraction jobs found.</p>
        )}
      </section>

      <section aria-label="Saved import drafts" className="mt-6 rounded-xl border border-border bg-card/40 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-foreground">Saved import drafts</h2>
            <p className="text-xs text-muted-foreground">Committed drafts only. Extraction failures and pending requests are not shown here.</p>
          </div>
          <button type="button" onClick={() => void recentImports.refetch()}
            disabled={recentImports.isFetching}
            className="min-h-11 rounded-full border border-border px-4 text-xs text-foreground disabled:opacity-50">
            {recentImports.isFetching ? "Refreshing…" : "Refresh history"}
          </button>
        </div>
        {recentImports.isError ? (
          <p role="alert" className="mt-3 text-xs text-rose-300">History unavailable. Retry without creating another draft.</p>
        ) : recentImports.isLoading ? (
          <p role="status" className="mt-3 text-xs text-muted-foreground">Loading committed drafts…</p>
        ) : recentImports.data?.entries.length ? (
          <ul className="mt-3 divide-y divide-border/60">
            {recentImports.data.entries.map((item) => (
              <li key={item.productId} className="flex min-w-0 flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="max-w-full break-words text-sm font-semibold text-foreground">{item.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {item.status} · {item.sourceHost ?? "Source not recorded"} · {item.createdAt ? new Date(item.createdAt).toLocaleDateString() : "Date unavailable"}
                  </p>
                  <p className="text-xs text-amber-200">
                    {item.blockerCount} publish blockers · {item.warningCount} extraction warnings · review retail price, media rights and stock before publishing
                  </p>
                </div>
                <Link to="/admin/store/products" className="inline-flex min-h-11 items-center rounded-full border border-border px-4 text-xs text-foreground hover:border-gold/60">
                  Open Products
                </Link>
              </li>
            ))}
          </ul>
        ) : <p className="mt-3 text-xs text-muted-foreground">No committed import drafts found.</p>}
      </section>

      <div className="mt-6" aria-live="polite">
        <StoreAdminSurfaceState
          surfaceId="admin-store-import"
          surfaceName="Import"
          isLoading={phase.kind === "working"}
          error={null}
          isEmpty={phase.kind === "idle"}
          emptyTitle="No import yet"
          emptyMessage="Paste a supplier link above to see exactly what ILWIR would keep, flag, and refuse."
          onRetry={() => setPhase({ kind: "idle" })}
        >
          {phase.kind === "failed" && (
            <div
              role="alert"
              className="rounded-2xl border border-red-400/40 bg-red-500/[0.06] p-4"
            >
              <p className="flex items-center gap-2 text-sm font-semibold text-red-100">
                <CircleX className="h-4 w-4" aria-hidden /> Import needs attention.
              </p>
              <p className="mt-1 text-[13px] text-red-100/80">{phase.message}</p>
              {phase.recovery.length > 0 && (
                <ul className="mt-2 list-disc space-y-1 pl-5 text-[13px] text-foreground/80">
                  {phase.recovery.map((r) => (
                    <li key={r}>{r}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {normalized && (
            <div className="space-y-4">
              {phase.kind === "preview" && phase.saveError && (
                <p role="alert" className="text-sm text-destructive">
                  {phase.saveError}
                </p>
              )}
              {phase.kind === "saved" ? (
                <div
                  role="status"
                  className="rounded-2xl border border-emerald-400/30 bg-emerald-500/[0.05] p-4"
                >
                  <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
                    <CircleCheck className="h-4 w-4 text-emerald-300" aria-hidden />
                    Draft saved — still invisible to customers.
                  </p>
                  <p className="mt-1 text-[13px] text-muted-foreground">
                    “{phase.draft.title}” is a draft. Finish it in{" "}
                    <Link
                      to={"/admin/store/products" as any}
                      className="text-emerald-300 underline underline-offset-2"
                    >
                      Products
                    </Link>
                    , then publish from Versions. Nothing here can go live by itself.
                  </p>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                    Preview as
                  </span>
                  <div
                    className="inline-flex overflow-hidden rounded-full border border-border"
                    role="group"
                    aria-label="Preview size"
                  >
                    <button
                      type="button"
                      aria-pressed={!mobilePreview}
                      onClick={() => setMobilePreview(false)}
                      className={`inline-flex min-h-[44px] items-center gap-1.5 px-4 text-[13px] ${!mobilePreview ? "bg-emerald-500/20 text-foreground" : "text-muted-foreground"}`}
                    >
                      <Monitor className="h-4 w-4" aria-hidden /> Desktop
                    </button>
                    <button
                      type="button"
                      aria-pressed={mobilePreview}
                      onClick={() => setMobilePreview(true)}
                      className={`inline-flex min-h-[44px] items-center gap-1.5 px-4 text-[13px] ${mobilePreview ? "bg-emerald-500/20 text-foreground" : "text-muted-foreground"}`}
                    >
                      <Smartphone className="h-4 w-4" aria-hidden /> 375px
                    </button>
                  </div>
                </div>
              )}

              <div
                className={
                  mobilePreview && phase.kind === "preview" ? "mx-auto w-full max-w-[375px]" : ""
                }
              >
                <div className="rounded-2xl border border-border bg-card/60 p-4">
                  <p className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                    <MonitorSmartphone className="h-3.5 w-3.5" aria-hidden />
                    What the draft holds{" "}
                    {mobilePreview && phase.kind === "preview" ? "· 375px" : ""}
                  </p>
                  <h2 className="mt-2 font-display text-lg font-bold text-foreground">
                    {normalized.title}
                  </h2>
                  <p className="mt-1 text-[13px] leading-relaxed text-foreground/75">
                    {normalized.description ??
                      "No description could be proven — left empty, never invented."}
                  </p>
                  <div className="mt-3">
                    <FieldRow
                      label="Source price"
                      value={
                        normalized.supplierPriceCents != null
                          ? `${normalized.currency} ${(normalized.supplierPriceCents / 100).toFixed(2)}`
                          : "unknown — confirm before pricing"
                      }
                      review
                    />
                    <FieldRow
                      label="Our retail price"
                      value="NOT SET — you set it before publish"
                      review
                    />
                    <FieldRow
                      label="Source"
                      value={`${normalized.provider} · ${normalized.sourceUrl}`}
                    />
                    <FieldRow
                      label="Images staged"
                      value={
                        normalized.images.length > 0
                          ? `${normalized.images.length} (rights unverified)`
                          : "none — attach cleared photos"
                      }
                      review
                    />
                    {normalized.brandClaim && (
                      <FieldRow
                        label="Supplier brand"
                        value={`“${normalized.brandClaim}” kept out of the listing${normalized.brandClaimRemoved ? " (removed from copy)" : ""}`}
                        review
                      />
                    )}
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-amber-400/30 bg-amber-500/[0.05] p-4">
                <p className="flex items-center gap-2 text-sm font-semibold text-amber-100">
                  <ShieldCheck className="h-4 w-4" aria-hidden />
                  Must clear before publish ({normalized.publishBlockers.length})
                </p>
                <ul className="mt-2 space-y-1.5">
                  {normalized.publishBlockers.map((b) => (
                    <li key={b} className="flex items-start gap-2 text-[13px] text-foreground/85">
                      <TriangleAlert
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300"
                        aria-hidden
                      />
                      {b}
                    </li>
                  ))}
                </ul>
              </div>

              {phase.kind === "preview" && (
                <button
                  type="button"
                  disabled={save.isPending}
                  onClick={() => requestId && save.mutate({ normalized, requestId })}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-emerald-500 px-5 text-sm font-semibold text-emerald-950 hover:bg-emerald-400 disabled:opacity-50"
                >
                  {save.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
                  {save.isPending ? "Saving…" : "Save as admin draft"}
                </button>
              )}
            </div>
          )}
        </StoreAdminSurfaceState>
      </div>
    </div>
  );
}
