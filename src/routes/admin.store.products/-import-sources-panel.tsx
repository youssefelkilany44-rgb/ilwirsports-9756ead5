import { useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { getProductImageUploadUrl, addProductImage } from "@/lib/admin.functions";
import { StoreImageDrop } from "@/components/admin/StoreImageDrop";
import {
  importProductsFromApify,
  importProductFromUrl,
  saveImportDraft,
  saveStructuredAgentImportDraft,
  rehostImageToStore,
  polishProductCopy,
  generateProductContent,
} from "@/lib/product-import.functions";
import { brandImageForStore } from "@/lib/brand-image.functions";
import { Download, Copy, Loader2, Sparkles, Trash2 } from "lucide-react";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";
import { inputCls } from "./-constants";
import { defaultImageAlt } from "@/lib/store-product-editor";
import { copyTextWithFallback } from "@/lib/clipboard";
import { APIFY_DATASET_AGENT_PROMPT } from "@/lib/apify-agent-prompt";
import { parseAgentProductJson, isSafePublicImportUrl } from "@/lib/product-import-agent-json";

export type SingleImportPreview = {
  source_url: string;
  title: string;
  description: string;
  price_cents: number | null;
  currency: string;
  brand: string;
  product_type: string;
  gtin: string;
  mpn: string;
  images: string[];
  benefits: string[];
  seo_title: string;
  seo_description: string;
  degraded: boolean;
  message: string | null;
  provider: string;
  attempts: Array<{
    stage: string;
    status: "success" | "skipped" | "failed";
    detail: string;
  }>;
  recovery: string[];
  variants: Array<{
    size: string | null;
    color: string | null;
    sku: string | null;
    price_cents: number | null;
    stock: number | null;
    raw_options?: Record<string, string>;
  }>;
  confidence: number;
  extractor: string | null;
};

/** Plain-language recovery buttons. Admins never read machine jargon. */
const RECOVERY_LABELS: Record<string, string> = {
  retry_browser_import: "Retry with browser import",
  retry_firecrawl_import: "Try Firecrawl product reader",
  upload_images: "Upload product images",
  import_dataset_advanced: "Import dataset (Advanced)",
  enter_manually: "Enter manually",
};

/** What the admin sees while a marketplace import runs. */
const IMPORT_STAGES = [
  "Opening the listing…",
  "Reading product details…",
  "Reading variations…",
  "Preparing media…",
  "Creating a private draft…",
];

export function ImportSourcesPanel({ onCreated }: { onCreated: () => void }) {
  const apifyFn = useServerFn(importProductsFromApify);
  const importUrlFn = useServerFn(importProductFromUrl);
  const draftFn = useServerFn(saveImportDraft);
  const structuredDraftFn = useServerFn(saveStructuredAgentImportDraft);
  const brandFn = useServerFn(brandImageForStore);
  const polishFn = useServerFn(polishProductCopy);
  const addImg = useServerFn(addProductImage);
  const getUpload = useServerFn(getProductImageUploadUrl);

  const [apifyUrl, setApifyUrl] = useState("");
  const [agentJson, setAgentJson] = useState("");
  const [reviewedAgentJson, setReviewedAgentJson] = useState("");
  const [apifyLoading, setApifyLoading] = useState(false);
  const [items, setItems] = useState<any[] | null>(null);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [autoPolish, setAutoPolish] = useState(false);
  const importRequestIds = useRef(new Map<number, string>());
  const [datasetMediaRights, setDatasetMediaRights] = useState(false);
  const [creating, setCreating] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);

  const [singleUrl, setSingleUrl] = useState("");
  const [singleLoading, setSingleLoading] = useState(false);
  const [stageIndex, setStageIndex] = useState(0);

  const [singleSaving, setSingleSaving] = useState(false);
  const [singleMediaRights, setSingleMediaRights] = useState(false);
  const [singlePreview, setSinglePreview] = useState<SingleImportPreview | null>(null);
  const [singleRequestId, setSingleRequestId] = useState<string | null>(null);

  async function fetchApify() {
    if (!apifyUrl) return;
    setApifyLoading(true);
    setItems(null);
    setPicked(new Set());
    setDatasetMediaRights(false);
    importRequestIds.current.clear();
    try {
      const r: any = await apifyFn({ data: { url: apifyUrl, limit: 60 } });
      const nextItems = Array.isArray(r.items) ? r.items : [];
      setItems(nextItems);
      setPicked(
        new Set(
          nextItems.flatMap((item: any, i: number) =>
            typeof item?.title === "string" && item.title.trim() ? [i] : [],
          ),
        ),
      );
      if (!nextItems.length) toast.warning(r.message || "No items in dataset");
      else toast.success(`Fetched ${nextItems.length} items`);
    } catch (e: any) {
      toast.error(e?.message || "Apify import failed");
    } finally {
      setApifyLoading(false);
    }
  }

  function reviewAgentJson() {
    try {
      const rows = parseAgentProductJson(agentJson);
      setReviewedAgentJson(agentJson);
      importRequestIds.current.clear();
      setItems(rows);
      setPicked(new Set(rows.map((_, i) => i)));
      setDatasetMediaRights(false);
      // Preserve extracted supplier facts unless the owner opts back into AI copy editing.
      setAutoPolish(false);
      toast.success(
        `Loaded ${rows.length} structured JSON draft${rows.length === 1 ? "" : "s"}. Verify source facts before saving.`,
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Invalid agent JSON");
    }
  }

  async function createSelected() {
    if (!items || picked.size === 0) return;
    const selected = Array.from(picked).filter((i) => Boolean(items[i]));
    const chosen = selected.filter(
      (i) => typeof items[i].title === "string" && items[i].title.trim().length > 0,
    );
    if (chosen.length === 0) {
      toast.error("Select at least one imported row with a verified title");
      return;
    }
    if (chosen.length < selected.length) {
      toast.warning("Rows without a verified title were skipped");
    }
    setCreating(true);
    setProgress({ done: 0, total: chosen.length });
    let ok = 0;
    const failed = new Set<number>();
    for (const rowIndex of chosen) {
      const it = items[rowIndex];
      try {
        let copy: any = {
          title: it.title,
          description: it.description ?? "",
          seo_title: null as string | null,
          seo_description: null as string | null,
          benefits: [] as string[],
        };
        if (autoPolish && !it.agent_import) {
          try {
            const p: any = await polishFn({
              data: {
                title: it.title || "",
                description: it.description || "",
                brand: it.brand || "",
              },
            });
            copy = {
              title: p.title || copy.title,
              description: p.description || copy.description,
              seo_title: p.seo_title || null,
              seo_description: p.seo_description || null,
              benefits: Array.isArray(p.benefits) ? p.benefits : [],
            };
          } catch {
            /* fail-soft: keep raw */
          }
        }
        // Both advanced dataset and structured JSON share the private draft authority.
        // Never let a supplier price become an ILWIR retail selling price.
        if (it.agent_import && reviewedAgentJson !== agentJson) {
          throw new Error("JSON changed after preview; Review JSON again before saving.");
        }
        let requestId = importRequestIds.current.get(rowIndex);
        if (!requestId) {
          requestId = crypto.randomUUID();
          importRequestIds.current.set(rowIndex, requestId);
        }
        if (!it.agent_import && !isSafePublicImportUrl(it.source_url)) {
          throw new Error("Source product URL missing or unsafe. Review the supplier listing.");
        }
        const saved: any = it.agent_import
          ? await structuredDraftFn({ data: { rawJson: reviewedAgentJson, rowIndex, requestId } })
          : await draftFn({
              data: {
                requestId,
                url: it.source_url,
                title: copy.title,
                description: copy.description || null,
                supplierPriceCents: typeof it.price_cents === "number" ? it.price_cents : null,
                currency: it.currency || null,
                images: Array.isArray(it.images)
                  ? it.images.filter(isSafePublicImportUrl).slice(0, 8)
                  : [],
                brandClaim: it.brand || null,
                variants: Array.isArray(it.variants)
                  ? it.variants.map((v: any) => ({
                      size: v.size ?? null,
                      color: v.color ?? null,
                      sku: v.sku ?? null,
                      price_cents: v.price_cents ?? null,
                      stock: v.stock ?? null,
                      gtin: v.gtin ?? null,
                      mpn: v.mpn ?? null,
                      raw_options: v.raw_options ?? {},
                      source_variant_id: v.source_variant_id ?? null,
                    }))
                  : [],
                extractor: "apify_dataset",
              },
            });
        const pid = saved?.id;
        // Third-party pictures cannot be copied, reframed or rehosted
        // merely because a crawler found them. Only reuse with confirmed rights.
        if (pid && datasetMediaRights && Array.isArray(it.images)) {
          let pos = 1;
          for (const url of it.images.filter(isSafePublicImportUrl).slice(0, 6)) {
            try {
              const b: any = await brandFn({ data: { url } });
              const plainPos = pos++;
              await addImg({
                data: {
                  product_id: pid,
                  url: b.plainUrl,
                  position: plainPos,
                  alt: defaultImageAlt(saved?.title ?? copy.title, plainPos),
                },
              });
              if (b.brandedUrl) {
                const brandedPos = pos++;
                await addImg({
                  data: {
                    product_id: pid,
                    url: b.brandedUrl,
                    position: brandedPos,
                    alt: `${defaultImageAlt(saved?.title ?? copy.title, brandedPos)} (ILWIR branded)`.slice(
                      0,
                      200,
                    ),
                  },
                });
              }
            } catch {
              /* fail-soft per image */
            }
          }
        }
        ok++;
      } catch (e: any) {
        failed.add(rowIndex);
        toast.error(`Failed: ${it.title?.slice(0, 40)} — ${e?.message ?? "error"}`);
      }
      setProgress((prev) => (prev ? { ...prev, done: prev.done + 1 } : prev));
    }
    setCreating(false);
    setProgress(null);
    if (failed.size > 0) {
      // Keep each failed row and its stable request ID recoverable after a lost response.
      setPicked(failed);
      toast.warning(
        `${ok} draft${ok === 1 ? "" : "s"} saved; ${failed.size} row${failed.size === 1 ? "" : "s"} need retry.`,
      );
    } else {
      setItems(null);
      setPicked(new Set());
      setApifyUrl("");
      toast.success(`Created ${ok} private draft${ok === 1 ? "" : "s"}`);
    }
    if (ok > 0) onCreated();
  }

  async function fetchSingle(preferredExtractor?: string) {
    if (!singleUrl) return;
    setSingleLoading(true);
    setSinglePreview(null);
    setSingleRequestId(null);
    setSingleMediaRights(false);
    setStageIndex(0);
    // Progress the admin can read: what we are doing, not which library does it.
    const stageTimer = setInterval(
      () => setStageIndex((i) => Math.min(i + 1, IMPORT_STAGES.length - 1)),
      3500,
    );
    try {
      const r: any = await importUrlFn({
        data: { url: singleUrl, ...(preferredExtractor ? { preferredExtractor } : {}) },
      });

      // AI copy polish is opt-in. Raw sourced facts are the default preview.
      let copy: any = {
        title: r.title,
        description: r.description,
        seo_title: null,
        seo_description: null,
        benefits: [],
      };
      try {
        // Never ask AI to manufacture a product from a fully unreadable URL.
        if (!autoPolish || (!r.title && !r.description)) throw new Error("Use raw source copy");
        const p: any = await polishFn({
          data: { title: r.title || "", description: r.description || "", brand: r.brand || "" },
        });
        copy = {
          title: p.title || copy.title,
          description: p.description || copy.description,
          seo_title: p.seo_title || null,
          seo_description: p.seo_description || null,
          benefits: Array.isArray(p.benefits) ? p.benefits : [],
        };
      } catch {
        /* fail-soft */
      }
      setSinglePreview({
        source_url: r.source_url || singleUrl,
        title: copy.title || r.title || "",
        description: copy.description || r.description || "",
        price_cents: typeof r.price_cents === "number" ? r.price_cents : null,
        currency: r.currency || "MYR",
        brand: r.brand || "",
        product_type: r.product_type || "",
        gtin: r.gtin || "",
        mpn: r.mpn || "",
        images: Array.isArray(r.images) ? r.images.slice(0, 6) : [],
        benefits: copy.benefits,
        seo_title: copy.seo_title || "",
        seo_description: copy.seo_description || "",
        degraded: Boolean(r.degraded),
        message: r.message || null,
        provider: r.provider || "generic",
        attempts: Array.isArray(r.attempts) ? r.attempts : [],
        recovery: Array.isArray(r.recovery) ? r.recovery : [],
        variants: Array.isArray(r.canonical?.variants) ? r.canonical.variants : [],
        confidence: Number(r.canonical?.confidence ?? 0),
        extractor: r.canonical?.extractor ?? null,
      });
      if (!r.title && !r.description && !r.images?.length) {
        toast.warning("Source checked — choose a recovery path in the import report");
      } else {
        toast.success("Import preview ready — review before saving");
      }
    } catch (e: any) {
      toast.error(e?.message || "Import failed");
    } finally {
      clearInterval(stageTimer);
      setSingleLoading(false);
    }
  }

  async function saveSingleDraft() {
    if (!singlePreview) return;
    if (!singlePreview.title.trim()) {
      toast.error("Add a product title before saving the draft");
      return;
    }
    setSingleSaving(true);
    try {
      const requestId = singleRequestId ?? crypto.randomUUID();
      if (!singleRequestId) setSingleRequestId(requestId);
      const saved: any = await draftFn({
        data: {
          requestId,
          url: singlePreview.source_url,
          title: singlePreview.title.trim(),
          description: singlePreview.description.trim() || null,
          supplierPriceCents: singlePreview.price_cents,
          currency: singlePreview.currency.trim().toUpperCase() || null,
          images: singlePreview.images.filter(isSafePublicImportUrl),
          brandClaim: singlePreview.brand || null,
          productType: singlePreview.product_type || null,
          gtin: singlePreview.gtin || null,
          mpn: singlePreview.mpn || null,
          variants: singlePreview.variants.map((v) => ({
            size: v.size,
            color: v.color,
            sku: v.sku,
            price_cents: v.price_cents,
            stock: v.stock,
            gtin: null,
            mpn: null,
            raw_options: v.raw_options ?? {},
            source_variant_id: null,
          })),
          confidence: singlePreview.confidence,
          extractor: singlePreview.extractor,
        },
      });
      const pid = saved?.id;
      let copiedImages = 0;
      if (pid && singleMediaRights) {
        let pos = 1;
        for (const url of singlePreview.images.filter(isSafePublicImportUrl)) {
          try {
            const branded: any = await brandFn({ data: { url } });
            const plainPos = pos++;
            await addImg({
              data: {
                product_id: pid,
                url: branded.plainUrl,
                position: plainPos,
                alt: defaultImageAlt(singlePreview.title, plainPos),
              },
            });
            copiedImages++;
            if (branded.brandedUrl) {
              const brandedPos = pos++;
              await addImg({
                data: {
                  product_id: pid,
                  url: branded.brandedUrl,
                  position: brandedPos,
                  alt: `${defaultImageAlt(singlePreview.title, brandedPos)} (ILWIR branded)`.slice(
                    0,
                    200,
                  ),
                },
              });
              copiedImages++;
            }
          } catch {
            // Preserve the draft when one remote image is blocked or disappears.
          }
        }
      }
      setSingleRequestId(null);
      onCreated();
      setSingleUrl("");
      setSinglePreview(null);
      setSingleMediaRights(false);
      toast.success(
        copiedImages > 0
          ? `Draft saved with ${copiedImages} stored image${copiedImages === 1 ? "" : "s"}`
          : "Draft saved — add product media before publishing",
      );
    } catch (e: any) {
      toast.error(e?.message || "Couldn't save import draft");
    } finally {
      setSingleSaving(false);
    }
  }

  async function getPreviewUploadUrl(ext: string, opts?: { contentType?: string; size?: number }) {
    return await getUpload({ data: { ext, ...(opts ?? {}) } as any });
  }

  return (
    <div className="mt-6 grid gap-4 md:grid-cols-2">
      {/* Advanced fallback — optional dataset or agent-produced JSON */}
      <div className="order-2 rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4">
        <div className="flex items-center gap-2 text-[11px] uppercase tracking-widest text-amber-200/80">
          <Download className="h-3.5 w-3.5" /> Advanced: Agent JSON / Apify dataset
        </div>
        <p className="mt-1 text-[11px] text-amber-200/60">
          No Apify account required. Paste agent-produced structured JSON, or use an authorised
          public dataset URL as a fallback.
        </p>
        <details
          className="mt-2 rounded-lg border border-amber-500/20 bg-black/20 p-3 text-xs text-amber-100/80"
          data-testid="apify-import-help"
        >
          <summary className="cursor-pointer font-semibold text-amber-200">
            How to get the JSON URL with an AI agent
          </summary>
          <ol className="mt-2 list-decimal space-y-1.5 pl-4 leading-relaxed">
            <li>
              Give your agent the public product URL and the structured prompt below. Prefer
              verifiable JSON-LD, supplier API or connected Firecrawl; use a permitted open-source
              extractor only where authorised.
            </li>
            <li>
              Paste the resulting structured JSON in the box below and select Review JSON. No Apify
              account or URL is needed.
            </li>
            <li>
              Optional Apify fallback: paste a public dataset items URL such as{" "}
              <code className="break-all">
                https://api.apify.com/v2/datasets/ID/items?format=json
              </code>{" "}
              into Fetch, inspect fields, then save inactive drafts.
            </li>
          </ol>
          <p className="mt-2 text-[11px] text-amber-200/70">
            Private/authenticated datasets need an approved, expiring share method. Never paste API
            keys or access tokens into URLs or public chats. Some marketplaces cannot be imported
            without supplier authorization.
          </p>
          <button
            type="button"
            onClick={async () => {
              const ok = await copyTextWithFallback(APIFY_DATASET_AGENT_PROMPT);
              ok
                ? toast.success("Agent prompt copied")
                : toast.error("Could not copy the agent prompt");
            }}
            className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-full border border-amber-400/40 px-4 text-xs font-semibold text-amber-200 hover:bg-amber-500/10"
          >
            <Copy className="h-4 w-4" aria-hidden="true" />
            Copy agent prompt
          </button>
        </details>
        <div className="mt-3 space-y-2 rounded-lg border border-amber-500/20 p-3">
          <label htmlFor="agent-product-json" className="text-xs font-semibold text-amber-100">
            Agent JSON fallback (ChatGPT · Gemini · Antigravity)
          </label>
          <textarea
            id="agent-product-json"
            value={agentJson}
            onChange={(e) => setAgentJson(e.target.value)}
            rows={4}
            maxLength={250000}
            placeholder={
              '{"schema_version":"ilwir.product-import.v1","source":{"url":"https://supplier.example/product"},"products":[{"source_url":"https://supplier.example/product","title":"Verified product title","price_cents":null,"currency":"MYR"}]}'
            }
            className={`${inputCls} w-full min-w-0 resize-y font-mono text-[11px]`}
          />
          <button
            type="button"
            onClick={reviewAgentJson}
            disabled={!agentJson.trim()}
            className="min-h-11 rounded-full bg-amber-500/20 px-4 text-xs text-amber-100 ring-1 ring-amber-400/40 disabled:opacity-50"
          >
            Review JSON as inactive drafts
          </button>
          <p className="text-[10px] text-muted-foreground">
            JSON is previewed locally and revalidated server-side on saving. Source variants remain
            private with zero sellable stock; verify prices, identifiers, and image rights before
            publishing.
          </p>
        </div>
        <div className="mt-3 flex gap-2">
          <input
            value={apifyUrl}
            onChange={(e) => {
              setApifyUrl(e.target.value);
              setItems(null);
              setPicked(new Set());
              setDatasetMediaRights(false);
            }}
            placeholder="https://api.apify.com/v2/datasets/…/items?format=json"
            className={`${inputCls} flex-1`}
          />
          <button
            type="button"
            onClick={fetchApify}
            disabled={apifyLoading || !apifyUrl}
            className="rounded-full bg-amber-500/20 px-4 py-2 text-xs text-amber-100 ring-1 ring-amber-400/40 hover:bg-amber-500/30 disabled:opacity-50"
          >
            {apifyLoading ? "Fetching…" : "Fetch"}
          </button>
        </div>

        {items && (
          <div className="mt-3 max-h-72 overflow-y-auto rounded-xl border border-amber-500/20 bg-card p-2">
            {items.length === 0 && <p className="p-2 text-xs text-amber-200/60">No items.</p>}
            {items.map((it: any, i: number) => (
              <label
                key={i}
                className="flex cursor-pointer items-start gap-2 rounded-lg p-2 hover:bg-amber-500/5"
              >
                <input
                  type="checkbox"
                  checked={picked.has(i)}
                  onChange={(e) => {
                    setDatasetMediaRights(false);
                    setPicked((prev) => {
                      const next = new Set(prev);
                      if (e.target.checked) next.add(i);
                      else next.delete(i);
                      return next;
                    });
                  }}
                  className="mt-1 accent-amber-400"
                />
                {it.images?.[0] ? (
                  <img
                    src={it.images[0]}
                    alt=""
                    className="h-10 w-10 rounded object-cover"
                    loading="lazy"
                  />
                ) : (
                  <div className="grid h-10 w-10 shrink-0 place-items-center rounded bg-amber-500/10 text-[9px] text-amber-200/60">
                    no img
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs text-amber-50">
                    {it.title || <span className="text-amber-300">Missing title</span>}
                  </p>
                  <p className="text-[10px] text-amber-200/50">
                    {it.currency} {((it.price_cents ?? 0) / 100).toFixed(2)} ·{" "}
                    {it.images?.length ?? 0} img
                  </p>
                  {(() => {
                    const missing: string[] = [];
                    if (!it.title) missing.push("title");
                    if (!it.description) missing.push("description");
                    if (!it.price_cents) missing.push("price");
                    if (!it.images?.length) missing.push("images");
                    return missing.length ? (
                      <p className="mt-0.5 text-[10px] text-amber-300/80">
                        Missing: {missing.join(" · ")}
                      </p>
                    ) : (
                      <p className="mt-0.5 text-[10px] text-emerald-300/70">
                        All fields ok — saves as draft
                      </p>
                    );
                  })()}
                </div>
              </label>
            ))}
          </div>
        )}

        {items && items.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 text-[11px] text-amber-200/80">
              <input
                type="checkbox"
                checked={autoPolish}
                onChange={(e) => setAutoPolish(e.target.checked)}
                className="accent-amber-400"
              />
              <DiamondIcon className="h-3 w-3" /> Optional AI copy polish (URL/Apify only; JSON
              saved from verified source)
            </label>
            <label className="flex w-full items-start gap-2 text-[11px] leading-relaxed text-amber-100/80">
              <input
                type="checkbox"
                checked={datasetMediaRights}
                onChange={(e) => setDatasetMediaRights(e.target.checked)}
                className="mt-0.5 accent-amber-400"
              />
              I own or have permission to rehost and ILWIR-brand the source images for all selected
              products. Without this, drafts save without copying third-party photos.
            </label>
            <button
              type="button"
              onClick={createSelected}
              disabled={creating || picked.size === 0}
              className="ml-auto rounded-full bg-emerald-500 px-4 py-2 text-xs font-semibold text-emerald-950 hover:bg-emerald-400 disabled:opacity-50"
            >
              {creating
                ? `Creating ${progress?.done ?? 0}/${progress?.total ?? 0}…`
                : `Import ${picked.size} as drafts`}
            </button>
          </div>
        )}
      </div>

      {/* Preferred one-link import, first in the visual layout */}
      <div className="order-1 rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-4">
        <div className="flex items-center gap-2 text-[11px] uppercase tracking-widest text-muted-foreground/80">
          <Download className="h-3.5 w-3.5" /> One-link product import (recommended)
        </div>
        <p className="mt-1 text-[11px] text-muted-foreground">
          URL → safe extraction → optional AI-assisted copy → rights review → private editable
          draft. Nothing publishes automatically.
        </p>
        <div className="mt-2 flex min-w-0 flex-col gap-2 sm:flex-row">
          <input
            value={singleUrl}
            onChange={(e) => {
              setSingleUrl(e.target.value);
              setSinglePreview(null);
              setSingleMediaRights(false);
            }}
            placeholder="https://brand.com/products/…"
            className={`${inputCls} min-w-0 flex-1`}
          />
          <button
            type="button"
            onClick={() => void fetchSingle()}
            disabled={singleLoading || singleSaving || !singleUrl}
            className="min-h-11 shrink-0 rounded-full bg-emerald-500/20 px-4 py-2 text-xs text-foreground ring-1 ring-emerald-400/40 hover:bg-emerald-500/30 disabled:opacity-50"
          >
            {singleLoading ? IMPORT_STAGES[stageIndex] : "Fetch preview"}
          </button>
        </div>
        <label className="mt-2 flex items-center gap-2 text-[11px] text-muted-foreground">
          <input
            type="checkbox"
            checked={autoPolish}
            onChange={(e) => setAutoPolish(e.target.checked)}
            className="accent-emerald-400"
          />
          Optional AI copy polishing — verify every suggested product claim before saving
        </label>
        <p className="mt-2 text-[10px] text-muted-foreground">
          Public HTML / product JSON-LD first. Firecrawl is optional and needs both an authorised
          project connection and working server-side import configuration. Protected
          Shopee/Lazada/Temu pages may return 429: use Agent JSON instead, not a CAPTCHA bypass or
          invented facts.
        </p>
        <button
          type="button"
          onClick={async () => {
            const copied = await copyTextWithFallback(APIFY_DATASET_AGENT_PROMPT);
            copied
              ? toast.success("Structured product-import agent prompt copied")
              : toast.error("Could not copy the agent prompt");
          }}
          className="mt-2 inline-flex min-h-11 items-center gap-2 rounded-full border border-emerald-400/30 px-4 text-xs text-foreground hover:bg-emerald-500/10"
        >
          <Copy className="h-4 w-4" aria-hidden="true" />
          Copy structured AI agent prompt
        </button>
        <button
          type="button"
          onClick={() => void fetchSingle("firecrawl_product")}
          disabled={singleLoading || singleSaving || !singleUrl}
          className="mt-2 min-h-11 rounded-full border border-emerald-400/30 px-4 py-2 text-xs text-foreground hover:bg-emerald-500/10 disabled:opacity-50"
          data-testid="firecrawl-product-preview"
        >
          Try Firecrawl product preview (public URL)
        </button>

        {singlePreview && (
          <div className="mt-4 min-w-0 border-t border-emerald-500/20 pt-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-foreground">Review imported draft</p>
                <p className="mt-0.5 break-all text-[10px] text-muted-foreground">
                  Source: {singlePreview.source_url}
                </p>
                <p className="mt-1 text-[9px] uppercase tracking-widest text-emerald-300/70">
                  {singlePreview.provider} pipeline
                </p>
              </div>
              <span className="rounded-full border border-emerald-400/25 bg-emerald-400/10 px-2.5 py-1 text-[9px] font-semibold uppercase tracking-widest text-muted-foreground">
                Draft only
              </span>
            </div>

            {(singlePreview.degraded || singlePreview.message) && (
              <p className="mt-3 rounded-lg border border-amber-400/25 bg-amber-400/10 px-3 py-2 text-[11px] text-amber-100">
                {singlePreview.message ||
                  "The source blocked part of the import. Review every field before saving."}
              </p>
            )}

            {singlePreview.variants.length > 0 && (
              <div className="mt-3 rounded-xl border border-emerald-500/15 bg-black/25 p-3">
                <p className="text-[9px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                  Variations read from the source ({singlePreview.variants.length})
                </p>
                <ul className="mt-2 grid gap-1 text-[10px] text-foreground/75">
                  {singlePreview.variants.slice(0, 12).map((v, index) => (
                    <li key={`${v.sku ?? index}`} className="truncate">
                      {[v.size, v.color, v.sku].filter(Boolean).join(" · ") || "Unnamed variation"}
                      {Object.entries(v.raw_options ?? {}).length > 0 && (
                        <span className="text-muted-foreground">
                          {" "}
                          ·{" "}
                          {Object.entries(v.raw_options ?? {})
                            .map(([k, val]) => `${k}: ${val}`)
                            .join(", ")}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-[10px] text-amber-200/80">
                  Stock is not imported — confirm real stock for each variation before publishing.
                </p>
              </div>
            )}

            {singlePreview.recovery.length > 0 && (
              <div className="mt-3 rounded-xl border border-amber-400/25 bg-amber-400/5 p-3">
                <p className="text-[9px] font-semibold uppercase tracking-[0.18em] text-amber-200">
                  We couldn't fully read this listing
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {singlePreview.recovery.map((action) => (
                    <button
                      key={action}
                      type="button"
                      onClick={() => {
                        if (action === "retry_browser_import") void fetchSingle("apify_actor");
                        else if (action === "retry_firecrawl_import")
                          void fetchSingle("firecrawl_product");
                        else if (action === "upload_images" || action === "enter_manually")
                          toast.info("Fill in the fields below and attach your own photos.");
                        else if (action === "import_dataset_advanced")
                          toast.info("Use the dataset importer panel above (advanced).");
                      }}
                      className="min-h-11 rounded-full bg-amber-400/15 px-4 py-2 text-[11px] font-semibold text-amber-100 ring-1 ring-amber-300/40 hover:bg-amber-400/25"
                    >
                      {RECOVERY_LABELS[action] ?? action}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {singlePreview.attempts.length > 0 && (
              <details className="mt-3 rounded-xl border border-emerald-500/15 bg-black/25 p-3">
                <summary className="cursor-pointer text-[9px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                  Advanced diagnostics
                </summary>
                <p className="mt-2 text-[10px] text-muted-foreground">
                  Source: {singlePreview.provider} · reader: {singlePreview.extractor ?? "none"} ·
                  confidence: {Math.round(singlePreview.confidence * 100)}%
                </p>
                <div className="mt-2 grid gap-2">
                  {singlePreview.attempts.map((attempt, index) => (
                    <div
                      key={`${attempt.stage}-${index}`}
                      className="grid grid-cols-[0.55rem_minmax(0,1fr)] items-start gap-2"
                    >
                      <span
                        className={`mt-1 h-2 w-2 rounded-full ${
                          attempt.status === "success"
                            ? "bg-emerald-400"
                            : attempt.status === "skipped"
                              ? "bg-amber-300"
                              : "bg-rose-400"
                        }`}
                        aria-hidden
                      />
                      <p className="min-w-0 text-[10px] leading-relaxed text-foreground/70">
                        <span className="font-semibold capitalize text-foreground">
                          {attempt.stage.replaceAll("_", " ")}
                        </span>{" "}
                        · {attempt.detail}
                      </p>
                    </div>
                  ))}
                </div>
              </details>
            )}

            <div className="mt-3 grid min-w-0 gap-3">
              <label className="min-w-0 text-[10px] uppercase tracking-widest text-muted-foreground">
                Product title
                <input
                  value={singlePreview.title}
                  onChange={(e) =>
                    setSinglePreview((prev) => (prev ? { ...prev, title: e.target.value } : prev))
                  }
                  className={`${inputCls} mt-1 w-full min-w-0 normal-case tracking-normal`}
                />
              </label>
              <label className="min-w-0 text-[10px] uppercase tracking-widest text-muted-foreground">
                Description
                <textarea
                  value={singlePreview.description}
                  onChange={(e) =>
                    setSinglePreview((prev) =>
                      prev ? { ...prev, description: e.target.value } : prev,
                    )
                  }
                  rows={4}
                  className={`${inputCls} mt-1 w-full min-w-0 resize-y normal-case tracking-normal`}
                />
              </label>
              <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_7rem]">
                <label className="min-w-0 text-[10px] uppercase tracking-widest text-muted-foreground">
                  Supplier price (reference only — not the ILWIR selling price)
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={
                      singlePreview.price_cents == null
                        ? ""
                        : (singlePreview.price_cents / 100).toString()
                    }
                    onChange={(e) =>
                      setSinglePreview((prev) =>
                        prev
                          ? {
                              ...prev,
                              price_cents:
                                e.target.value === ""
                                  ? null
                                  : Math.max(0, Math.round(Number(e.target.value) * 100)),
                            }
                          : prev,
                      )
                    }
                    className={`${inputCls} mt-1 w-full min-w-0 normal-case tracking-normal`}
                  />
                </label>
                <label className="min-w-0 text-[10px] uppercase tracking-widest text-muted-foreground">
                  Currency
                  <input
                    value={singlePreview.currency}
                    maxLength={3}
                    onChange={(e) =>
                      setSinglePreview((prev) =>
                        prev ? { ...prev, currency: e.target.value.toUpperCase() } : prev,
                      )
                    }
                    className={`${inputCls} mt-1 w-full min-w-0 uppercase tracking-normal`}
                  />
                </label>
              </div>
              <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-3">
                {(
                  [
                    ["Product type", "product_type"],
                    ["GTIN", "gtin"],
                    ["MPN", "mpn"],
                  ] as const
                ).map(([label, key]) => (
                  <label
                    key={key}
                    className="min-w-0 text-[10px] uppercase tracking-widest text-muted-foreground"
                  >
                    {label}
                    <input
                      value={singlePreview[key]}
                      onChange={(e) =>
                        setSinglePreview((prev) =>
                          prev ? { ...prev, [key]: e.target.value } : prev,
                        )
                      }
                      className={`${inputCls} mt-1 w-full min-w-0 normal-case tracking-normal`}
                    />
                  </label>
                ))}
              </div>
            </div>

            <div className="mt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[10px] uppercase tracking-widest text-muted-foreground">
                  Selected media
                </p>
                <span className="text-[10px] text-muted-foreground">
                  {singlePreview.images.length} source image
                  {singlePreview.images.length === 1 ? "" : "s"}
                </span>
              </div>
              {singlePreview.images.length > 0 ? (
                <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-6">
                  {singlePreview.images.map((url, index) => (
                    <div
                      key={`${url}-${index}`}
                      className="group relative aspect-square min-w-0 overflow-hidden rounded-lg border border-emerald-400/20 bg-card"
                    >
                      <img
                        src={url}
                        alt={`Imported product view ${index + 1}`}
                        className="h-full w-full object-cover"
                        loading="lazy"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setSinglePreview((prev) =>
                            prev
                              ? { ...prev, images: prev.images.filter((_, i) => i !== index) }
                              : prev,
                          )
                        }
                        className="absolute right-1 top-1 grid h-7 w-7 place-items-center rounded-full bg-black/80 text-white ring-1 ring-white/20 hover:bg-rose-500"
                        aria-label={`Remove imported image ${index + 1}`}
                        title="Remove image"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-2 rounded-lg border border-amber-400/25 bg-amber-400/10 px-3 py-2 text-[11px] text-amber-100">
                  This marketplace did not expose a usable public image. Upload the real product
                  photos below; ILWIR keeps the draft inactive until its media and price are ready.
                </p>
              )}
              <div className="mt-3 rounded-xl border border-emerald-400/20 bg-card p-3">
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-foreground">
                  Add real product photos
                </p>
                <p className="mt-1 text-[10px] leading-relaxed text-foreground/55">
                  Fast recovery for Shopee, AliExpress, and other login-protected pages. Images are
                  compressed, stored in ILWIR, and remain draft-only.
                </p>
                <div className="mt-3">
                  <StoreImageDrop
                    getSignedUrl={getPreviewUploadUrl}
                    onUploaded={({ publicUrl }) => {
                      setSinglePreview((prev) =>
                        prev && !prev.images.includes(publicUrl)
                          ? { ...prev, images: [...prev.images, publicUrl].slice(0, 8) }
                          : prev,
                      );
                    }}
                    multiple
                    label="Drop product photos here or choose from your device"
                  />
                </div>
              </div>
            </div>

            <label className="mt-4 flex items-start gap-2 rounded-xl border border-amber-400/20 p-3 text-xs leading-relaxed text-foreground/75">
              <input
                type="checkbox"
                checked={singleMediaRights}
                onChange={(e) => setSingleMediaRights(e.target.checked)}
                className="mt-0.5 accent-amber-400"
              />
              I own or have permission to reuse, store and ILWIR-brand these images. Otherwise, save
              the private draft without copying source photos and add licensed images later.
            </label>
            <div className="mt-4 grid gap-1 text-[10px] text-foreground/60">
              <p>
                Source images are copied and ILWIR-branded only after media rights confirmation.
                Otherwise, the private draft saves without source images.
              </p>
              <p>ILWIR copy and SEO fields are prepared for review in the full product editor.</p>
              <p>
                Variants are not invented. Add real size, color, stock, shipping, and identifiers
                after saving.
              </p>
              {singlePreview.brand && <p>Source brand retained for audit: {singlePreview.brand}</p>}
              {(singlePreview.price_cents == null || singlePreview.price_cents <= 0) && (
                <p className="text-amber-200">
                  Supplier cost is unknown. Set ILWIR retail price separately in the full editor
                  before publishing.
                </p>
              )}
            </div>

            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setSinglePreview(null)}
                disabled={singleSaving}
                className="min-h-11 rounded-full border border-white/10 px-4 py-2 text-xs text-white/70 hover:bg-white/5 disabled:opacity-50"
              >
                Discard preview
              </button>
              <button
                type="button"
                onClick={saveSingleDraft}
                disabled={singleSaving || !singlePreview.title.trim()}
                className="min-h-11 rounded-full bg-emerald-400 px-5 py-2 text-xs font-semibold text-emerald-950 shadow-[0_10px_30px_rgba(52,211,153,0.2)] hover:bg-emerald-300 disabled:opacity-50"
              >
                {singleSaving ? "Saving draft…" : "Save as draft"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
