import { ProductMediaSlots } from "@/components/admin/ProductMediaSlots";
import {manageBulkProductRailManagement} from "@/lib/store/product-rail-management.functions";
import type {BulkProductRailResult, BulkProductRailInput} from "@/lib/store/product-rail-policy";
import {ProductRailControls} from "./admin.store.products/-product-rail-controls";
/**
 * Admin â€” STORE PASS H product management.
 * Modularized per S-P01 (lines reduced from 4,184 to < 470).
 */
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  listProducts,
  upsertProduct,
  deleteProduct,
  archiveProduct,
  restoreProduct,
  duplicateProduct,
  publishProductContent,
  getProductDraftContent,
  listPendingDraftProductIds,
  auditProductSeo,
} from "@/lib/admin.functions";
import { exportStoreParcels } from "@/lib/store/parcel-export.functions";
import { buildOfficialMarketplaceDownload, saveMarketplaceWorkbook } from "@/lib/store/client-marketplace-export";
import {
  Plus,
  Trash2,
  Archive,
  ArchiveRestore,
  Copy,
  ChevronDown,
  ChevronRight,
  Loader2,
  Sparkles,
} from "lucide-react";
import { generateProductArticleDraft } from "@/lib/product-article.functions";
import { upsertArticle } from "@/lib/admin-articles.functions";
import { ProductDialog } from "./admin.store.products/-product-dialog";
import { ProductDetails } from "./admin.store.products/-product-details";
import { ImportSourcesPanel } from "./admin.store.products/-import-sources-panel";
import { AuditModal } from "./admin.store.products/-audit-modal";
import { PublishDiffModal } from "./admin.store.products/-publish-diff-modal";
import { ReadyChecklist } from "./admin.store.products/-ready-checklist";
import { MarketplacePreflightPanel } from "@/components/store/MarketplacePreflightPanel";
import { StoreAdminSurfaceState } from "@/components/admin/StoreAdminSurfaceState";
import { AdminProductThumbnail } from "@/components/store/AdminProductThumbnail";
import { AdminProductMediaViewer } from "@/components/store/AdminProductMediaViewer";
import { resolveAdminProductMedia } from "@/lib/store/admin-product-media";
import { getMyStorePerms } from "@/lib/store-admin.functions";
import { useRealtimePaymentMethods } from "@/lib/use-realtime-payment-methods";
import { createSafeChannel } from "@/integrations/supabase/safe-channel";
import { markErrorToasted, productSaveErrorMessage } from "@/lib/store-product-editor";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import {
  filterMerchantProducts, formatListedProductPrice, merchantProductVisibility,
  merchantPhysicalInventory, merchantVariantLabel, sortMerchantProducts,
  merchantBulkRailEligible, merchantProductPaymentKind,
} from "@/lib/store/merchant-product-index";
import type { MerchantProductStatus, MerchantProductSort } from "@/lib/store/merchant-product-index";

export const Route = createFileRoute("/admin/store/products")({ component: ProductsPage });
/**
 * "Generate SEO Article" — drafts a 1,000-word product marketing article via the
 * Lovable AI gateway and saves it to `articles` as a draft for review. Reuses the
 * existing article infra; the store "markets itself" on demand. Fails loud with a
 * clear toast (e.g. missing LOVABLE_API_KEY / out of AI credits).
 */
function GenerateArticleButton({ productId }: { productId: string }) {
  const generate = useServerFn(generateProductArticleDraft);
  const save = useServerFn(upsertArticle);
  const run = useMutation({
    mutationFn: async () => {
      const draft: any = await generate({ data: { productId } });
      const row: any = await save({ data: draft });
      return (row?.slug ?? draft.slug) as string;
    },
    onSuccess: (slug) =>
      toast.success("SEO article drafted", {
        description: `Saved as draft “${slug}”. Review it in Store → Articles before publishing.`,
      }),
    throwOnError: false,
    onError: (err: any) => toast.error(err?.message ?? "Article generation failed"),
  });
  return (
    <button
      type="button"
      onClick={() => {
        if (!run.isPending) run.mutate();
      }}
      disabled={run.isPending}
      className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-3 py-1.5 text-xs text-amber-100 ring-1 ring-amber-400/30 hover:bg-amber-500/25 disabled:opacity-60"
      title="Draft a 1,000-word SEO marketing article for this product"
    >
      {run.isPending ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
      ) : (
        <Sparkles className="h-3.5 w-3.5" />
      )}
      SEO Article
    </button>
  );
}

function ProductsPage() {
  const list = useServerFn(listProducts);
  const upsert = useServerFn(upsertProduct);
  const del = useServerFn(deleteProduct);
  const archiveFn = useServerFn(archiveProduct);
  const restoreFn = useServerFn(restoreProduct);
  const duplicateFn = useServerFn(duplicateProduct);
  const publishContent = useServerFn(publishProductContent);
  const listDrafts = useServerFn(listPendingDraftProductIds);
  const auditFn = useServerFn(auditProductSeo);
  const getDraft = useServerFn(getProductDraftContent);
  const getPerms = useServerFn(getMyStorePerms);
  const qc = useQueryClient();

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["admin-products"],
    queryFn: () => list(),
    throwOnError: false,
    refetchOnReconnect: true,
    refetchOnWindowFocus: true,
    refetchInterval: 15_000,
  });
  const {
    data: draftIds,
    isLoading: draftsLoading,
    error: draftsError,
    refetch: refetchDrafts,
  } = useQuery({
    queryKey: ["admin-product-draft-ids"],
    queryFn: () => listDrafts(),
    throwOnError: false,
  });
  const permsQ = useQuery({ queryKey: ["store-perms"], queryFn: () => getPerms(), throwOnError: false });
  const canEdit = !permsQ.isError && permsQ.data?.perms.edit === true;
  useEffect(() => {
    // Use change events as hints; re-read the authenticated catalog, never use
    // event payloads as payment or price authority. Polling covers child tables
    // not in the realtime publication and reconnect gaps.
    const refresh = () => {
      void qc.invalidateQueries({ queryKey: ["admin-products"] });
      void qc.invalidateQueries({ queryKey: ["product-rail-management"] });
    };
    return createSafeChannel("merchant:catalog-index", ch => {
      ch.on("postgres_changes", {event: "*", schema: "public", table: "products"}, refresh);
      ch.on("postgres_changes", {event: "*", schema: "public", table: "public_payment_methods"}, refresh);
    }, status => { if (status === "SUBSCRIBED") refresh(); });
  }, [qc]);
  const draftSet = new Set(draftIds ?? []);
  const [editing, setEditing] = useState<any | null>(null);
  const [mediaFor, setMediaFor] = useState<{
    title: string;
    thumbnailUrl: string | null;
    videoUrl: string | null;
  } | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [auditFor, setAuditFor] = useState<{ id: string; title: string } | null>(null);
  const [diffFor, setDiffFor] = useState<{ id: string; title: string } | null>(null);
  const [filter, setFilter] = useState<"all" | "pending">("all");
  const [storeFilter, setStoreFilter] = useState<"all" | "ilwir" | "littleegyptshop">("all");
  const [productSearch, setProductSearch] = useState("");
  const [productStatus, setProductStatus] = useState<MerchantProductStatus>("all");
  const [productKind, setProductKind] = useState("all");
  const [productSort, setProductSort] = useState<MerchantProductSort>("newest");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkRailsOpen, setBulkRailsOpen] = useState(false);
  const [bulkRails, setBulkRails] = useState({
    hitpay: true,
    whatsapp: true,
    duitnow: true,
  });
  const bulkUpdateRailsFn = useServerFn(manageBulkProductRailManagement);
  const [bulkPreview,setBulkPreview]=useState<BulkProductRailResult|null>(null);
  const [bulkReceipt,setBulkReceipt]=useState<BulkProductRailResult|null>(null);
  const paymentMethods = useRealtimePaymentMethods({domain:"store", errorToastHandledLocally:true});
  const hitpayReady = paymentMethods.hitpayReady === true;
  const whatsappReady = paymentMethods.whatsappReady === true;
  const duitnowReady = paymentMethods.duitnowReady === true;

  const bulkRailsMutation = useMutation({
    mutationFn: (input:BulkProductRailInput)=>bulkUpdateRailsFn({data:input}),
    throwOnError:false,
    onSuccess: (res:BulkProductRailResult)=>{
      if(res.phase==="preview"){setBulkPreview(res);return;}
      setBulkReceipt(res);
      qc.invalidateQueries({queryKey:["admin-products"]});
      qc.invalidateQueries({queryKey:["storefront"]});
      qc.invalidateQueries({queryKey:["product-rail-management"]});
    },
    onError:(err:Error)=>toast.error(err.message||"Bulk operation unavailable. Reconcile before retrying.")
  });
  function submitBulkRails(){
    if(!bulkPreview){bulkRailsMutation.mutate({phase:"preview",product_ids:eligibleBulkIds,payment_rails:bulkRails});return;}
    const commands=bulkPreview.items.flatMap(item=>{
      const result=item.result;
      return result?.state==="preview"&&result.blockers.length===0?[{product_id:item.product_id,payment_rails:result.proposed.saved,revision:result.current.revision,configuration_revision:result.current.configuration_revision,confirm_token:result.confirm_token}]:[];
    });
    if(commands.length)bulkRailsMutation.mutate({phase:"confirm",commands});
  }
  const [exporting, setExporting] = useState(false);
  const [parcelExporting, setParcelExporting] = useState<null | "tiktok" | "shopee">(null);
  const [parcelSummary, setParcelSummary] = useState<string | null>(null);
  const exportParcels = useServerFn(exportStoreParcels);

  // Marketplace batch upload: a real .xlsx with the parcel columns the seller
  // centre requires. Incomplete physical SKUs are refused and reported.
  async function exportMarketplace(format: "tiktok" | "shopee") {
    setParcelExporting(format);
    try {
      const result = await exportParcels({
        data: {
          format,
          ...(selected.size > 0 ? { product_ids: Array.from(selected) } : {}),
          delivery: "browser",
        },
      });
      const bytes = await buildOfficialMarketplaceDownload(format, result);
      saveMarketplaceWorkbook(bytes, result.filename);

      const scopeText = result.selected
        ? `${result.scope.physicalProducts} selected physical`
        : `${result.scope.physicalProducts} active physical`;
      // A06: generating and validating a local XLSX never means the seller
      // platform received or accepted it. Acceptance needs a provider receipt.
      const summary =
        `LOCAL FILE GENERATED · ${result.rowCount} rows · ${scopeText} · ` +
        `${result.scope.digitalExcluded} digital excluded · ` +
        `${result.rejectedCount} preflight refused · template ${result.templateStatus} · ` +
        `NOT submitted to ${format === "tiktok" ? "TikTok Shop MY" : "Shopee MY"} · provider acceptance unverified`;
      setParcelSummary(summary);

      if (result.rejectedCount > 0) {
        toast.warning(summary, {
          description: "Open the Rejected sheet for the exact missing fields.",
        });
      } else {
        toast.success(summary);
      }
    } catch (e) {
      setParcelSummary(null);
      toast.error(e instanceof Error ? e.message : "Couldn't build the marketplace file");
    } finally {
      setParcelExporting(null);
    }
  }

  // Every mutation on this page handles its own error with a toast. The app
  // QueryClient defaults mutations to `throwOnError` (non-auth), which would
  // re-throw the failure during render into the route ErrorBoundary ("Something
  // went wrong") and discard the open editor — so opt out explicitly.
  const save = useMutation({
    mutationFn: (v: any) => upsert({ data: v }),
    throwOnError: false,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-products"] });
      // Spec 016 FR-016-10: a save is visible on this device's storefront at once.
      qc.invalidateQueries({ queryKey: ["storefront"] });
      qc.invalidateQueries({ queryKey: ["admin-product-draft-ids"] });
      qc.invalidateQueries({ queryKey: ["staging-state"] });
    },
    // Toast is raised in `handleSave` (single place, keeps the dialog open).
  });
  /**
   * D-03: the dialog awaits this. A refused save (e.g. "Can't publish
   * product: …" when Active is ticked on a brand-new product) is toasted with
   * the server's reason and re-thrown, marked as handled, so the dialog stops
   * its success path but keeps the form state and does not toast twice.
   */
  async function handleSave(v: any) {
    try {
      return await save.mutateAsync(v);
    } catch (e) {
      toast.error(productSaveErrorMessage(e));
      throw markErrorToasted(e instanceof Error ? e : new Error(productSaveErrorMessage(e)));
    }
  }
  const remove = useMutation({
    mutationFn: (id: string) => del({ data: { id } }),
    throwOnError: false,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-products"] });
      // Spec 016 FR-016-10: a save is visible on this device's storefront at once.
      qc.invalidateQueries({ queryKey: ["storefront"] });
      qc.invalidateQueries({ queryKey: ["staging-state"] });
      toast.success("Product removed");
    },
    onError: (e: any) => {
      toast.error(e?.message ?? "Failed to remove product");
    },
  });
  const archiveMut = useMutation({
    mutationFn: (id: string) => archiveFn({ data: { id } }),
    throwOnError: false,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-products"] });
      // Spec 016 FR-016-10: a save is visible on this device's storefront at once.
      qc.invalidateQueries({ queryKey: ["storefront"] });
      toast.success("Product archived — hidden from the storefront, not deleted.");
    },
    onError: (e: any) => toast.error(e?.message ?? "Archive failed"),
  });
  const restoreMut = useMutation({
    mutationFn: (id: string) => restoreFn({ data: { id } }),
    throwOnError: false,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-products"] });
      // Spec 016 FR-016-10: a save is visible on this device's storefront at once.
      qc.invalidateQueries({ queryKey: ["storefront"] });
      toast.success("Restored as a draft. Publish separately to go live.");
    },
    onError: (e: any) => toast.error(e?.message ?? "Restore failed"),
  });
  const duplicateMut = useMutation({
    mutationFn: (id: string) => duplicateFn({ data: { id } }),
    throwOnError: false,
    onSuccess: (row: any) => {
      qc.invalidateQueries({ queryKey: ["admin-products"] });
      // Spec 016 FR-016-10: a save is visible on this device's storefront at once.
      qc.invalidateQueries({ queryKey: ["storefront"] });
      toast.success(`Duplicated as ${row?.slug ?? "draft"} — unpublished.`);
    },
    onError: (e: any) => toast.error(e?.message ?? "Duplicate failed"),
  });

  const rawProducts = (data ?? []) as any[];
  const storeScopedProducts = storeFilter === "all"
    ? rawProducts
    : rawProducts.filter((p) => (p.store_slug ?? "ilwir") === storeFilter);
  const filtered = sortMerchantProducts(filterMerchantProducts(
    filter === "pending" ? storeScopedProducts.filter((p) => draftSet.has(p.id)) : storeScopedProducts,
    productSearch,
    productStatus,
    productKind,
  ), productSort);
  const eligibleBulkIds = rawProducts
    .filter((p) => selected.has(p.id) && (merchantBulkRailEligible(p) && merchantProductPaymentKind(p) === "paid"))
    .map((p) => p.id);

  function toggleSelected(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function exportAudit(format: "csv" | "json") {
    if (selected.size === 0) {
      toast.error("Select at least one product first.");
      return;
    }
    setExporting(true);
    try {
      const rows = await Promise.all(
        Array.from(selected).map(async (id: string) => {
          const p = rawProducts.find((x) => x.id === id);
          try {
            const r: any = await auditFn({ data: { id } });
            return {
              product_id: id,
              title: p?.title ?? "",
              slug: p?.slug ?? "",
              ok: r.ok,
              errors: r.counts.errors,
              warnings: r.counts.warnings,
              issues: r.issues ?? [],
            };
          } catch (e: any) {
            return {
              product_id: id,
              title: p?.title ?? "",
              slug: p?.slug ?? "",
              ok: false,
              errors: 1,
              warnings: 0,
              issues: [{ field: "audit", severity: "error", message: e?.message ?? "Audit failed" }],
            };
          }
        }),
      );
      let blob: Blob;
      let filename: string;
      if (format === "json") {
        blob = new Blob([JSON.stringify(rows, null, 2)], { type: "application/json" });
        filename = `ilwir-seo-audit-${new Date().toISOString().slice(0, 10)}.json`;
      } else {
        const esc = (v: any) => `"${String(v ?? "").replace(/"/g, '""')}"`;
        const header = [
          "product_id",
          "title",
          "slug",
          "ok",
          "errors",
          "warnings",
          "field",
          "severity",
          "message",
        ].join(",");
        const lines = [header];
        for (const r of rows) {
          if (r.issues.length === 0)
            lines.push(
              [r.product_id, r.title, r.slug, r.ok, r.errors, r.warnings, "", "", ""]
                .map(esc)
                .join(","),
            );
          else
            for (const iss of r.issues)
              lines.push(
                [
                  r.product_id,
                  r.title,
                  r.slug,
                  r.ok,
                  r.errors,
                  r.warnings,
                  iss.field,
                  iss.severity,
                  iss.message,
                ]
                  .map(esc)
                  .join(","),
              );
        }
        blob = new Blob([lines.join("\n")], { type: "text/csv" });
        filename = `ilwir-seo-audit-${new Date().toISOString().slice(0, 10)}.csv`;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
      toast.success(
        `Exported ${rows.length} product${rows.length === 1 ? "" : "s"} (${format.toUpperCase()})`,
      );
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="p-6 md:p-10">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold text-foreground">Products</h1>
          <p className="text-xs text-muted-foreground">
            Products publish only through readiness checks. Drafts, scheduled releases and QA fixtures remain private until approved.
          </p>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={() =>
              setEditing({
                title: "",
                slug: "",
                description: "",
                price_cents: 0,
                currency: "MYR",
                is_active: false,
              })
            }
            className="flex items-center gap-2 rounded-full bg-emerald-500/20 px-4 py-2 text-sm text-foreground ring-1 ring-emerald-400/30 hover:bg-emerald-500/30"
          >
            <Plus className="h-4 w-4" /> New product
          </button>
        )}
      </div>

      {permsQ.isError && (
        <StoreAdminSurfaceState surfaceId="admin-product-permissions" surfaceName="Product permissions"
          isLoading={false} error={permsQ.error} onRetry={() => void permsQ.refetch()} />
      )}
      {paymentMethods.isError ? (
        <div role="alert" className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          <div>
            <p className="font-semibold">Payment status temporarily unavailable</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Product editing still works. Checkout and payment changes use verified server data, never this failed check.
            </p>
          </div>
          <button type="button" className="min-h-11 rounded-lg border border-border px-3 font-semibold"
            onClick={() => void paymentMethods.refetch()}>Check payment status again</button>
        </div>
      ) : paymentMethods.isLoading ? (
        <p role="status" className="mt-4 text-xs text-muted-foreground">Checking live payment status…</p>
      ) : null}
      {canEdit && (
        <details className="mt-4 rounded-xl border border-border bg-card p-3">
          <summary className="flex min-h-11 cursor-pointer items-center justify-between text-sm font-semibold text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300">
            Import products and supplier sources
            <span aria-hidden="true" className="text-muted-foreground">⌄</span>
          </summary>
          <div className="mt-3 border-t border-border pt-3">
            <p className="mb-3 text-xs text-muted-foreground">
              Imports create private drafts for review. They do not publish new products or alter checkout.
            </p>
            <ImportSourcesPanel
              onCreated={() => {
                qc.invalidateQueries({ queryKey: ["admin-products"] });
                qc.invalidateQueries({ queryKey: ["storefront"] });
              }}
            />
          </div>
        </details>
      )}

      <section aria-label="Product index filters" className="mt-5 flex flex-wrap items-end gap-3 rounded-xl border border-border bg-card p-3 sm:p-4">
        <label className="min-w-0 flex-1 text-xs font-semibold text-muted-foreground">
          Search products or SKUs
          <input
            type="search"
            value={productSearch}
            onChange={(event) => setProductSearch(event.target.value)}
            placeholder="Product name, slug or SKU"
            className="mt-1 block min-h-11 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300"
          />
        </label>
        <label className="text-xs font-semibold text-muted-foreground">
          Store
          <select
            value={storeFilter}
            onChange={(event) => setStoreFilter(event.target.value as "all" | "ilwir" | "littleegyptshop")}
            className="mt-1 block min-h-11 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground sm:w-44"
          >
            <option value="all">All Stores</option>
            <option value="ilwir">ILWIR Sports</option>
            <option value="littleegyptshop">Little Egypt Shop</option>
          </select>
        </label>
        <label className="text-xs font-semibold text-muted-foreground">
          Publication state
          <select
            value={productStatus}
            onChange={(event) => setProductStatus(event.target.value as MerchantProductStatus)}
            className="mt-1 block min-h-11 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground sm:w-52"
          >
            <option value="all">All states</option>
            <option value="published">Published</option>
            <option value="draft">Draft</option>
            <option value="scheduled">Scheduled</option>
            <option value="archived">Archived</option>
            <option value="inactive">Inactive / not public</option>
            <option value="qa">Private QA</option>
          </select>
        </label>
        <label className="text-xs font-semibold text-muted-foreground">
          Product type
          <select
            value={productKind}
            onChange={(event) => setProductKind(event.target.value)}
            className="mt-1 block min-h-11 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground"
          >
            <option value="all">All types</option>
            <option value="physical">Physical</option>
            <option value="digital_download">Digital download</option>
            <option value="power_up">XP / Power-Up</option>
            <option value="external_link">External link</option>
          </select>
        </label>
        <label className="text-xs font-semibold text-muted-foreground">
          Sort by
          <select
            value={productSort}
            onChange={(event) => setProductSort(event.target.value as MerchantProductSort)}
            className="mt-1 block min-h-11 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground"
          >
            <option value="newest">Recently created</option>
            <option value="title">Product name</option>
            <option value="price-low">Listed price: low first</option>
            <option value="price-high">Listed price: high first</option>
          </select>
        </label>
        <span role="status" className="pb-3 text-xs text-muted-foreground">
          {filtered.length} of {rawProducts.length} products
        </span>
      </section>

      <div className="mt-6 flex flex-wrap items-center gap-2">
        {(["all", "pending"] as const).map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`rounded-full px-3 py-1.5 text-xs ring-1 ${filter === f ? "bg-emerald-500/25 text-foreground ring-emerald-400/50" : "bg-card text-muted-foreground ring-emerald-900/50 hover:bg-emerald-500/10"}`}
          >
            {f === "all"
              ? `All (${rawProducts.length})`
              : draftsError
                ? "Content drafts (unavailable)"
                : `Content drafts (${draftSet.size})`}
          </button>
        ))}
        <div className="ml-auto flex items-center gap-2 text-[11px] text-muted-foreground">
          {selected.size > 0 && (
            <>
              <span>{selected.size} selected</span>
              {canEdit && <button
                type="button"
                onClick={() => {setBulkPreview(null);setBulkReceipt(null);setBulkRailsOpen(true);}}
                disabled={bulkRailsMutation.isPending || eligibleBulkIds.length === 0}
                className="rounded-full bg-emerald-500/15 px-3 py-1.5 text-xs text-emerald-200 ring-1 ring-emerald-400/40 hover:bg-emerald-500/25 disabled:opacity-40"
              >
                Payment rails ({eligibleBulkIds.length} eligible)
              </button>}
            </>
          )}
          <button
            onClick={() => void exportMarketplace("tiktok")}
            disabled={parcelExporting !== null}
            title="Download the TikTok Shop batch-upload .xlsx (parcel data required)"
            className="rounded-full bg-amber-400/15 px-3 py-1.5 text-xs text-amber-100 ring-1 ring-amber-300/40 hover:bg-amber-400/25 disabled:opacity-40"
          >
            {parcelExporting === "tiktok" ? "Building…" : "TikTok .xlsx"}
          </button>
          <button
            onClick={() => void exportMarketplace("shopee")}
            disabled={parcelExporting !== null}
            title="Download the Shopee batch-upload .xlsx (parcel data required)"
            className="rounded-full bg-amber-400/15 px-3 py-1.5 text-xs text-amber-100 ring-1 ring-amber-300/40 hover:bg-amber-400/25 disabled:opacity-40"
          >
            {parcelExporting === "shopee" ? "Building…" : "Shopee .xlsx"}
          </button>
          <button
            onClick={() => exportAudit("csv")}
            disabled={exporting || selected.size === 0}
            className="rounded-full bg-sky-500/15 px-3 py-1.5 text-xs text-sky-100 ring-1 ring-sky-400/30 hover:bg-sky-500/25 disabled:opacity-40"
          >
            {exporting ? "Exporting…" : "Export audit · CSV"}
          </button>
          <button
            onClick={() => exportAudit("json")}
            disabled={exporting || selected.size === 0}
            className="rounded-full bg-sky-500/15 px-3 py-1.5 text-xs text-sky-100 ring-1 ring-sky-400/30 hover:bg-sky-500/25 disabled:opacity-40"
          >
            Export · JSON
          </button>
        </div>
      </div>

      <p className="mt-2 text-[11px] text-muted-foreground">
        {selected.size > 0
          ? `Marketplace export: ${selected.size} selected product${selected.size === 1 ? "" : "s"} (published, active, not archived).`
          : "Marketplace export: live physical products only, plus digital listings in the rejected audit. Power-ups, QA, drafts and archives excluded."}{" "}
        Uses the exact TikTok 24 Oct / Shopee 29 Oct 2026 seller templates; category IDs,
        parcel truth, media rights and actual Seller Centre acceptance must still be verified.
      </p>
      {parcelSummary && (
        <p role="status" className="mt-1 text-[11px] text-emerald-200/90">
          {parcelSummary}
        </p>
      )}

      <ReadyChecklist products={rawProducts} pendingCount={draftSet.size} />

      {/* Spec 028 T084 — marketplace readiness for the current selection (or the
          whole catalogue when nothing is selected). */}
      <MarketplacePreflightPanel
        products={rawProducts}
        selectedProductIds={Array.from(selected)}
        className="mt-4"
      />

      <div className="mt-4">
        <StoreAdminSurfaceState
          surfaceId="admin-store-products"
          surfaceName="Products"
          isLoading={isLoading}
          error={error}
          isEmpty={rawProducts.length === 0}
          emptyTitle="No products yet"
          emptyMessage="Create your first product to start building your store catalog."
          onRetry={() => refetch()}
        >
          {filter === "pending" && draftsError ? (
            <div
              role="alert"
              className="flex items-start gap-3 rounded-2xl border border-rose-500/40 bg-rose-500/10 p-5 text-sm text-rose-100"
            >
              <p className="flex-1">
                Couldn&apos;t load pending draft status. The list is not being treated as caught up.
              </p>
              <button
                onClick={() => refetchDrafts()}
                disabled={draftsLoading}
                className="inline-flex items-center gap-1.5 rounded-full border border-rose-400/40 bg-rose-500/20 px-3 py-1 text-xs font-semibold text-rose-100 hover:bg-rose-500/30 disabled:opacity-50"
              >
                Retry
              </button>
            </div>
          ) : filter === "pending" && !productSearch.trim() && productStatus === "all" && filtered.length === 0 ? (
            <p className="rounded-2xl border border-border bg-card p-4 text-sm text-muted-foreground">
              You're all caught up — every product's SEO draft is already live. Nothing to review
              here.
            </p>
          ) : filtered.length === 0 ? (
            <p role="status" className="rounded-xl border border-border bg-card p-5 text-sm text-muted-foreground">
              No products match these filters. Clear the search or choose another publication state.
            </p>
          ) : (
            <>
              <div className="hidden overflow-x-auto rounded-xl border border-border bg-card lg:block">
                <table className="w-full min-w-[920px] border-collapse text-left text-sm">
                  <caption className="sr-only">Admin products and available row actions</caption>
                  <thead className="border-b border-border bg-foreground/5 text-xs text-muted-foreground">
                    <tr>
                      <th scope="col" className="px-3 py-3">Select</th>
                      <th scope="col" className="px-3 py-3">Product</th>
                      <th scope="col" className="px-3 py-3">Publication</th>
                      <th scope="col" className="px-3 py-3">Type</th>
                      <th scope="col" className="px-3 py-3">Payment methods</th>
                      <th scope="col" className="px-3 py-3">Variants and stock</th>
                      <th scope="col" className="px-3 py-3 text-right">Listed price</th>
                      <th scope="col" className="px-3 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {filtered.map((p: any) => (
                      <tr key={p.id} className="hover:bg-foreground/5">
                        <td className="px-3 py-3 align-middle">
                          <input
                            type="checkbox"
                            checked={selected.has(p.id)}
                            onChange={() => toggleSelected(p.id)}
                            aria-label={`Select ${p.title} for bulk actions`}
                            className="h-5 w-5 accent-emerald-500"
                          />
                        </td>
                        <td className="max-w-[300px] px-3 py-3 align-middle">
                          <div className="flex min-w-0 items-center gap-3">
                            <AdminProductThumbnail product={p} />
                            <span className="min-w-0">
                              <span className="flex flex-wrap items-center gap-1.5 break-words font-semibold text-foreground">
                                {p.title}
                                {p.store_slug === "littleegyptshop" && (
                                  <span className="rounded-full border border-[#D79C46]/60 bg-[#0F1F3D] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#F2C56E]">
                                    LES
                                  </span>
                                )}
                              </span>
                              <span className="block break-all text-[11px] text-muted-foreground">{p.slug ?? "No slug"}</span>
                              {p.is_qa_fixture === true && (
                                <span className="text-xs text-amber-200">Private QA fixture</span>
                              )}
                            </span>
                          </div>
                        </td>
                        <td className="px-3 py-3 align-middle">
                          <span className={`rounded-full border px-2 py-1 text-xs ${merchantProductVisibility(p) === "published"
                            ? "border-emerald-500/40 text-emerald-200"
                            : "border-amber-500/40 text-amber-200"}`}>
                            {merchantProductVisibility(p) === "published" ? "Live" : merchantProductVisibility(p).replaceAll("_", " ")}
                          </span>
                          {draftSet.has(p.id) && <span className="mt-2 block text-[11px] text-amber-200">Content draft awaiting review</span>}
                        </td>
                        <td className="px-3 py-3 align-middle text-muted-foreground">
                          <span className="capitalize">{String(p.product_kind ?? "Not specified").replaceAll("_", " ")}</span>
                        </td>
                        <td className="min-w-[160px] px-3 py-3 align-middle">
                          {canEdit ? (
                            <ProductRailControls productId={p.id} catalogPaymentKind={merchantProductPaymentKind(p)} />
                          ) : (
                            <span className="text-xs text-muted-foreground capitalize">{merchantProductPaymentKind(p)}</span>
                          )}
                        </td>
                        <td className="px-3 py-3 align-middle text-muted-foreground">
                          <span>{p.product_variants?.length ?? 0} variants</span>
                          {(p.product_variants?.length ?? 0) > 0 && (
                            <details className="mt-1 max-w-[240px]">
                              <summary className="cursor-pointer text-[11px] text-emerald-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300">
                                View all SKUs and sizes
                              </summary>
                              <ul className="max-h-44 space-y-1 overflow-y-auto text-[11px]">
                                {(p.product_variants ?? []).map((variant: any, index: number) => (
                                  <li key={variant.id ?? index}>{merchantVariantLabel(variant)}</li>
                                ))}
                              </ul>
                            </details>
                          )}
                          {p.product_kind === "physical" && (
                            <span className="mt-1 block text-[11px]">
                              {merchantPhysicalInventory(p)
                                ? `${merchantPhysicalInventory(p)!.onHand} on hand · ${merchantPhysicalInventory(p)!.reserved} reserved · ${merchantPhysicalInventory(p)!.availableSnapshot} unreserved (snapshot)`
                                : "Inventory snapshot unavailable"}
                            </span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 text-right font-semibold tabular-nums text-foreground">
                          {formatListedProductPrice(p.price_cents, p.currency)}
                        </td>
                        <td className="px-3 py-3 align-middle">
                          <div className="flex flex-wrap justify-end gap-1.5">
                            {p.slug && (
                              <Link
                                to="/admin/store/preview/product/$slug"
                                params={{ slug: p.slug }}
                                className="inline-flex min-h-11 items-center rounded-lg border border-border px-3 text-xs text-foreground hover:bg-foreground/5"
                              >
                                Preview
                              </Link>
                            )}
                            {(resolveAdminProductMedia(p).thumbnailUrl || resolveAdminProductMedia(p).videoUrl) && (
                              <button type="button"
                                onClick={() => setMediaFor({ title: p.title, ...resolveAdminProductMedia(p) })}
                                className="inline-flex min-h-11 items-center rounded-lg border border-border px-3 text-xs text-foreground hover:border-emerald-500/50"
                                aria-label={`Preview product media for ${p.title}`}>
                                Media{resolveAdminProductMedia(p).videoUrl ? " · Video" : ""}
                              </button>
                            )}
                            {canEdit && (
                              <>
                                <button type="button" onClick={() => setEditing(p)}
                                  className="min-h-11 rounded-lg border border-emerald-500/40 px-3 text-xs text-emerald-100 hover:bg-emerald-500/10">
                                  Edit
                                </button>
                                <button type="button" onClick={() => {
                                  if (window.confirm(`Duplicate ${p.title} as an unpublished draft?`)) duplicateMut.mutate(p.id);
                                }} disabled={duplicateMut.isPending}
                                  className="min-h-11 rounded-lg border border-border px-3 text-xs text-foreground hover:bg-foreground/5 disabled:opacity-50">
                                  Duplicate
                                </button>
                                <button type="button" onClick={() => {
                                  if (p.status === "archived" || p.archived_at) {
                                    if (window.confirm(`Restore ${p.title} as a private draft?`)) restoreMut.mutate(p.id);
                                  } else if (window.confirm(`Archive ${p.title} and hide it from the storefront?`)) {
                                    archiveMut.mutate(p.id);
                                  }
                                }} disabled={archiveMut.isPending || restoreMut.isPending}
                                  className="min-h-11 rounded-lg border border-amber-500/40 px-3 text-xs text-amber-100 hover:bg-amber-500/10 disabled:opacity-50">
                                  {p.status === "archived" || p.archived_at ? "Restore draft" : "Archive"}
                                </button>
                                {draftSet.has(p.id) && (
                                  <button type="button" onClick={() => setDiffFor({ id: p.id, title: p.title })}
                                    className="min-h-11 rounded-lg border border-emerald-500/40 px-3 text-xs text-emerald-100 hover:bg-emerald-500/10">
                                    Review content draft
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="space-y-3 lg:hidden">
                {filtered.map((p: any) => (
                <div key={p.id} className="rounded-2xl border border-border bg-card">
                  <div className="flex w-full items-start gap-2 p-4">
                    <input
                      type="checkbox"
                      checked={selected.has(p.id)}
                      onChange={() => toggleSelected(p.id)}
                      className="mt-1.5 h-5 w-5 accent-emerald-500"
                      aria-label={`Select ${p.title} for bulk actions`}
                      title="Select for audit export"
                    />
                    <div className="flex min-w-0 flex-1 flex-col items-stretch gap-3">
                      <button
                        type="button"
                        aria-expanded={expanded === p.id}
                        aria-controls={`product-details-${p.id}`}
                        onClick={() => setExpanded(expanded === p.id ? null : p.id)}
                        className="flex w-full min-w-0 items-center gap-3 text-start"
                      >
                        <AdminProductThumbnail product={p} />
                        {expanded === p.id ? (
                          <ChevronDown className="h-4 w-4" />
                        ) : (
                          <ChevronRight className="h-4 w-4" />
                        )}
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center gap-1.5 break-words font-display text-base text-foreground">
                            {p.title}
                            {p.store_slug === "littleegyptshop" && (
                              <span className="rounded-full border border-[#D79C46]/60 bg-[#0F1F3D] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#F2C56E]">
                                LES
                              </span>
                            )}
                          </span>
                          <span className="block text-xs text-muted-foreground">{String(p.product_kind ?? "Type unspecified")} · {p.slug}</span>
                          <span className="block text-xs text-muted-foreground">
                            {formatListedProductPrice(p.price_cents, p.currency)} ·{" "}
                            {p.product_variants?.length ?? 0} variants ·{" "}
                            <span
                              className={
                                p.status === "published"
                                  ? "text-emerald-300"
                                  : p.status === "draft"
                                    ? "text-amber-300"
                                    : "text-muted-foreground"
                              }
                            >
                              {merchantProductVisibility(p) === "published" ? "live" : merchantProductVisibility(p)}
                            </span>
                          </span>
                          {(() => {
                            const missingImage = !resolveAdminProductMedia(p).thumbnailUrl;
                            const hasDraft = draftSet.has(p.id);
                            if (!missingImage && !hasDraft) return null;
                            return (
                              <span className="mt-0.5 block text-[10px] text-amber-300/90">
                                {missingImage && "No image (share preview will use site logo). "}
                                {hasDraft && "Draft FAQ/pillars pending publish."}
                              </span>
                            );
                          })()}
                        </span>
                      </button>
                      <div role="group" aria-label="Primary product actions" className="flex flex-wrap items-center gap-2">
                        {canEdit && (
                          <button type="button" onClick={() => setEditing(p)}
                            className="inline-flex min-h-11 items-center rounded-lg border border-emerald-500/50 bg-emerald-500/15 px-4 text-sm font-semibold text-emerald-100 hover:bg-emerald-500/25 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300">
                            Edit
                          </button>
                        )}
                        {p.slug && (
                          <Link to="/admin/store/preview/product/$slug"
                            params={{ slug: p.slug }}
                            className="inline-flex min-h-11 items-center rounded-lg border border-border px-4 text-sm font-semibold text-foreground hover:bg-foreground/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300">
                            Preview
                          </Link>
                        )}
                        {(resolveAdminProductMedia(p).thumbnailUrl || resolveAdminProductMedia(p).videoUrl) && (
                          <button type="button"
                            onClick={() => setMediaFor({ title: p.title, ...resolveAdminProductMedia(p) })}
                            className="inline-flex min-h-11 items-center rounded-lg border border-border px-3 text-xs text-foreground hover:border-emerald-500/50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300"
                            aria-label={`Preview product media for ${p.title}`}>
                            Media{resolveAdminProductMedia(p).videoUrl ? " · Video" : ""}
                          </button>
                        )}
                      </div>
                      {canEdit && <ProductRailControls productId={p.id} catalogPaymentKind={merchantProductPaymentKind(p)} />}
                      {canEdit && (
                        <div role="group" aria-label="Secondary product actions" className="flex flex-wrap items-center gap-2 border-t border-border/60 pt-3">
                          <button
                            type="button"
                            onClick={() => setAuditFor({ id: p.id, title: p.title })}
                            className="inline-flex min-h-11 items-center rounded-full bg-sky-500/15 px-3 text-xs text-sky-100 ring-1 ring-sky-400/30 hover:bg-sky-500/25"
                            title="Audit SEO fields, FAQ, pillars, images"
                          >
                            Audit SEO
                          </button>
                          {draftSet.has(p.id) && (
                            <button
                              type="button"
                              onClick={() => setDiffFor({ id: p.id, title: p.title })}
                              className="inline-flex min-h-11 items-center rounded-full bg-amber-500/15 px-3 text-xs text-amber-100 ring-1 ring-amber-400/30 hover:bg-amber-500/25"
                              title="Review draft vs live before publishing"
                            >
                              Review &amp; publish
                            </button>
                          )}
                          {p.status === "published" && p.is_active && p.slug && (
                            <Link
                              to="/admin/notifications/campaigns"
                              search={{ productSlug: p.slug, productTitle: p.title }}
                              className="inline-flex min-h-10 items-center rounded-full bg-emerald-500/15 px-3 text-xs font-medium text-foreground ring-1 ring-emerald-400/30 hover:bg-emerald-500/25"
                            >
                              Create promo campaign
                            </Link>
                          )}
                          <GenerateArticleButton productId={p.id} />
                          <button
                            type="button"
                            onClick={() => {
                              if (p.archived_at || p.status === "archived") {
                                if (confirm(`Restore ${p.title} as a draft? It will not go live until you publish.`)) {
                                  restoreMut.mutate(p.id);
                                }
                              } else if (confirm(`Archive ${p.title}? Shoppers will no longer see it.`)) {
                                archiveMut.mutate(p.id);
                              }
                            }}
                            aria-label={p.archived_at || p.status === "archived" ? `Restore ${p.title} as draft` : `Archive ${p.title}`}
                            className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-full p-1.5 ring-1 ${
                              !(p.archived_at || p.status === "archived")
                                ? "bg-amber-500/15 text-amber-200 ring-amber-400/30 hover:bg-amber-500/25"
                                : "bg-emerald-500/15 text-emerald-200 ring-emerald-400/30 hover:bg-emerald-500/25"
                            }`}
                            title={p.archived_at || p.status === "archived" ? `Restore ${p.title} as draft` : `Archive ${p.title}`}
                          >
                            {p.archived_at || p.status === "archived" ? (
                              <ArchiveRestore className="h-4 w-4" />
                            ) : (
                              <Archive className="h-4 w-4" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (confirm(`Duplicate ${p.title}? The copy is unpublished and gets a new slug.`)) {
                                duplicateMut.mutate(p.id);
                              }
                            }}
                            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full bg-sky-500/15 p-1.5 text-sky-200 ring-1 ring-sky-400/30 hover:bg-sky-500/25"
                            title={`Duplicate ${p.title}`}
                            aria-label={`Duplicate ${p.title}`}
                          >
                            <Copy className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (
                                confirm(
                                  `Delete ${p.title}? Products with orders cannot be deleted — they must be archived.`,
                                )
                              ) {
                                remove.mutate(p.id);
                              }
                            }}
                            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full bg-rose-500/15 p-1.5 text-rose-200 ring-1 ring-rose-400/30 hover:bg-rose-500/25"
                            title={`Delete ${p.title} (refused if it has orders)`}
                            aria-label={`Delete ${p.title}`}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                  {expanded === p.id && (
                    <div id={`product-details-${p.id}`}>
                      {canEdit && <ProductMediaSlots productId={p.id} />}<ProductDetails product={p} />
                    </div>
                  )}
                </div>
              ))}
            </div>
            </>
          )}
        </StoreAdminSurfaceState>
      </div>

      <Dialog open={mediaFor !== null} onOpenChange={(open) => { if (!open) setMediaFor(null); }}>
        <DialogContent className="max-h-[90dvh] w-[calc(100vw-2rem)] max-w-2xl overflow-y-auto rounded-2xl border border-border bg-card">
          <DialogTitle className="font-display text-lg">Product media · {mediaFor?.title}</DialogTitle>
          <DialogDescription>Preview the currently attached product photo or video. No media changes are made here.</DialogDescription>
          {mediaFor && (
            <AdminProductMediaViewer
              key={`${mediaFor.videoUrl ?? ""}:${mediaFor.thumbnailUrl ?? ""}`}
              title={mediaFor.title}
              videoUrl={mediaFor.videoUrl}
              thumbnailUrl={mediaFor.thumbnailUrl}
            />
          )}
        </DialogContent>
      </Dialog>
      {auditFor && (
        <AuditModal
          productId={auditFor.id}
          productTitle={auditFor.title}
          onClose={() => setAuditFor(null)}
        />
      )}
      {diffFor && (
        <PublishDiffModal
          productId={diffFor.id}
          productTitle={diffFor.title}
          getDraft={getDraft}
          liveProduct={rawProducts.find((p) => p.id === diffFor.id)}
          onClose={() => setDiffFor(null)}
          onPublish={async () => {
            try {
              await publishContent({ data: { id: diffFor.id } });
              toast.success("Draft content published — live on storefront.");
              qc.invalidateQueries({ queryKey: ["admin-products"] });
      // Spec 016 FR-016-10: a save is visible on this device's storefront at once.
      qc.invalidateQueries({ queryKey: ["storefront"] });
              qc.invalidateQueries({ queryKey: ["admin-product-draft-ids"] });
              setDiffFor(null);
            } catch (err: any) {
              toast.error(err?.message ?? "Publish failed");
            }
          }}
        />
      )}

      {editing && (
        <ProductDialog
          editing={editing}
          onCancel={() => setEditing(null)}
          onSave={handleSave}
          onSaveComplete={() => setEditing(null)}
          saving={save.isPending}
          error={(save.error as any)?.message}
        />
      )}

      {bulkRailsOpen && (
        <Dialog open onOpenChange={(open) => { if (!open && !bulkRailsMutation.isPending) setBulkRailsOpen(false); }}>
          <DialogContent
            className="max-h-[90dvh] w-[calc(100vw-2rem)] max-w-md overflow-y-auto rounded-2xl border border-border bg-card p-5 shadow-2xl"
            onEscapeKeyDown={(event) => { if (bulkRailsMutation.isPending) event.preventDefault(); }}
            onInteractOutside={(event) => { if (bulkRailsMutation.isPending) event.preventDefault(); }}
          >
            <DialogTitle className="font-display text-lg font-bold text-foreground">
              Update Payment Rails
            </DialogTitle>
            <DialogDescription className="mt-1 text-xs text-muted-foreground">
              Applying only to <span className="text-foreground font-semibold font-mono">{eligibleBulkIds.length}</span> eligible published, non-QA product(s) of {selected.size} selected. Other states are excluded.
            </DialogDescription>

            <div className="mt-4 space-y-3">
              {/* HitPay */}
              <label className="flex min-h-11 items-center justify-between rounded-xl border border-border/60 bg-card/40 p-3 cursor-pointer">
                <div>
                  <span className="text-xs font-medium text-foreground block">HitPay (Cards, FPX, E-Wallets)</span>
                  <span className="text-[10px] text-muted-foreground">Digital gateway payment processing</span>
                  {bulkRails.hitpay && !hitpayReady && (
                    <span className="mt-1 inline-block rounded-full bg-amber-500/15 px-2 py-0.5 text-[9px] font-medium text-amber-300 border border-amber-500/30">
                      Enabled · Not configured
                    </span>
                  )}
                </div>
                <input
                  type="checkbox"
                  checked={bulkRails.hitpay}
                  disabled={!!bulkPreview||bulkRailsMutation.isPending}
                  onChange={(e) => setBulkRails({ ...bulkRails, hitpay: e.target.checked })}
                  className="h-5 w-5 rounded border-border accent-emerald-500"
                />
              </label>

              {/* WhatsApp */}
              <label className="flex min-h-11 items-center justify-between rounded-xl border border-border/60 bg-card/40 p-3 cursor-pointer">
                <div>
                  <span className="text-xs font-medium text-foreground block">WhatsApp (Manual Order Desk)</span>
                  <span className="text-[10px] text-muted-foreground">Direct host/buyer chat negotiation</span>
                  {bulkRails.whatsapp && !whatsappReady && (
                    <span className="mt-1 inline-block rounded-full bg-amber-500/15 px-2 py-0.5 text-[9px] font-medium text-amber-300 border border-amber-500/30">
                      Enabled · Not configured
                    </span>
                  )}
                </div>
                <input
                  type="checkbox"
                  checked={bulkRails.whatsapp}
                  disabled={!!bulkPreview||bulkRailsMutation.isPending}
                  onChange={(e) => setBulkRails({ ...bulkRails, whatsapp: e.target.checked })}
                  className="h-5 w-5 rounded border-border accent-emerald-500"
                />
              </label>

              {/* DuitNow */}
              <label className="flex min-h-11 items-center justify-between rounded-xl border border-border/60 bg-card/40 p-3 cursor-pointer">
                <div>
                  <span className="text-xs font-medium text-foreground block">DuitNow QR + OCR</span>
                  <span className="text-[10px] text-muted-foreground">Direct QR transfer with receipt OCR</span>
                  {bulkRails.duitnow && !duitnowReady && (
                    <span className="mt-1 inline-block rounded-full bg-amber-500/15 px-2 py-0.5 text-[9px] font-medium text-amber-300 border border-amber-500/30">
                      Enabled · Not configured
                    </span>
                  )}
                </div>
                <input
                  type="checkbox"
                  checked={bulkRails.duitnow}
                  disabled={!!bulkPreview||bulkRailsMutation.isPending}
                  onChange={(e) => setBulkRails({ ...bulkRails, duitnow: e.target.checked })}
                  className="h-5 w-5 rounded border-border accent-emerald-500"
                />
              </label>
            </div>

            {eligibleBulkIds.length>10&&<p role="alert" className="text-xs text-amber-200">Select at most 10 products per batch.</p>}
            {(bulkReceipt?[...bulkReceipt.items,...(bulkPreview?.items??[]).filter(item=>!bulkReceipt.items.some(receipt=>receipt.product_id===item.product_id))]:bulkPreview?.items)?.map(item=><div key={item.product_id} className="mt-2 rounded border p-2 text-xs break-words">
              <strong>{rawProducts.find(p=>p.id===item.product_id)?.title??item.product_id}</strong>
              {item.error&&<p role="alert">{item.error}</p>}
              {item.result?.state==="preview"&&<><p>{item.result.proposed.rails.filter(r=>r.effective).map(r=>r.rail).join(", ")||"No effective rails"}</p>{item.result.blockers.map(b=><p key={b} role="alert">{b}</p>)}</>}
              {item.result?.state==="confirmed"&&<p>Audit {item.result.audit_id} ? {item.result.read_back}</p>}
            </div>)}
            <div className="mt-6 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setBulkRailsOpen(false)}
                disabled={bulkRailsMutation.isPending}
                className="rounded-full border border-border px-4 py-1.5 text-xs text-muted-foreground hover:text-foreground"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={submitBulkRails}
                disabled={bulkRailsMutation.isPending || eligibleBulkIds.length === 0 || eligibleBulkIds.length>10 || !canEdit || !!bulkReceipt || (!!bulkPreview&&!bulkPreview.items.some(i=>i.result?.state==="preview"&&i.result.blockers.length===0))}
                className="rounded-full bg-emerald-500 px-4 py-1.5 text-xs font-semibold text-emerald-950 hover:bg-emerald-400 disabled:opacity-50 flex items-center gap-1.5"
              >
                {bulkRailsMutation.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {bulkReceipt?"Completed":bulkPreview?"Confirm eligible changes":"Preview selected products"}
              </button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
