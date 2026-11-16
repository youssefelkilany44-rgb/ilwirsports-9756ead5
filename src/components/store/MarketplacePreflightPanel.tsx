/**
 * MarketplacePreflightPanel.tsx (Spec 028 T084)
 *
 * Preflight readiness panel for marketplace batch uploads (TikTok Shop / Shopee).
 * Displays per-product readiness chips:
 *  - 4:5 image >= 1200px (or valid main image metadata)
 *  - price_cents > 0
 *  - SKU present
 *  - Valid parcel dimensions/weight (W/L/W/H in positive numbers)
 *  - Marketplace category code (TikTok / Shopee)
 *
 * Provides batch export buttons that generate official seller-centre
 * workbooks with an included "Rejected" sheet for any non-conforming SKUs.
 *
 * Note: Must be mounted in `admin.store.products.tsx` by LZ via bus request.
 */
import React, { useState, useMemo } from "react";
import {
  FileSpreadsheet,
  CheckCircle2,
  AlertCircle,
  XCircle,
  Download,
  Loader2,
  ChevronDown,
  ChevronUp,
  Package,
  Layers,
  Image as ImageIcon,
  DollarSign,
  Tag,
  AlertTriangle,
} from "lucide-react";
import { getParcel, needsParcel } from "@/lib/store/parcel";
import { exportStoreParcels } from "@/lib/store/parcel-export.functions";
import { buildOfficialMarketplaceDownload, saveMarketplaceWorkbook } from "@/lib/store/client-marketplace-export";
import { summarizeMarketplaceReadiness } from "@/lib/store/marketplace-readiness-summary";
import { filterPublishedMarketplaceCandidates } from "@/lib/store/marketplace-catalog-scope";

export type MarketplacePreflightProduct = {
  id: string;
  title: string;
  slug?: string | null;
  status?: string | null;
  is_active?: boolean | null;
  archived_at?: string | null;
  draft_of?: string | null;
  publish_at?: string | null;
  catalog_visible?: boolean | null;
  product_kind?: string | null;
  fulfillment_type?: string | null;
  requires_package?: boolean | null;
  price_cents?: number | null;
  currency?: string | null;
  primary_image?: string | null;
  primary_media?: string | null;
  product_images?: Array<{ url?: string | null; position?: number | null }>;
  metadata?: Record<string, any> | null;
  weight_g?: number | null;
  length_cm?: number | null;
  width_cm?: number | null;
  height_cm?: number | null;
  product_variants?: Array<{
    id?: string | null;
    sku?: string | null;
    size?: string | null;
    color?: string | null;
    stock?: number | null;
    price_cents?: number | null;
    weight_g?: number | null;
    length_cm?: number | null;
    width_cm?: number | null;
    height_cm?: number | null;
  }>;
};

export type MarketplacePreflightPanelProps = {
  products?: MarketplacePreflightProduct[];
  selectedProductIds?: string[];
  className?: string;
};

type ProductAudit = {
  id: string;
  title: string;
  isPhysical: boolean;
  imageOk: boolean;
  imageHint: string;
  priceOk: boolean;
  priceHint: string;
  skuOk: boolean;
  skuHint: string;
  parcelOk: boolean;
  parcelHint: string;
  categoryOk: boolean;
  categoryHint: string;
  readyForTikTok: boolean;
  readyForShopee: boolean;
  overallReady: boolean;
};

export const MarketplacePreflightPanel: React.FC<MarketplacePreflightPanelProps> = ({
  products = [],
  selectedProductIds,
  className = "",
}) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const [exportingFormat, setExportingFormat] = useState<"tiktok" | "shopee" | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [lastExportSummary, setLastExportSummary] = useState<string | null>(null);

  // Scope to selected or all products
  const scopedProducts = useMemo(() => {
    const live = filterPublishedMarketplaceCandidates(products);
    if (selectedProductIds && selectedProductIds.length > 0) {
      const set = new Set(selectedProductIds);
      return live.filter((p) => set.has(p.id));
    }
    return live;
  }, [products, selectedProductIds]);

  // Run preflight audits on scoped products
  const audits = useMemo<ProductAudit[]>(() => {
    return scopedProducts.map((p) => {
      const isPhysical = p.product_kind === "physical" && needsParcel({ ...p, fulfillment_type: "physical" });
      const meta = (p.metadata ?? {}) as Record<string, any>;

      // 1. Image check: valid HTTPS URL + 4:5 >= 1200x1500px dimensions check when recorded
      const mainImageUrl =
        p.primary_image ||
        (p.product_images && p.product_images.length > 0 ? p.product_images[0]?.url : null) ||
        p.primary_media;
      const isHttps = typeof mainImageUrl === "string" && /^https:\/\//i.test(mainImageUrl.trim());
      const dim = meta.image_dimensions ?? meta.main_image_dimensions;
      const hasDim =
        dim &&
        typeof dim.width === "number" &&
        typeof dim.height === "number" &&
        dim.width > 0 &&
        dim.height > 0;
      const resOk = !hasDim || (dim.width >= 1200 && dim.height >= 1500);
      const ratioOk = !hasDim || Math.abs(dim.width / dim.height - 0.8) <= 0.05;
      const imageOk = Boolean(isHttps && resOk && ratioOk);
      const imageHint = !isHttps
        ? "Image: missing HTTPS"
        : !resOk
        ? `Image: ${dim.width}×${dim.height} (<1200×1500)`
        : !ratioOk
        ? `Image: not 4:5 (${dim.width}×${dim.height})`
        : "4:5 ≥1200px";

      // 2. Price check: price_cents > 0
      const priceCents = p.price_cents;
      const priceOk = typeof priceCents === "number" && priceCents > 0;
      const priceHint = priceOk ? `MYR ${(priceCents / 100).toFixed(2)}` : "Missing or zero price";

      // 3. SKU check: at least one variant with non-empty SKU
      const variants = p.product_variants ?? [];
      const hasRealSku = variants.some((v) => Boolean(v.sku && v.sku.trim()));
      const skuOk = hasRealSku;
      const skuHint = hasRealSku ? `${variants.length} SKU(s)` : "No valid variant SKU";

      // 4. Parcel check: weight and dimensions present and positive
      const parcelRes = getParcel({ ...p, fulfillment_type: isPhysical ? "physical" : "digital" });
      const parcelOk = !isPhysical || parcelRes.parcel !== null;
      const parcelHint = !isPhysical
        ? "Digital (exempt)"
        : parcelRes.parcel
        ? `${parcelRes.parcel.weight_g}g (${parcelRes.parcel.length_cm}×${parcelRes.parcel.width_cm}×${parcelRes.parcel.height_cm}cm)`
        : `Missing: ${parcelRes.missing.join(", ")}`;

      // 5. Category code check
      const tiktokCat = meta.marketplace?.tiktok?.category_id
        ?? meta.marketplace?.tiktok?.category_code ?? meta.tiktok_category_id;
      const shopeeCat = meta.marketplace?.shopee?.category_id
        ?? meta.marketplace?.shopee?.category_code ?? meta.shopee_category_id;
      const validCategory = (value: unknown): boolean =>
        /^\d{3,24}$/.test(typeof value === "number" && Number.isSafeInteger(value)
          ? String(value) : typeof value === "string" ? value.trim() : "");
      const tiktokCategoryOk = validCategory(tiktokCat);
      const shopeeCategoryOk = validCategory(shopeeCat);
      const categoryOk = tiktokCategoryOk && shopeeCategoryOk;
      const categoryHint = !isPhysical
        ? "Digital — marketplace approval required"
        : [
          tiktokCategoryOk ? `TikTok ${tiktokCat}` : "TikTok category missing",
          shopeeCategoryOk ? `Shopee ${shopeeCat}` : "Shopee category missing",
        ].join(" · ");

      const readyForTikTok = Boolean(isPhysical && imageOk && priceOk && skuOk && parcelOk && tiktokCategoryOk);
      const readyForShopee = Boolean(isPhysical && imageOk && priceOk && skuOk && parcelOk && shopeeCategoryOk);
      const overallReady = readyForTikTok || readyForShopee;

      return {
        id: p.id,
        title: p.title,
        isPhysical,
        imageOk,
        imageHint,
        priceOk,
        priceHint,
        skuOk,
        skuHint,
        parcelOk,
        parcelHint,
        categoryOk,
        categoryHint,
        readyForTikTok,
        readyForShopee,
        overallReady,
      };
    });
  }, [scopedProducts]);

  const summary = useMemo(() => summarizeMarketplaceReadiness(audits), [audits]);

  const handleExport = async (format: "tiktok" | "shopee") => {
    setExportingFormat(format);
    setExportError(null);
    setLastExportSummary(null);
    try {
      const res = await exportStoreParcels({
        data: {
          format,
          product_ids: selectedProductIds?.length ? selectedProductIds : undefined,
          delivery: "browser",
        },
      });

      if (res.ok && res.rawRows && res.keyedRows) {
        const officialBytes = await buildOfficialMarketplaceDownload(format, res);
        saveMarketplaceWorkbook(officialBytes, res.filename);
        setLastExportSummary(
          res.rowCount === 0
            ? `Downloaded ${res.filename}: no upload-ready ${format === "tiktok" ? "TikTok Shop" : "Shopee"} rows. ${res.rejectedCount} product/variant rows are in the Rejected sheet with reasons. Fix those fields before uploading to Seller Centre.`
            : `Downloaded ${res.filename}: ${res.rowCount} upload-ready row(s), ${res.rejectedCount} rejected row(s) in the Rejected sheet. Seller Centre acceptance still needs verification.`,
        );
      } else {
        setExportError("Export did not return workbook content.");
      }
    } catch (err) {
      setExportError(err instanceof Error ? err.message : String(err));
    } finally {
      setExportingFormat(null);
    }
  };

  return (
    <div
      className={`rounded-xl border border-zinc-800 bg-[#0c0d10] p-4 text-zinc-200 shadow-2xl transition-all ${className}`}
    >
      {/* Header bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
            <FileSpreadsheet className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-sm font-semibold tracking-wide text-zinc-100 uppercase">
              Marketplace Preflight & Batch Export — Live Catalog
            </h3>
            <p className="text-xs text-zinc-400">
              Only published live products. QA, archives, drafts and XP boosts excluded.
            </p>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleExport("tiktok")}
            disabled={exportingFormat !== null || summary.total === 0}
            className="flex min-h-11 items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3.5 py-2 text-xs font-medium text-zinc-200 hover:border-zinc-500 hover:bg-zinc-800 disabled:opacity-50 transition-colors"
          >
            {exportingFormat === "tiktok" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-400" />
            ) : (
              <Download className="h-3.5 w-3.5 text-emerald-400" />
            )}
            TikTok .xlsx
          </button>

          <button
            type="button"
            onClick={() => handleExport("shopee")}
            disabled={exportingFormat !== null || summary.total === 0}
            className="flex min-h-11 items-center gap-1.5 rounded-lg border border-amber-900/40 bg-amber-950/20 px-3.5 py-2 text-xs font-medium text-amber-200 hover:border-amber-700 hover:bg-amber-950/40 disabled:opacity-50 transition-colors"
          >
            {exportingFormat === "shopee" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-400" />
            ) : (
              <Download className="h-3.5 w-3.5 text-amber-400" />
            )}
            Shopee .xlsx
          </button>

          <button
            type="button"
            onClick={() => setIsExpanded(!isExpanded)}
            aria-expanded={isExpanded}
            aria-label={isExpanded ? "Collapse audit details" : "Expand audit details"}
            className="flex min-h-11 min-w-11 items-center justify-center rounded-lg p-2 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
            title={isExpanded ? "Collapse audit details" : "Expand audit details"}
          >
            {isExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
        </div>
      </div>

      <div role="note" className="mt-3 space-y-1 rounded-lg border border-amber-800/40 bg-amber-900/10 p-3 text-xs leading-5 text-amber-100/85">
        <p className="font-semibold text-amber-200">What the downloaded workbook contains</p>
        <p>
          Only validated product/variant rows enter the upload-ready sheet. Products that
          are missing prices, valid images, SKUs, parcel details or marketplace category
          codes go into the <strong>Rejected</strong> sheet with reasons—not silently dropped.
        </p>
        <p>
          Product images are exported as verified links, not embedded picture files.
          Seller Centre may require approved category templates and images uploaded to
          its own Media Centre. An XLSX download is not confirmation of a successful seller import.
        </p>
      </div>

      {/* Readiness metrics badges */}
      <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
        <div className="rounded-lg border border-zinc-800/80 bg-zinc-900/60 p-2.5">
          <div className="text-zinc-400">Scoped Products</div>
          <div className="mt-1 text-base font-bold text-zinc-100">{summary.total}</div>
        </div>

        <div className="rounded-lg border border-emerald-950/60 bg-emerald-950/20 p-2.5">
          <div className="text-emerald-400">TikTok Ready</div>
          <div className="mt-1 text-base font-bold text-emerald-300">
            {summary.readyTikTok} <span className="text-xs text-zinc-500 font-normal">/ {summary.total}</span>
          </div>
        </div>

        <div className="rounded-lg border border-amber-950/60 bg-amber-950/20 p-2.5">
          <div className="text-amber-400">Shopee Ready</div>
          <div className="mt-1 text-base font-bold text-amber-300">
            {summary.readyShopee} <span className="text-xs text-zinc-500 font-normal">/ {summary.total}</span>
          </div>
        </div>

        <div className="rounded-lg border border-rose-950/60 bg-rose-950/20 p-2.5">
          <div className="text-rose-400">Has Rejection Risk</div>
          <div className="mt-1 text-base font-bold text-rose-300">
            {summary.rejected}{" "}
            <span className="text-[10px] text-zinc-500 font-normal">(sent to Rejected sheet)</span>
          </div>
        </div>
      </div>

      {/* Export status alert / error */}
      {exportError && (
        <div className="mt-3 flex items-center gap-2 rounded-lg border border-rose-900/50 bg-rose-950/30 p-2.5 text-xs text-rose-300">
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
          <span>{exportError}</span>
        </div>
      )}

      {lastExportSummary && (
        <div className="mt-3 flex items-center gap-2 rounded-lg border border-emerald-900/50 bg-emerald-950/30 p-2.5 text-xs text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
          <span>{lastExportSummary}</span>
        </div>
      )}

      {/* Expandable Per-Product Audit List */}
      {isExpanded && (
        <div className="mt-4 space-y-2 border-t border-zinc-800/80 pt-3">
          <div className="text-xs font-medium uppercase tracking-wider text-zinc-400">
            Per-Product Preflight Readiness Checklist
          </div>

          <div className="max-h-72 overflow-y-auto space-y-2 pr-1">
            {audits.length === 0 ? (
              <div className="py-4 text-center text-xs text-zinc-500">No products in scope</div>
            ) : (
              audits.map((a) => (
                <div
                  key={a.id}
                  className="rounded-lg border border-zinc-800/60 bg-zinc-900/40 p-2.5 text-xs transition-colors hover:border-zinc-700"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-zinc-200 truncate">{a.title}</span>
                    <div className="flex items-center gap-1 shrink-0">
                      {a.readyForTikTok && (
                        <span className="rounded bg-emerald-500/10 px-1.5 py-0.5 text-[10px] text-emerald-400 border border-emerald-500/30">
                          TikTok
                        </span>
                      )}
                      {a.readyForShopee && (
                        <span className="rounded bg-amber-500/10 px-1.5 py-0.5 text-[10px] text-amber-400 border border-amber-500/30">
                          Shopee
                        </span>
                      )}
                      {!a.readyForTikTok && !a.readyForShopee && (
                        <span className="rounded bg-rose-500/10 px-1.5 py-0.5 text-[10px] text-rose-400 border border-rose-500/30">
                          Refused
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Readiness Chips */}
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {/* Image Chip */}
                    <span
                      className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] border ${
                        a.imageOk
                          ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                          : "border-rose-500/30 bg-rose-500/10 text-rose-300"
                      }`}
                      title={a.imageHint}
                    >
                      <ImageIcon className="h-3 w-3" />
                      {a.imageHint}
                    </span>

                    {/* Price Chip */}
                    <span
                      className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] tabular-nums border ${
                        a.priceOk
                          ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                          : "border-rose-500/30 bg-rose-500/10 text-rose-300"
                      }`}
                      title={a.priceHint}
                    >
                      <DollarSign className="h-3 w-3" />
                      {a.priceOk ? a.priceHint : "Price: 0"}
                    </span>

                    {/* SKU Chip */}
                    <span
                      className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] tabular-nums border ${
                        a.skuOk
                          ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                          : "border-rose-500/30 bg-rose-500/10 text-rose-300"
                      }`}
                      title={a.skuHint}
                    >
                      <Tag className="h-3 w-3" />
                      {a.skuOk ? a.skuHint : "SKU: missing"}
                    </span>

                    {/* Parcel Chip */}
                    <span
                      className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] tabular-nums border ${
                        a.parcelOk
                          ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                          : "border-rose-500/30 bg-rose-500/10 text-rose-300"
                      }`}
                      title={a.parcelHint}
                    >
                      <Package className="h-3 w-3" />
                      {a.parcelOk ? "Parcel: valid" : "Parcel: missing"}
                    </span>

                    {/* Category Code Chip */}
                    <span
                      className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] border ${
                        a.categoryOk
                          ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                          : "border-rose-500/30 bg-rose-500/10 text-rose-300"
                      }`}
                      title={a.categoryHint}
                    >
                      <Layers className="h-3 w-3" />
                      {a.categoryOk ? `Category: ${a.categoryHint}` : "Category: missing"}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default MarketplacePreflightPanel;
