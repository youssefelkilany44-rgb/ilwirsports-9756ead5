import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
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
import { importProductFromUrl, saveImportDraft } from "@/lib/product-import.functions";
import { normalizeImportedProduct, type NormalizedImport } from "@/lib/product-import-normalize";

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
  const [url, setUrl] = useState("");
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [mobilePreview, setMobilePreview] = useState(true);
  const [requestId, setRequestId] = useState<string | null>(null);
  const previewFn = useServerFn(importProductFromUrl);
  const saveFn = useServerFn(saveImportDraft);

  const scrape = useMutation({
    mutationFn: (u: string) => previewFn({ data: { url: u } }),
    onSuccess: (preview: any, sourceUrl) => {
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
        }),
      });
      setRequestId(crypto.randomUUID());
    },
    onError: (e: any) =>
      setPhase({ kind: "failed", message: e?.message ?? "Import failed.", recovery: [] }),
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
    onSuccess: (draft: any, input) =>
      setPhase({ kind: "saved", draft, normalized: input.normalized }),
    onError: (e: any, input) =>
      setPhase({
        kind: "preview",
        normalized: input.normalized,
        saveError: e?.message ?? "Draft save could not be confirmed. Retry to recover this draft.",
      }),
  });

  const busy = scrape.isPending || save.isPending;
  const normalized = phase.kind === "preview" || phase.kind === "saved" ? phase.normalized : null;

  function startPreview() {
    if (!url.trim()) return;
    setPhase({ kind: "working", label: "Reading the source page…" });
    scrape.mutate(url.trim());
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
      </form>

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
