import { FreeRewardControls } from "./-free-reward-controls";
import { ProductRailControls } from "./-product-rail-controls";
import { useState, useEffect, useMemo, useRef } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  getProductImageUploadUrl,
  getStoreAssetUploadUrl,
  publishProductContent,
  upsertProductDraftContent,
  getProductDraftContent,
  listPendingDraftProductIds,
  validateProductImage,
  ensureProductPoster,
  addProductImage,
  listProductDigitalAssets,
} from "@/lib/admin.functions";
import {
  importProductFromUrl,
  polishProductCopy,
  generateProductContent,
  rehostImageToStore,
} from "@/lib/product-import.functions";
import {
  saveProductAiDraft,
  listProductAiDrafts,
  deleteProductAiDraft,
  logProductDraftEvent,
} from "@/lib/product-drafts.functions";
import { brandImageForStore } from "@/lib/brand-image.functions";
import { listCollections } from "@/lib/store-admin.functions";
import { validateJsonLd } from "@/lib/seo-jsonld-validate";
import { getProductFeedDiff } from "@/lib/product-feed-diff.functions";
import { StoreImageDrop } from "@/components/admin/StoreImageDrop";
import { StoreVideoDrop } from "@/components/admin/StoreVideoDrop";
import { MerchantArtworkPicker } from "@/components/admin/MerchantArtworkPicker";
import { ProductVideo } from "@/components/store/ProductVideo";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";
import {
  Plus,
  Trash2,
  ChevronDown,
  ChevronRight,
  Star,
  ArrowLeft,
  ArrowRight,
  Download,
  Image as ImageIcon,
  Loader2,
  Sparkles,
  History as HistoryIcon,
  RotateCcw,
} from "lucide-react";
import { SeoPreviewPanel } from "./-seo-preview-panel";
import { DigitalAssetPanel } from "./-digital-asset-panel";
import { LicenseCodePanel } from "./-license-code-panel";
import { mergeLicenseCodeProductMetadata } from "./-license-code-metadata";
import { PublishReadinessPanel } from "./-publish-readiness-panel";
import { evaluatePublishReadiness } from "@/lib/store-product-truth";
import type { SingleImportPreview } from "./-import-sources-panel";
import { inputCls } from "./-constants";
import { saveProductWithContent } from "@/lib/store-product-save";
import { defaultImageAlt, wasErrorToasted } from "@/lib/store-product-editor";
import { visibleProductFields, type ProductFieldId } from "@/lib/product-field-visibility";
import { ProductInputEditor } from "./-product-input-editor";
import { ProductPublicationConfirmation } from "./-product-publication-confirmation";

export function ProductDialog({
  editing,
  onCancel,
  onSave,
  onSaveComplete,
  saving,
  error,
}: {
  editing: any;
  onCancel: () => void;
  onSave: (v: any) => Promise<any>;
  onSaveComplete: () => void;
  saving: boolean;
  error?: string;
}) {
  const persistedProductIdRef = useRef<string | null>(editing.id ?? null);
  const [persistedProductId, setPersistedProductId] = useState<string | null>(editing.id ?? null);
  const [persistedProduct, setPersistedProduct] = useState(editing);
  const listColls = useServerFn(listCollections);
  const importFn = useServerFn(importProductFromUrl);
  const rehostFn = useServerFn(rehostImageToStore);
  const brandFn = useServerFn(brandImageForStore);
  const polishFn = useServerFn(polishProductCopy);
  const genFn = useServerFn(generateProductContent);
  const addImg = useServerFn(addProductImage);
  const getUpload = useServerFn(getProductImageUploadUrl);
  const upsertDraft = useServerFn(upsertProductDraftContent);
  const validateImg = useServerFn(validateProductImage);
  const saveHistory = useServerFn(saveProductAiDraft);
  const listHistory = useServerFn(listProductAiDrafts);
  const deleteHistory = useServerFn(deleteProductAiDraft);
  const logDraftEvent = useServerFn(logProductDraftEvent);
  const feedDiffFn = useServerFn(getProductFeedDiff);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [jsonLdWarnings, setJsonLdWarnings] = useState<string[]>([]);
  const [jsonLdErrors, setJsonLdErrors] = useState<string[]>([]);
  const [warningsAcked, setWarningsAcked] = useState(false);
  const [feedDiffReport, setFeedDiffReport] = useState<{
    channels: Record<
      string,
      { title?: string; price?: string; availability?: string; warnings: string[] }
    >;
    storefront?: { title?: string; price?: string; stock?: number } | null;
    totalWarnings: number;
  } | null>(null);
  const [runningValidations, setRunningValidations] = useState(false);
  // Double-submit guard for the whole save flow (validation, feed diff, save,
  // image rehost) — `saving` alone only covers the product upsert.
  const [submitting, setSubmitting] = useState<"draft" | "publish" | null>(null);
  const submittingRef = useRef(false);
  const [publicationTarget, setPublicationTarget] = useState<string | null>(null);
  const [publicationOpen, setPublicationOpen] = useState(false);
  const [publicationReview, setPublicationReview] = useState(0);
  const [publicationPending, setPublicationPending] = useState(false);
  const [publicationUnresolved, setPublicationUnresolved] = useState(false);
  const [restoreConfirm, setRestoreConfirm] = useState<any | null>(null);
  const [preRestoreV, setPreRestoreV] = useState<any | null>(null);
  const [compareIds, setCompareIds] = useState<[string | null, string | null]>([null, null]);
  const qcInner = useQueryClient();
  const { data: historyRows, refetch: refetchHistory } = useQuery({
    queryKey: ["product-ai-drafts", persistedProductId ?? "new"],
    queryFn: () =>
      persistedProductId
        ? listHistory({ data: { product_id: persistedProductId } })
        : Promise.resolve([]),
    enabled: !!persistedProductId && historyOpen,
  });
  const { data: collections } = useQuery({
    queryKey: ["admin-collections-options"],
    queryFn: () => listColls(),
  });

  // Load the private draft (admin-only via RLS) so the editor opens with
  // pending changes pre-filled and never leaks drafts to non-admins.
  const getDraft = useServerFn(getProductDraftContent);
  const { data: draftRow } = useQuery({
    queryKey: ["product-draft", persistedProductId ?? "new"],
    queryFn: () =>
      persistedProductId
        ? getDraft({ data: { product_id: persistedProductId } })
        : Promise.resolve(null),
    enabled: !!persistedProductId,
  });
  const meta = persistedProduct.metadata ?? {};
  const draftPillars =
    draftRow?.pillars && typeof draftRow.pillars === "object" ? draftRow.pillars : null;
  const draftFaq: any = Array.isArray(draftRow?.faq) ? draftRow.faq : null;
  const initialPillars = draftPillars ??
    (editing.pillars as any) ?? {
      iman: "",
      leadership: "",
      workrate: "",
      ikhlas: "",
      respect: "",
    };
  const initialFaq: Array<{ q: string; a: string }> =
    draftFaq ?? (Array.isArray(editing.faq) ? editing.faq : []);
  const initialKeywords: string[] = Array.isArray(meta.seo_keywords) ? meta.seo_keywords : [];
  const hasPendingDraft = !!draftRow;

  const [v, setV] = useState({
    id: editing.id,
    title: editing.title || "",
    slug: editing.slug || "",
    description: editing.description || "",
    price_cents: editing.price_cents ?? 0,
    // T-014-052 — the two MISSING FR-241 groups. Kept as strings in the form so
    // an empty box means "unset", not 0: a compare price of 0 would render a
    // struck-through "RM 0.00" and a sale badge, which is a lie.
    compare_at_price_text:
      (editing as any).compare_at_price_cents != null
        ? String((editing as any).compare_at_price_cents / 100)
        : "",
    preorder: (editing as any).preorder === true,
    unlock_level_text:
      (editing as any).unlock_level != null ? String((editing as any).unlock_level) : "",
    // Parcel defaults for marketplace export. Strings so blank means "not
    // captured yet" — the exporter refuses an incomplete physical SKU rather
    // than shipping a zero weight.
    weight_g_text: (editing as any).weight_g != null ? String((editing as any).weight_g) : "",
    length_cm_text: (editing as any).length_cm != null ? String((editing as any).length_cm) : "",
    width_cm_text: (editing as any).width_cm != null ? String((editing as any).width_cm) : "",
    height_cm_text: (editing as any).height_cm != null ? String((editing as any).height_cm) : "",
    currency: editing.currency || "MYR",
    is_active: editing.is_active ?? false,
    product_kind: (editing.product_kind as string) || "physical",
    // License-code delivery must be selected before the first save. Saved
    // products keep the subtype from their persisted metadata so existing
    // orders never silently switch delivery paths.
    digital_type: meta.digital_type === "license_code" ? "license_code" : "",
    // T040 — free is a price policy (billing_model), not a kind. Off by
    // default; the server still enforces free_price_not_zero.
    billing_free: (editing.billing_model as string) === "free",
    payment_rails: {
      hitpay: (editing as any).payment_rails?.hitpay ?? true,
      whatsapp: (editing as any).payment_rails?.whatsapp ?? true,
      duitnow: (editing as any).payment_rails?.duitnow ?? true,
    },
    external_url: editing.external_url || "",
    pu_multiplier: meta.power_up?.multiplier != null ? String(meta.power_up.multiplier) : "2",
    pu_duration_hours:
      meta.power_up?.duration_hours != null ? String(meta.power_up.duration_hours) : "24",
    collection_id: editing.collection_id ?? "",
    product_type: meta.product_type || meta.category || "",
    google_product_category: meta.google_product_category || "",
    gender: meta.gender || "",
    age_group: meta.age_group || "",
    material: meta.material || "",
    size_system: meta.size_system || "",
    size_type: meta.size_type || "",
    gtin: meta.gtin || "",
    mpn: meta.mpn || "",
    identifier_exists:
      typeof meta.identifier_exists === "boolean" ? String(meta.identifier_exists) : "unknown",
    source_url: meta.source_url || "",
    source_brand: meta.source_brand || "",
    benefits_text: Array.isArray(meta.benefits) ? meta.benefits.join(", ") : "",
    limited: !!meta.limited,
    seo_title: meta.seo_title || "",
    seo_description: meta.seo_description || "",
    seo_keywords_text: initialKeywords.join(", "),
    faq: initialFaq,
    pillars: {
      iman: initialPillars.iman ?? "",
      leadership: initialPillars.leadership ?? "",
      workrate: initialPillars.workrate ?? "",
      ikhlas: initialPillars.ikhlas ?? "",
      respect: initialPillars.respect ?? "",
    },
    spin_frames_text: Array.isArray(editing.spin_frames)
      ? (editing.spin_frames as string[]).join("\n")
      : "",
    video_url: (editing.video_url as string | null) ?? null,
    video_poster_url: (editing.video_poster_url as string | null) ?? null,
    thumb_url: (editing.thumb_url as string | null) ?? null,
    showSpinAdvanced: false,
  });

  const savedDigitalType =
    typeof meta.digital_type === "string" && meta.digital_type.trim() ? meta.digital_type : null;
  const digitalType = persistedProductId ? savedDigitalType : v.digital_type || null;
  const isLicenseCodeProduct =
    v.product_kind === "digital_download" && digitalType === "license_code";

  // T-014-052 — field visibility comes from the shared capability resolver, not a
  // hand-written `product_kind === "power_up"` switch. Adding a kind is a data
  // change in product-capabilities.ts, not an edit here.
  const fieldVisibility = visibleProductFields({
    product_kind: v.product_kind,
    preorder: v.preorder,
  });
  const showField = (id: ProductFieldId) => fieldVisibility.fields.includes(id);
  // Live preview of the compare-at price in cents, so the false-discount warning
  // appears as the admin types rather than only at publish.
  const compareAtPreview = v.compare_at_price_text.trim()
    ? Math.round(Number(v.compare_at_price_text) * 100)
    : null;

  const draftHydratedRef = useRef(false);
  const initialContentRef = useRef(JSON.stringify({ faq: v.faq, pillars: v.pillars }));
  // Hydrate once, and never replace content edited while the initial read was pending.
  useEffect(() => {
    if (!draftRow || draftHydratedRef.current) return;
    draftHydratedRef.current = true;
    setV((prev) => {
      if (JSON.stringify({ faq: prev.faq, pillars: prev.pillars }) !== initialContentRef.current) {
        return prev;
      }
      return {
        ...prev,
        faq: Array.isArray(draftRow.faq)
          ? draftRow.faq
              .filter(
                (row): row is { q: string; a: string } =>
                  !!row &&
                  typeof row === "object" &&
                  "q" in row &&
                  typeof row.q === "string" &&
                  "a" in row &&
                  typeof row.a === "string",
              )
              .map((row) => ({ q: row.q, a: row.a }))
          : prev.faq,
        pillars:
          draftRow.pillars &&
          typeof draftRow.pillars === "object" &&
          !Array.isArray(draftRow.pillars)
            ? { ...prev.pillars, ...draftRow.pillars }
            : prev.pillars,
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftRow?.updated_at]);

  // Imported (not-yet-rehosted) remote image URLs. On save we rehost into
  // store-assets and attach as gallery images so they persist even if the
  // source site removes them.
  const [importedImages, setImportedImages] = useState<string[]>([]);
  const [savedImportedImages, setSavedImportedImages] = useState<
    Array<{ url: string; alt: string }>
  >([]);
  const importedImageProgress = useRef(
    new Map<
      string,
      {
        plainUrl: string;
        brandedUrl?: string | null;
        plainPosition: number;
        brandedPosition?: number;
        plainSaved: boolean;
        brandedSaved: boolean;
      }
    >(),
  );
  const nextImagePositionRef = useRef(
    Math.max(
      0,
      ...(editing.product_images ?? []).map((image: { position?: number | null }, index: number) =>
        typeof image.position === "number" ? image.position : index + 1,
      ),
    ) + 1,
  );
  const [importUrl, setImportUrl] = useState("");
  const [importing, setImporting] = useState(false);
  const [polishing, setPolishing] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [importMsg, setImportMsg] = useState<string | null>(null);
  const [importAttempts, setImportAttempts] = useState<SingleImportPreview["attempts"]>([]);
  const [importRecovery, setImportRecovery] = useState<string[]>([]);

  // T040 — digital-asset presence for the readiness checklist. The checklist
  // judges "a current file exists" (opaque marker, not the private path).
  const listAssets = useServerFn(listProductDigitalAssets);
  const { data: digitalAssets, isLoading: assetsLoading } = useQuery({
    queryKey: ["product-digital-assets", persistedProductId ?? "new", v.product_kind],
    queryFn: () =>
      persistedProductId
        ? listAssets({ data: { productId: persistedProductId } })
        : Promise.resolve([]),
    enabled: !!persistedProductId && v.product_kind === "digital_download" && !isLicenseCodeProduct,
  });

  // T040 — capabilities-driven publish readiness: the same
  // evaluatePublishReadiness the server enforces, computed live from the
  // form. The publish button stays disabled until this is clean.
  const readinessTruth = useMemo(
    () => ({
      title: v.title,
      slug: v.slug,
      description: v.description,
      price_cents: v.price_cents,
      product_kind: v.product_kind,
      billing_model: v.billing_free ? "free" : "one_time",
      metadata: {
        ...(editing.metadata ?? {}),
        ...(isLicenseCodeProduct ? { digital_type: "license_code" } : {}),
      },
      external_url: v.external_url?.trim() ? v.external_url.trim() : null,
      product_images: [
        ...((editing.product_images ?? []) as any[]).map((img: any) => ({
          url: img.url,
          alt: img.alt ?? "",
        })),
        ...savedImportedImages,
        // Pending uploads/imports get a default alt (title — image N) when
        // they are attached on save, so they must not read as missing_alt here.
        ...importedImages.map((url: string, i: number) => ({
          url,
          alt: defaultImageAlt(v.title, (editing.product_images?.length ?? 0) + i + 1),
        })),
      ],
      product_variants: ((editing.product_variants ?? []) as any[]).map((x: any) => ({
        size: x.size ?? null,
        color: x.color ?? null,
        stock: typeof x.stock === "number" ? x.stock : null,
        price_cents: typeof x.price_cents === "number" ? x.price_cents : null,
      })),
      product_digital_assets: (digitalAssets ?? []).some((a: any) => a.is_current)
        ? [{ storage_path: "current", is_current: true }]
        : [],
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      v.title,
      v.slug,
      v.description,
      v.price_cents,
      v.product_kind,
      v.digital_type,
      v.billing_free,
      v.external_url,
      editing.product_images,
      savedImportedImages,
      editing.product_variants,
      importedImages,
      digitalAssets,
      editing.id,
      editing.metadata,
      isLicenseCodeProduct,
    ],
  );
  const readiness = useMemo(() => evaluatePublishReadiness(readinessTruth), [readinessTruth]);

  async function getPendingImageSignedUrl(
    ext: string,
    opts?: { contentType?: string; size?: number },
  ) {
    return await getUpload({ data: { ext, ...(opts ?? {}) } as any });
  }

  async function runGenerate() {
    if (!v.title) {
      toast.error("Add a title first — AI grounds on real product content.");
      return;
    }
    setGenerating(true);
    try {
      const benefits = v.benefits_text
        .split(",")
        .map((s: string) => s.trim())
        .filter(Boolean);
      const out: any = await genFn({
        data: { title: v.title, description: v.description, benefits },
      });
      setV((prev) => ({
        ...prev,
        seo_title: out.seo_title || prev.seo_title,
        seo_description: out.seo_description || prev.seo_description,
        seo_keywords_text: Array.isArray(out.keywords)
          ? out.keywords.join(", ")
          : prev.seo_keywords_text,
        faq: Array.isArray(out.faq) ? out.faq : prev.faq,
        pillars: {
          iman: out.pillars?.iman || prev.pillars.iman,
          leadership: out.pillars?.leadership || prev.pillars.leadership,
          workrate: out.pillars?.workrate || prev.pillars.workrate,
          ikhlas: out.pillars?.ikhlas || prev.pillars.ikhlas,
          respect: out.pillars?.respect || prev.pillars.respect,
        },
      }));
      toast.success("AI drafted — review, edit, then save");
    } catch (e: any) {
      toast.error(e?.message || "AI generation failed");
    } finally {
      setGenerating(false);
    }
  }

  function slugify(s: string) {
    return s
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80);
  }

  async function runImport() {
    if (!importUrl) return;
    setImporting(true);
    setImportMsg(null);
    setImportAttempts([]);
    setImportRecovery([]);
    try {
      const r: any = await importFn({ data: { url: importUrl } });
      setImportAttempts(Array.isArray(r.attempts) ? r.attempts : []);
      setImportRecovery(Array.isArray(r.recovery) ? r.recovery : []);
      setV((prev) => ({
        ...prev,
        title: prev.title || r.title || "",
        slug: prev.slug || (r.title ? slugify(r.title) : ""),
        description: prev.description || r.description || "",
        price_cents: prev.price_cents || (r.price_cents ?? 0),
        currency: r.currency || prev.currency,
        product_type: prev.product_type || r.product_type || "",
        gtin: prev.gtin || r.gtin || "",
        mpn: prev.mpn || r.mpn || "",
        source_url: r.source_url || prev.source_url,
        source_brand: r.brand || prev.source_brand,
      }));
      if (Array.isArray(r.images) && r.images.length) {
        setImportedImages((prev) => Array.from(new Set([...prev, ...r.images])));
      }
      if (r.degraded) {
        setImportMsg(r.message || "Partial product data recovered. Review every field.");
        toast.warning(
          r.title || r.description || r.images?.length
            ? "Partial product data recovered"
            : "Source checked — use a recovery path below",
        );
      } else {
        toast.success("Imported — review and save as draft");
      }
    } catch (e: any) {
      setImportMsg(e?.message || "Import failed");
      toast.error(e?.message || "Import failed");
    } finally {
      setImporting(false);
    }
  }

  async function runPolish() {
    setPolishing(true);
    try {
      const out: any = await polishFn({
        data: { title: v.title, description: v.description, brand: v.source_brand },
      });
      setV((prev) => ({
        ...prev,
        title: out.title || prev.title,
        description: out.description || prev.description,
        seo_title: out.seo_title || prev.seo_title,
        seo_description: out.seo_description || prev.seo_description,
        benefits_text:
          Array.isArray(out.benefits) && out.benefits.length
            ? out.benefits.join(", ")
            : prev.benefits_text,
      }));
      toast.success("Polished — review before saving");
    } catch (e: any) {
      toast.error(e?.message || "AI polish failed");
    } finally {
      setPolishing(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-card p-2 sm:p-4">
      <div className="max-h-[95dvh] w-full max-w-2xl overflow-y-auto overflow-x-hidden rounded-3xl border border-border bg-card p-4 sm:p-6 [&_input]:min-w-0 [&_textarea]:min-w-0 [&_select]:min-w-0">
        <h2 className="font-display text-xl font-bold text-foreground">
          {v.id ? "Edit product" : "New product"}
        </h2>
        {publicationUnresolved && (
          <div
            className="mt-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm"
            role="status"
          >
            <p>
              The publication result still needs verification. Your form and saved draft are
              retained.
            </p>
            <button
              type="button"
              className="mt-2 underline"
              onClick={() => setPublicationOpen(true)}
            >
              Check publication result
            </button>
          </div>
        )}
        <fieldset
          className="min-w-0"
          disabled={
            saving ||
            submitting !== null ||
            publicationOpen ||
            publicationPending ||
            publicationUnresolved
          }
        >
          {/* Import from URL */}
          <div className="mt-4 rounded-2xl border border-amber-500/30 bg-amber-500/5 p-3">
            <div className="flex items-center gap-2 text-[11px] uppercase tracking-widest text-amber-200/80">
              <Download className="h-3.5 w-3.5" /> Import from URL
              <span className="ml-auto text-[10px] normal-case tracking-normal text-amber-200/50">
                Agentic · draft only
              </span>
            </div>
            {/* AI drafting flow — step indicator */}
            {(() => {
              const step1 = !!v.title;
              const step2 = !!v.description && v.description.length > 40;
              const step3 = v.faq.length > 0 && v.faq.every((r) => r.q.trim() && r.a.trim());
              const Dot = ({ done, label, n }: { done: boolean; label: string; n: number }) => (
                <span
                  className={`flex items-center gap-1.5 rounded-full px-2 py-0.5 ring-1 ${
                    done
                      ? "bg-emerald-500/15 text-foreground ring-emerald-400/40"
                      : "bg-card text-muted-foreground ring-emerald-800/60"
                  }`}
                >
                  <span
                    className={`grid h-4 w-4 place-items-center rounded-full text-[9px] font-bold ${done ? "bg-emerald-400/30" : "bg-emerald-900/60"}`}
                  >
                    {done ? "✓" : n}
                  </span>
                  {label}
                </span>
              );
              return (
                <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10px] uppercase tracking-widest">
                  <Dot n={1} done={step1} label="Draft" />
                  <span className="text-emerald-600">→</span>
                  <Dot n={2} done={step2} label="Polish" />
                  <span className="text-emerald-600">→</span>
                  <Dot n={3} done={step3} label="FAQ + Save" />
                </div>
              );
            })()}
            <div className="mt-2 flex flex-wrap gap-2">
              <input
                value={importUrl}
                onChange={(e) => setImportUrl(e.target.value)}
                placeholder="https://brand.com/products/…"
                className={`${inputCls} flex-1 min-w-[200px]`}
              />
              <button
                type="button"
                onClick={runImport}
                disabled={importing || !importUrl}
                className="rounded-full bg-amber-500/20 px-4 py-2 text-xs text-amber-100 ring-1 ring-amber-400/40 hover:bg-amber-500/30 disabled:opacity-50"
              >
                {importing ? "Importing…" : "Import"}
              </button>
              <button
                type="button"
                onClick={runPolish}
                disabled={polishing || (!v.title && !v.description)}
                className="flex items-center gap-1 rounded-full bg-emerald-500/20 px-4 py-2 text-xs text-foreground ring-1 ring-emerald-400/40 hover:bg-emerald-500/30 disabled:opacity-50"
                title="Rewrite title + description with AI"
              >
                <DiamondIcon className="h-3.5 w-3.5" />
                {polishing ? "Polishing…" : "Improve with AI"}
              </button>
              <button
                type="button"
                onClick={runGenerate}
                disabled={generating || !v.title}
                className="flex items-center gap-1 rounded-full bg-amber-500/25 px-4 py-2 text-xs text-amber-100 ring-1 ring-amber-400/50 hover:bg-amber-500/35 disabled:opacity-50"
                title="Draft SEO, FAQ, and ILWIR pillar copy grounded on this product"
              >
                <DiamondIcon className="h-3.5 w-3.5" />
                {generating ? "Generating…" : "Generate with AI"}
              </button>
            </div>
            {importMsg && <p className="mt-2 text-[11px] text-amber-200/80">{importMsg}</p>}
            {importAttempts.length > 0 && (
              <div className="mt-2 grid gap-1 rounded-xl border border-amber-500/20 bg-black/25 p-2.5">
                {importAttempts.map((attempt, index) => (
                  <p key={`${attempt.stage}-${index}`} className="text-[10px] text-amber-50/70">
                    <span
                      className={
                        attempt.status === "success"
                          ? "text-emerald-300"
                          : attempt.status === "skipped"
                            ? "text-amber-300"
                            : "text-rose-300"
                      }
                    >
                      {attempt.status === "success" ? "Ready" : attempt.status}
                    </span>{" "}
                    · {attempt.detail}
                  </p>
                ))}
              </div>
            )}
            {importRecovery.length > 0 && (
              <ol className="mt-2 grid gap-1 rounded-xl border border-amber-500/20 bg-amber-500/5 p-2.5 text-[10px] text-amber-50/75">
                {importRecovery.map((step, index) => (
                  <li key={step}>
                    <span className="mr-2 font-semibold text-amber-300">{index + 1}</span>
                    {step}
                  </li>
                ))}
              </ol>
            )}
            {importedImages.length > 0 && (
              <div className="mt-3">
                <p className="text-[10px] uppercase tracking-widest text-amber-200/60">
                  {importedImages.length} imported image{importedImages.length === 1 ? "" : "s"} —
                  rehosted to store on save
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {importedImages.map((u, i) => (
                    <div
                      key={u}
                      className="group relative h-14 w-14 overflow-hidden rounded ring-1 ring-amber-400/30"
                    >
                      <img src={u} alt="" className="h-full w-full object-cover" loading="lazy" />
                      <button
                        type="button"
                        onClick={() => setImportedImages((p) => p.filter((_, idx) => idx !== i))}
                        className="absolute right-0 top-0 hidden rounded-bl bg-rose-500/80 p-0.5 text-white group-hover:block"
                      >
                        <Trash2 className="h-2.5 w-2.5" />
                      </button>
                      <ImageIcon className="absolute bottom-0.5 left-0.5 h-3 w-3 text-white/70" />
                    </div>
                  ))}
                </div>
              </div>
            )}
            <div className="mt-3 rounded-2xl border border-emerald-500/20 bg-emerald-500/5 p-3">
              <p className="mb-2 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
                Product media
              </p>
              <div className="mb-3 grid min-w-0 gap-3 lg:grid-cols-2">
                <MerchantArtworkPicker
                  label="Product grid thumbnail"
                  value={v.thumb_url}
                  onChange={(url) => setV((prev) => ({ ...prev, thumb_url: url }))}
                />
                <MerchantArtworkPicker
                  label="Video poster"
                  value={v.video_poster_url}
                  videoUrl={v.video_url}
                  onChange={(url) => setV((prev) => ({ ...prev, video_poster_url: url }))}
                />
              </div>
              <p className="mb-3 text-xs text-muted-foreground">
                Artwork references are independent. Save the product to apply your selections.
              </p>
              <StoreImageDrop
                multiple
                label="Upload real product photos - they stay attached to this draft"
                getSignedUrl={getPendingImageSignedUrl}
                onUploaded={({ publicUrl }) =>
                  setImportedImages((current) => Array.from(new Set([...current, publicUrl])))
                }
              />
              <p className="mt-2 text-[10px] leading-relaxed text-foreground/55">
                Use this when a marketplace blocks automated image access. The source link stays in
                the audit trail; only photos you upload or verify are used.
              </p>
              <p className="mt-1 text-[10px] leading-relaxed text-foreground/55">
                Media standard: 1600×2000 4:5 main, 1200px min edge, alt text on every photo, ≤1.5MB
                WebP/AVIF (see docs/store/product-media-standard.md). Publish is refused for missing
                alt or non-photo formats.
              </p>
            </div>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <ProductInputEditor
              productId={persistedProductId ?? undefined}
              slug={v.slug}
              published={editing.customer_input_schema}
            />

            <label className="block sm:col-span-2">
              <span className="mb-1 block text-[11px] uppercase tracking-widest text-muted-foreground">
                Title
              </span>
              <input
                value={v.title}
                onChange={(e) => setV({ ...v, title: e.target.value })}
                className={inputCls}
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] uppercase tracking-widest text-muted-foreground">
                Slug
              </span>
              <input
                value={v.slug}
                onChange={(e) => setV({ ...v, slug: e.target.value })}
                className={inputCls}
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] uppercase tracking-widest text-muted-foreground">
                Price (cents)
              </span>
              <input
                type="number"
                value={v.price_cents}
                onChange={(e) => setV({ ...v, price_cents: Number(e.target.value) || 0 })}
                className={inputCls}
              />
            </label>

            {/* T-014-052 — group 7 "compare price". The column existed and the
              storefront already rendered it; there was simply no way to set it
              from admin, so a sale price could only be written by hand in SQL. */}
            <label className="block">
              <span className="mb-1 block text-[11px] uppercase tracking-widest text-muted-foreground">
                Compare-at price ({v.currency})
              </span>
              <input
                type="number"
                step="0.01"
                min="0"
                value={v.compare_at_price_text}
                onChange={(e) => setV({ ...v, compare_at_price_text: e.target.value })}
                className={inputCls}
                placeholder="Leave blank for no sale"
              />
              {compareAtPreview != null && compareAtPreview <= v.price_cents && (
                <span className="mt-1 block text-[11px] text-rose-300">
                  Must be higher than the price — a lower “was” price is a false discount.
                </span>
              )}
            </label>

            {persistedProductId ? (
              <div className="sm:col-span-2">
                <ProductRailControls productId={persistedProductId} />
              </div>
            ) : (
              <p className="text-xs text-muted-foreground sm:col-span-2">
                Save a new paid product as an inactive draft first. Then configure and confirm
                payment methods before publishing.
              </p>
            )}

            {persistedProductId && persistedProduct.billing_model === "free" && (
              <div className="sm:col-span-2">
                <FreeRewardControls productId={persistedProductId} />
              </div>
            )}
            {/* Parcel data for marketplace batch upload (TikTok Shop / Shopee).
              Blank is honest: the exporter refuses an incomplete physical SKU
              instead of guessing a weight. Variants can override per SKU. */}
            <fieldset className="rounded-xl border border-border/60 bg-card/60 p-3">
              <legend className="px-1 text-[11px] uppercase tracking-widest text-muted-foreground">
                Shipping parcel
              </legend>
              <p className="mb-2 text-[11px] text-muted-foreground">
                Required for physical products before a marketplace export. Digital goods are
                skipped.
              </p>
              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="mb-1 block text-[11px] uppercase tracking-widest text-muted-foreground">
                    Weight (g)
                  </span>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={v.weight_g_text}
                    onChange={(e) => setV({ ...v, weight_g_text: e.target.value })}
                    className={inputCls}
                    placeholder="e.g. 450"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[11px] uppercase tracking-widest text-muted-foreground">
                    Length (cm)
                  </span>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={v.length_cm_text}
                    onChange={(e) => setV({ ...v, length_cm_text: e.target.value })}
                    className={inputCls}
                    placeholder="e.g. 30"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[11px] uppercase tracking-widest text-muted-foreground">
                    Width (cm)
                  </span>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={v.width_cm_text}
                    onChange={(e) => setV({ ...v, width_cm_text: e.target.value })}
                    className={inputCls}
                    placeholder="e.g. 20"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[11px] uppercase tracking-widest text-muted-foreground">
                    Height (cm)
                  </span>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={v.height_cm_text}
                    onChange={(e) => setV({ ...v, height_cm_text: e.target.value })}
                    className={inputCls}
                    placeholder="e.g. 5"
                  />
                </label>
              </div>
            </fieldset>

            {/* T-014-052 — group 8 "inventory/preorder/unlimited". Both fields are
              already consumed by the storefront: ProductDetail branches its
              purchase flow on `preorder`, and Storefront renders an unlock ladder
              keyed on `unlock_level`. Neither could be set from admin.
              Visibility comes from the shared capability resolver, not a
              hand-written `product_kind === ...` switch. */}
            {showField("preorder") && (
              <label className="flex items-center gap-2 rounded-xl border border-border/60 bg-card/60 p-3">
                <input
                  type="checkbox"
                  checked={v.preorder}
                  onChange={(e) => setV({ ...v, preorder: e.target.checked })}
                  className="h-4 w-4"
                />
                <span className="text-sm">
                  Preorder
                  <span className="block text-[11px] text-muted-foreground">
                    Sells before stock arrives — skips the stock gate but still ships.
                  </span>
                </span>
              </label>
            )}
            {showField("unlock_level") && (
              <label className="block">
                <span className="mb-1 block text-[11px] uppercase tracking-widest text-muted-foreground">
                  Unlock level
                </span>
                <input
                  type="number"
                  min="0"
                  value={v.unlock_level_text}
                  onChange={(e) => setV({ ...v, unlock_level_text: e.target.value })}
                  className={inputCls}
                  placeholder="Leave blank for always visible"
                />
                <span className="mt-1 block text-[11px] text-muted-foreground">
                  Reward-ladder rung. Blank means no gating.
                </span>
              </label>
            )}
            <label className="block sm:col-span-2">
              <span className="mb-1 block text-[11px] uppercase tracking-widest text-muted-foreground">
                Description
              </span>
              <textarea
                rows={4}
                value={v.description}
                onChange={(e) => setV({ ...v, description: e.target.value })}
                className={inputCls}
              />
            </label>

            <fieldset className="grid gap-3 rounded-2xl border border-amber-500/25 bg-amber-500/5 p-3 sm:col-span-2 sm:grid-cols-2">
              <legend className="px-1 text-[11px] uppercase tracking-widest text-amber-200/80">
                Channel catalog truth
              </legend>
              <p className="text-[11px] leading-relaxed text-amber-100/70 sm:col-span-2">
                Used by Google, Meta, and TikTok feeds. Enter only verified manufacturer
                identifiers; an internal SKU is not an MPN.
              </p>
              <label className="block">
                <span className="mb-1 block text-[10px] uppercase tracking-widest text-muted-foreground">
                  ILWIR product type
                </span>
                <input
                  value={v.product_type}
                  onChange={(e) => setV({ ...v, product_type: e.target.value })}
                  className={inputCls}
                  placeholder="Apparel > Training > Hoodies"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[10px] uppercase tracking-widest text-muted-foreground">
                  Google product category
                </span>
                <input
                  value={v.google_product_category}
                  onChange={(e) => setV({ ...v, google_product_category: e.target.value })}
                  className={inputCls}
                  placeholder="Full Google taxonomy path or numeric ID"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[10px] uppercase tracking-widest text-muted-foreground">
                  Gender
                </span>
                <select
                  value={v.gender}
                  onChange={(e) => setV({ ...v, gender: e.target.value })}
                  className={inputCls}
                >
                  <option value="">Not set</option>
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                  <option value="unisex">Unisex</option>
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-[10px] uppercase tracking-widest text-muted-foreground">
                  Age group
                </span>
                <select
                  value={v.age_group}
                  onChange={(e) => setV({ ...v, age_group: e.target.value })}
                  className={inputCls}
                >
                  <option value="">Not set</option>
                  <option value="adult">Adult</option>
                  <option value="kids">Kids</option>
                  <option value="toddler">Toddler</option>
                  <option value="infant">Infant</option>
                  <option value="newborn">Newborn</option>
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-[10px] uppercase tracking-widest text-muted-foreground">
                  Material
                </span>
                <input
                  value={v.material}
                  onChange={(e) => setV({ ...v, material: e.target.value })}
                  className={inputCls}
                  placeholder="e.g. Cotton blend"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[10px] uppercase tracking-widest text-muted-foreground">
                  Size system / type
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    value={v.size_system}
                    onChange={(e) => setV({ ...v, size_system: e.target.value })}
                    className={inputCls}
                    placeholder="US"
                  />
                  <input
                    value={v.size_type}
                    onChange={(e) => setV({ ...v, size_type: e.target.value })}
                    className={inputCls}
                    placeholder="regular"
                  />
                </div>
              </label>
              {(editing.product_variants?.length ?? 0) === 0 && (
                <>
                  <label className="block">
                    <span className="mb-1 block text-[10px] uppercase tracking-widest text-muted-foreground">
                      GTIN
                    </span>
                    <input
                      value={v.gtin}
                      onChange={(e) => setV({ ...v, gtin: e.target.value.replace(/\D/g, "") })}
                      className={inputCls}
                      inputMode="numeric"
                      placeholder="8-14 digits, if assigned"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[10px] uppercase tracking-widest text-muted-foreground">
                      Manufacturer MPN
                    </span>
                    <input
                      value={v.mpn}
                      onChange={(e) => setV({ ...v, mpn: e.target.value })}
                      className={inputCls}
                      placeholder="Never use the internal SKU"
                    />
                  </label>
                </>
              )}
              <label className="block sm:col-span-2">
                <span className="mb-1 block text-[10px] uppercase tracking-widest text-muted-foreground">
                  Identifier status
                </span>
                <select
                  value={v.identifier_exists}
                  onChange={(e) => setV({ ...v, identifier_exists: e.target.value })}
                  className={inputCls}
                >
                  <option value="unknown">Not reviewed</option>
                  <option value="true">Manufacturer identifiers exist</option>
                  <option value="false">Confirmed: no GTIN or MPN assigned</option>
                </select>
              </label>
              {(editing.product_variants?.length ?? 0) > 0 && (
                <p className="text-[11px] text-muted-foreground sm:col-span-2">
                  This product has variants. Add each variant's real GTIN/MPN in Variants &
                  Inventory below; identifiers must be unique to that variant.
                </p>
              )}
            </fieldset>

            <label className="block sm:col-span-2">
              <span className="mb-1 block text-[11px] uppercase tracking-widest text-muted-foreground">
                Collection
              </span>
              <select
                value={v.collection_id || ""}
                onChange={(e) => setV({ ...v, collection_id: e.target.value })}
                className={inputCls}
              >
                <option value="">— none —</option>
                {(collections ?? []).map((c: any) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
            </label>

            <label className="block sm:col-span-2">
              <span className="mb-1 block text-[11px] uppercase tracking-widest text-muted-foreground">
                Benefits (comma-separated — e.g. Lightweight, Breathable, Quick Dry)
              </span>
              <input
                value={v.benefits_text}
                onChange={(e) => setV({ ...v, benefits_text: e.target.value })}
                className={inputCls}
                placeholder="Lightweight, Breathable, Quick Dry, Elite Comfort, Anti Sweat"
              />
            </label>

            {/* ── Power-Up (digital XP boost) ─────────────────────────────── */}
            <div className="sm:col-span-2 rounded-xl border border-amber-500/30 bg-amber-500/[0.04] p-3">
              <div className="mb-2 flex items-center gap-2">
                <span className="text-[11px] uppercase tracking-widest text-amber-300/80">
                  Product kind
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    ["physical", "Physical — ships"],
                    ["digital_download", "Digital download — file after payment"],
                    ["external_link", "External link — buy elsewhere"],
                    ["power_up", "⚡ XP Power-Up — digital"],
                  ] as const
                ).map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setV({ ...v, product_kind: k })}
                    aria-pressed={v.product_kind === k}
                    className={`rounded-lg border px-3 py-2 text-sm transition ${
                      v.product_kind === k
                        ? "border-amber-400/70 bg-amber-500/15 text-amber-100"
                        : "border-border bg-card text-foreground/60 hover:text-foreground"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {v.product_kind === "digital_download" && (
                <div className="mt-3">
                  <span
                    id="digital-delivery-type-label"
                    className="mb-1 block text-[11px] uppercase tracking-widest text-amber-300/70"
                  >
                    Digital delivery type
                  </span>
                  {persistedProductId ? (
                    <div
                      className="rounded-lg border border-border/50 bg-card/50 p-3 text-sm"
                      role="status"
                      aria-labelledby="digital-delivery-type-label"
                    >
                      <p className="font-medium text-foreground">{savedDigitalType ?? "Not set"}</p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Fixed after the first save to protect existing purchases.
                      </p>
                    </div>
                  ) : (
                    <select
                      aria-labelledby="digital-delivery-type-label"
                      value={v.digital_type}
                      onChange={(e) => setV({ ...v, digital_type: e.target.value })}
                      className={inputCls}
                    >
                      <option value="">File download — infer type from uploaded file</option>
                      <option value="license_code">License code pool — no file</option>
                    </select>
                  )}
                </div>
              )}
              <label className="mt-3 flex min-h-[44px] cursor-pointer items-center gap-2 text-sm text-foreground/80">
                <input
                  type="checkbox"
                  checked={v.billing_free}
                  onChange={(e) => setV({ ...v, billing_free: e.target.checked })}
                  className="h-4 w-4 accent-emerald-500"
                />
                Free — no charge
                <span className="text-[11px] text-muted-foreground">
                  (billing_model='free'; price must be 0)
                </span>
              </label>
              {v.product_kind === "external_link" && (
                <label className="mt-2 block">
                  <span className="mb-1 block text-[11px] uppercase tracking-widest text-amber-300/70">
                    External URL (https)
                  </span>
                  <input
                    value={v.external_url}
                    onChange={(e) => setV({ ...v, external_url: e.target.value })}
                    placeholder="https://…"
                    inputMode="url"
                    className={inputCls}
                  />
                </label>
              )}
              {v.product_kind === "power_up" && (
                <div className="mt-3 space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <label className="block">
                      <span className="mb-1 block text-[11px] uppercase tracking-widest text-amber-300/70">
                        XP multiplier (1–10)
                      </span>
                      <input
                        type="number"
                        min={1}
                        max={10}
                        step="0.5"
                        value={v.pu_multiplier}
                        onChange={(e) => setV({ ...v, pu_multiplier: e.target.value })}
                        className={inputCls}
                      />
                      <div className="mt-1.5 flex gap-1.5">
                        {["2", "3", "5"].map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setV({ ...v, pu_multiplier: m })}
                            className="rounded-md border border-amber-500/30 px-2 py-0.5 text-xs text-amber-200/80 hover:bg-amber-500/10"
                          >
                            {m}×
                          </button>
                        ))}
                      </div>
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-[11px] uppercase tracking-widest text-amber-300/70">
                        Duration (hours)
                      </span>
                      <input
                        type="number"
                        min={1}
                        value={v.pu_duration_hours}
                        onChange={(e) => setV({ ...v, pu_duration_hours: e.target.value })}
                        className={inputCls}
                      />
                      <div className="mt-1.5 flex gap-1.5">
                        {[
                          { h: "24", label: "1d" },
                          { h: "168", label: "7d" },
                          { h: "720", label: "30d" },
                        ].map((d) => (
                          <button
                            key={d.h}
                            type="button"
                            onClick={() => setV({ ...v, pu_duration_hours: d.h })}
                            className="rounded-md border border-amber-500/30 px-2 py-0.5 text-xs text-amber-200/80 hover:bg-amber-500/10"
                          >
                            {d.label}
                          </button>
                        ))}
                      </div>
                    </label>
                  </div>
                  <p className="text-xs text-amber-200/70">
                    Grants <b className="text-amber-100">{v.pu_multiplier || "?"}×</b> XP for{" "}
                    <b className="text-amber-100">
                      {v.pu_duration_hours
                        ? `${Math.round((Number(v.pu_duration_hours) / 24) * 10) / 10} days`
                        : "?"}
                    </b>{" "}
                    on paid order. Additive only — never rewrites earned XP. Digital: no shipping,
                    excluded from stock gating. Buying more extends the timer.
                  </p>
                </div>
              )}
            </div>

            <label className="flex cursor-pointer items-center justify-between rounded-xl border border-border bg-card px-3 py-2">
              <span className="text-sm text-foreground">Limited edition badge</span>
              <input
                type="checkbox"
                checked={v.limited}
                onChange={(e) => setV({ ...v, limited: e.target.checked })}
                className="accent-emerald-500"
              />
            </label>
            <label className="flex cursor-pointer items-center justify-between rounded-xl border border-border bg-card px-3 py-2">
              <span className="text-sm text-foreground">Active</span>
              <input
                type="checkbox"
                checked={v.is_active}
                onChange={(e) => setV({ ...v, is_active: e.target.checked })}
                className="accent-emerald-500"
              />
            </label>

            <label className="block sm:col-span-2">
              <span className="mb-1 block text-[11px] uppercase tracking-widest text-muted-foreground">
                SEO meta title
              </span>
              <input
                value={v.seo_title}
                onChange={(e) => setV({ ...v, seo_title: e.target.value })}
                className={inputCls}
                placeholder="Falls back to product title"
              />
            </label>
            <label className="block sm:col-span-2">
              <span className="mb-1 block text-[11px] uppercase tracking-widest text-muted-foreground">
                SEO meta description
              </span>
              <textarea
                rows={2}
                value={v.seo_description}
                onChange={(e) => setV({ ...v, seo_description: e.target.value })}
                className={inputCls}
                placeholder="Falls back to product description"
              />
            </label>
            <label className="block sm:col-span-2">
              <span className="mb-1 block text-[11px] uppercase tracking-widest text-muted-foreground">
                SEO keywords (comma-separated)
              </span>
              <input
                value={v.seo_keywords_text}
                onChange={(e) => setV({ ...v, seo_keywords_text: e.target.value })}
                className={inputCls}
                placeholder="ilwir jersey, muslim football kit, breathable training top…"
              />
            </label>

            <div className="sm:col-span-2 rounded-2xl border border-border bg-card p-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-[11px] uppercase tracking-widest text-amber-300/80">
                  FAQ (rich-result eligible)
                </span>
                <button
                  type="button"
                  onClick={() => setV({ ...v, faq: [...v.faq, { q: "", a: "" }] })}
                  className="text-[11px] text-muted-foreground hover:text-foreground"
                >
                  + Add
                </button>
              </div>
              {v.faq.length === 0 && (
                <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-2.5 text-[11px] leading-relaxed text-amber-100">
                  <b>No FAQ authored.</b> The public product page will hide the FAQ block and
                  <b> no FAQPage JSON-LD</b> will be emitted (Google policy — never fake Q&A). Click{" "}
                  <i>Generate with AI</i> above, then edit the drafts before saving.
                </div>
              )}
              {v.faq.length > 0 && v.faq.some((r) => !r.q.trim() || !r.a.trim()) && (
                <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-2.5 text-[11px] leading-relaxed text-rose-100">
                  Some FAQ rows are missing a question or answer. Empty rows are dropped on save and
                  won't appear in JSON-LD.
                </div>
              )}

              <div className="space-y-2">
                {v.faq.map((row, idx) => (
                  <div key={idx} className="rounded-xl border border-border bg-card p-2">
                    <div className="flex items-center gap-2">
                      <input
                        value={row.q}
                        onChange={(e) => {
                          const next = [...v.faq];
                          next[idx] = { ...next[idx], q: e.target.value };
                          setV({ ...v, faq: next });
                        }}
                        placeholder="Question"
                        className={inputCls}
                      />
                      <button
                        type="button"
                        onClick={() => setV({ ...v, faq: v.faq.filter((_, i) => i !== idx) })}
                        className="rounded-full p-1 text-rose-300 hover:bg-rose-500/10"
                        title="Remove"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <textarea
                      rows={2}
                      value={row.a}
                      onChange={(e) => {
                        const next = [...v.faq];
                        next[idx] = { ...next[idx], a: e.target.value };
                        setV({ ...v, faq: next });
                      }}
                      placeholder="Answer"
                      className={`${inputCls} mt-1.5`}
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="sm:col-span-2 rounded-2xl border border-border bg-card p-3">
              <div className="mb-2 text-[11px] uppercase tracking-widest text-amber-300/80">
                ILWIR pillars · canonical 5 (Iman · Leadership · Workrate · Ikhlas · Respect)
              </div>
              {(["iman", "leadership", "workrate", "ikhlas", "respect"] as const).map((k) => (
                <label key={k} className="mb-2 block">
                  <span className="mb-1 block text-[10px] uppercase tracking-widest text-muted-foreground">
                    {k}
                  </span>
                  <textarea
                    rows={2}
                    value={v.pillars[k]}
                    onChange={(e) => setV({ ...v, pillars: { ...v.pillars, [k]: e.target.value } })}
                    className={inputCls}
                    placeholder={`How this product connects to ${k}…`}
                  />
                </label>
              ))}
            </div>

            <div className="sm:col-span-2">
              <button
                type="button"
                onClick={() => setV({ ...v, showSpinAdvanced: !v.showSpinAdvanced })}
                className="text-[11px] uppercase tracking-widest text-emerald-300/70 hover:text-muted-foreground"
              >
                {v.showSpinAdvanced ? "▾" : "▸"} 360° spin frames — advanced URL fallback
              </button>
              {v.showSpinAdvanced && (
                <textarea
                  rows={4}
                  placeholder={"https://…/frame-01.jpg\nhttps://…/frame-02.jpg"}
                  value={v.spin_frames_text}
                  onChange={(e) => setV({ ...v, spin_frames_text: e.target.value })}
                  className={`${inputCls} mt-2`}
                />
              )}
              <p className="mt-1 text-[10px] text-muted-foreground">
                Prefer the drag-drop spin uploader in the product detail view below the list.
              </p>
            </div>
          </div>
          <SeoPreviewPanel
            v={v}
            hasImage={
              (editing.product_images?.length ?? 0) > 0 ||
              savedImportedImages.length > 0 ||
              importedImages.length > 0
            }
          />
          {/* T040 — capabilities-driven checklist: the same reasons the server
            publish path enforces. Draft saves stay untouched. */}
          <PublishReadinessPanel truth={readinessTruth} assetsLoading={assetsLoading} />
          {/* A1 §5: license-code products deliver from the code pool and need no
            downloadable file. File-based downloads keep the existing uploader. */}
          {isLicenseCodeProduct ? (
            <LicenseCodePanel
              key={persistedProductId ?? "new-license-product"}
              productId={persistedProductId}
            />
          ) : v.product_kind === "digital_download" ? (
            <DigitalAssetPanel productId={v.id ?? null} />
          ) : null}
          {/* Save validation: block Save until Draft → Polish → FAQ + required
             fields are ready, and run a client-side JSON-LD validator so
             admins see honesty warnings before shipping to the storefront. */}
          {(() => {
            const missing: string[] = [];
            if (!v.title?.trim()) missing.push("title");
            if (!v.slug?.trim()) missing.push("slug");
            if (
              v.billing_free
                ? v.price_cents !== 0
                : v.product_kind !== "external_link" && !(v.price_cents > 0)
            ) {
              missing.push(v.billing_free ? "zero price for a free product" : "price > 0");
            }
            if (!v.description || v.description.trim().length < 40)
              missing.push("description (≥40 chars)");
            const hasImage =
              (editing.product_images?.length ?? 0) > 0 ||
              savedImportedImages.length > 0 ||
              importedImages.length > 0;
            if (!hasImage) missing.push("at least 1 image");
            const faqAuthored = (v.faq ?? []).filter((r: any) => r.q?.trim() && r.a?.trim());
            const faqIncomplete = (v.faq ?? []).some(
              (r: any) => (r.q?.trim() || r.a?.trim()) && !(r.q?.trim() && r.a?.trim()),
            );
            if (faqIncomplete) missing.push("finish every FAQ row (both Q + A)");
            if (missing.length || jsonLdErrors.length || jsonLdWarnings.length || feedDiffReport) {
              return (
                <div className="mt-4 space-y-2 text-xs">
                  {missing.length > 0 && (
                    <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3 text-amber-100">
                      <b>Publish readiness:</b> {missing.join(" · ")}. You can still save an
                      incomplete draft.
                    </div>
                  )}
                  {jsonLdErrors.length > 0 && (
                    <div className="rounded-2xl border border-rose-500/50 bg-rose-500/10 p-3 text-rose-100">
                      <b>JSON-LD errors — publishing blocked:</b>
                      <ul className="mt-1 list-disc pl-5">
                        {jsonLdErrors.map((w, i) => (
                          <li key={i}>{w}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {jsonLdWarnings.length > 0 && (
                    <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3 text-amber-100">
                      <div className="flex items-center justify-between gap-2">
                        <b>Honesty warnings (won't block save):</b>
                        <label className="inline-flex items-center gap-1 text-[11px] text-amber-200">
                          <input
                            type="checkbox"
                            checked={warningsAcked}
                            onChange={(e) => setWarningsAcked(e.target.checked)}
                          />
                          I've reviewed these
                        </label>
                      </div>
                      <ul className="mt-1 list-disc pl-5">
                        {jsonLdWarnings.map((w, i) => (
                          <li key={i}>{w}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {feedDiffReport && feedDiffReport.totalWarnings > 0 && (
                    <div className="rounded-2xl border border-rose-500/50 bg-rose-500/10 p-3 text-rose-100">
                      <b>Feed mapping needs review ({feedDiffReport.totalWarnings}):</b>
                      <div className="mt-2 grid gap-2 sm:grid-cols-3">
                        {(["google", "meta", "tiktok"] as const).map((ch) => {
                          const c = feedDiffReport.channels[ch] ?? { warnings: [] as string[] };
                          const s = feedDiffReport.storefront ?? {};
                          const w = c.warnings ?? [];
                          const Row = ({
                            label,
                            expected,
                            actual,
                          }: {
                            label: string;
                            expected?: any;
                            actual?: any;
                          }) => {
                            const mismatch = String(expected ?? "") !== String(actual ?? "");
                            return (
                              <div className="mt-1 text-[10px] leading-tight">
                                <div className="uppercase tracking-wider text-rose-200/60">
                                  {label}
                                </div>
                                <div className="text-foreground/80">
                                  <span className="opacity-60">expected:</span>{" "}
                                  {String(expected ?? "—")}
                                </div>
                                <div className={mismatch ? "text-rose-100" : "text-foreground/80"}>
                                  <span className="opacity-60">{ch}:</span> {String(actual ?? "—")}
                                </div>
                              </div>
                            );
                          };
                          return (
                            <div
                              key={ch}
                              className="rounded-lg border border-rose-500/30 bg-card p-2"
                            >
                              <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-rose-200/80">
                                {ch}
                              </div>
                              {w.length === 0 ? (
                                <div className="text-[11px] text-muted-foreground">✓ No issues</div>
                              ) : (
                                <ul className="list-disc pl-4 text-[11px]">
                                  {w.map((msg, i) => (
                                    <li key={i}>{msg}</li>
                                  ))}
                                </ul>
                              )}
                              <Row label="title" expected={s.title} actual={c.title} />
                              <Row label="price" expected={s.price} actual={c.price} />
                              <Row
                                label="availability"
                                expected={(s.stock ?? 0) > 0 ? "in stock" : "out of stock"}
                                actual={c.availability}
                              />
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              );
            }
            return null;
          })()}
          <div className="mt-6 flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={onCancel}
              disabled={
                saving || submitting !== null || publicationPending || publicationUnresolved
              }
              className="rounded-full px-4 py-2 text-sm text-muted-foreground disabled:opacity-50"
            >
              Cancel
            </button>
            {editing.id && (
              <button
                type="button"
                onClick={() => {
                  setHistoryOpen(true);
                  refetchHistory();
                }}
                className="inline-flex items-center gap-1.5 rounded-full bg-card px-4 py-2 text-sm text-foreground ring-1 ring-emerald-800/60 hover:bg-card"
                title="View timestamped AI draft snapshots and restore any of them"
              >
                <HistoryIcon className="h-3.5 w-3.5" /> History
              </button>
            )}
            {editing.id && (
              <button
                type="button"
                disabled={runningValidations}
                onClick={async () => {
                  setRunningValidations(true);
                  setJsonLdErrors([]);
                  setJsonLdWarnings([]);
                  setFeedDiffReport(null);
                  try {
                    // Step 1 — JSON-LD validator (blocking errors vs
                    // acknowledge-required warnings). We build the same
                    // FAQPage node the storefront will emit.
                    const cleanFaq = (v.faq ?? []).filter((r: any) => r.q?.trim() && r.a?.trim());
                    if (cleanFaq.length > 0) {
                      const faqNode = {
                        "@context": "https://schema.org",
                        "@type": "FAQPage",
                        mainEntity: cleanFaq.map((r: any) => ({
                          "@type": "Question",
                          name: r.q,
                          acceptedAnswer: { "@type": "Answer", text: r.a },
                        })),
                      };
                      const jr = validateJsonLd(faqNode);
                      const errs: string[] = [];
                      const warns: string[] = [];
                      if (!jr.ok)
                        jr.errors.forEach((e) =>
                          errs.push(`${e.type}: missing ${e.missing.join(", ")}`),
                        );
                      const suspicious = cleanFaq.filter((r: any) => r.a.length < 20);
                      if (suspicious.length)
                        warns.push(
                          `${suspicious.length} FAQ answer(s) look too short (<20 chars).`,
                        );
                      setJsonLdErrors(errs);
                      setJsonLdWarnings(warns);
                      if (errs.length) {
                        toast.error(`Validation blocked: ${errs.length} JSON-LD error(s).`);
                        return;
                      }
                      if (warns.length) {
                        toast.warning(`${warns.length} warning(s) — acknowledge to proceed.`);
                      }
                    }
                    // Step 2 — Feed diff (per-channel expected vs actual).
                    const report: any = await feedDiffFn({ data: { product_id: editing.id! } });
                    if (report?.included && (report.totalWarnings ?? 0) > 0) {
                      setFeedDiffReport({
                        channels: report.channels,
                        storefront: report.storefront ?? null,
                        totalWarnings: report.totalWarnings,
                      });
                      toast.error(
                        `Feed mapping mismatches (${report.totalWarnings}) need review. Use Review publication to check the saved product.`,
                      );
                      return;
                    }
                    toast.success(
                      "Feed checks passed. Use Review publication to check the saved product and payment methods.",
                    );
                  } catch (e: any) {
                    toast.error(`Validation failed: ${e?.message ?? "unknown"}`);
                  } finally {
                    setRunningValidations(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 px-4 py-2 text-sm text-amber-100 ring-1 ring-amber-400/40 hover:bg-amber-500/25 disabled:opacity-50"
                title="Check current JSON-LD and feed mappings. Review publication checks the saved product and payment methods."
              >
                {runningValidations ? "Running validations…" : "Run validations"}
              </button>
            )}
            {(["draft", "publish"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={async () => {
                  if (
                    submittingRef.current ||
                    publicationPending ||
                    publicationUnresolved ||
                    importing ||
                    polishing ||
                    generating
                  )
                    return;
                  submittingRef.current = true;
                  setSubmitting(mode);
                  try {
                    const frames = v.spin_frames_text
                      .split(/\r?\n/)
                      .map((s) => s.trim())
                      .filter(Boolean);
                    const benefits = v.benefits_text
                      .split(",")
                      .map((s: string) => s.trim())
                      .filter(Boolean);
                    const {
                      spin_frames_text,
                      benefits_text,
                      limited,
                      seo_title,
                      seo_description,
                      seo_keywords_text,
                      faq: faqDraft,
                      pillars: pillarsDraft,
                      showSpinAdvanced,
                      collection_id,
                      product_type,
                      google_product_category,
                      gender,
                      age_group,
                      material,
                      size_system,
                      size_type,
                      gtin,
                      mpn,
                      identifier_exists,
                      source_url,
                      source_brand,
                      pu_multiplier,
                      pu_duration_hours,
                      // T-014-052 — the three new fields are converted explicitly
                      // rather than riding through `...rest` into the payload as
                      // strings. `compare_at_price_text`/`unlock_level_text` must
                      // never reach the server; the schema would reject them and the
                      // DB would get a string where it wants an integer.
                      // T040 — same for the form-only `billing_free` toggle: the
                      // server takes `billing_model`, never the boolean.
                      compare_at_price_text,
                      unlock_level_text,
                      billing_free,
                      payment_rails: formPaymentRails,
                      external_url,
                      weight_g_text,
                      length_cm_text,
                      width_cm_text,
                      height_cm_text,
                      ...rest
                    } = v;
                    const compareAtPriceCents = compare_at_price_text.trim()
                      ? Math.round(Number(compare_at_price_text) * 100)
                      : null;
                    const unlockLevel = unlock_level_text.trim()
                      ? Math.max(0, Math.round(Number(unlock_level_text)))
                      : null;
                    const parcelInt = (text: string): number | null => {
                      const n = Number(text.trim());
                      return text.trim() && Number.isFinite(n) && n > 0 ? Math.round(n) : null;
                    };
                    const keywords = seo_keywords_text
                      .split(",")
                      .map((s: string) => s.trim())
                      .filter(Boolean);
                    const cleanFaq = (faqDraft ?? [])
                      .map((r) => ({ q: (r.q ?? "").trim(), a: (r.a ?? "").trim() }))
                      .filter((r) => r.q && r.a);
                    const cleanPillars: Record<string, string | null> = {};
                    for (const k of [
                      "iman",
                      "leadership",
                      "workrate",
                      "ikhlas",
                      "respect",
                    ] as const) {
                      const val = (pillarsDraft?.[k] ?? "").trim();
                      cleanPillars[k] = val ? val : null;
                    }
                    const hasAnyPillar = Object.values(cleanPillars).some((x) => !!x);
                    const metadata: any = {
                      ...mergeLicenseCodeProductMetadata(persistedProduct.metadata, {
                        isNewProduct: !persistedProductIdRef.current,
                        productKind: rest.product_kind,
                        digitalType: v.digital_type,
                      }),
                      benefits,
                      limited,
                      seo_title: seo_title || null,
                      seo_description: seo_description || null,
                      seo_keywords: keywords.length > 0 ? keywords : null,
                      product_type: product_type.trim() || null,
                      google_product_category: google_product_category.trim() || null,
                      gender: gender || null,
                      age_group: age_group || null,
                      material: material.trim() || null,
                      size_system: size_system.trim() || null,
                      size_type: size_type.trim() || null,
                      gtin: gtin.trim() || null,
                      mpn: mpn.trim() || null,
                      identifier_exists:
                        identifier_exists === "unknown" ? null : identifier_exists === "true",
                      source_url: source_url || null,
                      source_brand: source_brand || null,
                      power_up:
                        rest.product_kind === "power_up"
                          ? {
                              multiplier: Number(pu_multiplier) || null,
                              duration_hours: Number(pu_duration_hours) || null,
                            }
                          : null,
                    };
                    // Both buttons preserve FAQ/pillars in the private draft.
                    // Visibility changes are reviewed only after the complete save.
                    const payload: any = {
                      ...rest,
                      id: persistedProductIdRef.current ?? rest.id,
                      billing_model: billing_free ? "free" : "one_time",
                      external_url: external_url?.trim() ? external_url.trim() : null,
                      collection_id: collection_id || null,
                      spin_frames: frames.length > 0 ? frames : null,
                      metadata,
                      // T-014-052 — the two MISSING groups now reach the server.
                      compare_at_price_cents: compareAtPriceCents,
                      preorder: rest.preorder === true,
                      unlock_level: unlockLevel,
                      weight_g: parcelInt(weight_g_text),
                      length_cm: parcelInt(length_cm_text),
                      width_cm: parcelInt(width_cm_text),
                      height_cm: parcelInt(height_cm_text),
                      validation_intent: mode === "publish" ? "stage_publish" : "edit",
                    };
                    // Client-side JSON-LD validator: build the same FAQPage node
                    // we'd emit on the storefront and surface any missing/honesty
                    // issues inline before save.
                    const errors: string[] = [];
                    const warnings: string[] = [];
                    if (mode === "publish" && cleanFaq.length > 0) {
                      const faqNode = {
                        "@context": "https://schema.org",
                        "@type": "FAQPage",
                        mainEntity: cleanFaq.map((r) => ({
                          "@type": "Question",
                          name: r.q,
                          acceptedAnswer: { "@type": "Answer", text: r.a },
                        })),
                      };
                      const result = validateJsonLd(faqNode);
                      if (!result.ok) {
                        result.errors.forEach((e) =>
                          errors.push(`${e.type}: missing ${e.missing.join(", ")}`),
                        );
                      }
                      const suspicious = cleanFaq.filter((r) => r.a.length < 20);
                      if (suspicious.length)
                        warnings.push(
                          `${suspicious.length} FAQ answer(s) look too short (<20 chars) — consider writing longer answers.`,
                        );
                    }
                    // Pre-publish feed mapping re-check: mirror the rules in
                    // store-feed-diff so we block on the same issues the ad
                    // channels reject (long titles, missing image, price <=0).
                    if (mode === "publish") {
                      const titleLen = (v.title ?? "").trim().length;
                      if (titleLen > 150)
                        errors.push(
                          `Feed rule: title is ${titleLen} chars — Google Merchant hard-caps at 150.`,
                        );
                      if (titleLen < 10)
                        warnings.push(
                          "Feed rule: title is very short (<10 chars) — ad channels prefer 20–70.",
                        );
                      const imageCount =
                        (editing.product_images?.length ?? 0) +
                        savedImportedImages.length +
                        importedImages.length;
                      if (imageCount === 0)
                        errors.push(
                          "Feed rule: at least one product image is required for Meta/Google/TikTok feeds.",
                        );
                      if (
                        !billing_free &&
                        rest.product_kind !== "external_link" &&
                        !(v.price_cents > 0)
                      )
                        errors.push("Feed rule: price must be greater than 0 for paid channels.");
                      // T-014-052 — store-badges.ts marks a product "sale" when
                      // compare_at_price_cents > price_cents. A compare price BELOW
                      // the price therefore renders a struck-through price lower than
                      // what you pay, which is a false discount claim. Block it here
                      // rather than letting the badge contradict the price.
                      if (compareAtPriceCents != null && compareAtPriceCents <= v.price_cents)
                        errors.push(
                          "Compare-at price must be higher than the price — a lower 'was' price is a false discount.",
                        );
                      if (!v.description || v.description.trim().length < 40)
                        errors.push("Feed rule: description must be at least 40 characters.");
                      if (v.gtin && !/^\d{8,14}$/.test(v.gtin))
                        errors.push("Feed rule: GTIN must contain 8-14 digits or be left blank.");
                      const isApparel = /apparel|clothing|sportswear/i.test(
                        `${v.google_product_category} ${v.product_type}`,
                      );
                      if (isApparel) {
                        if (!v.gender)
                          errors.push(
                            "Apparel feed rule: gender is required (male, female, or unisex).",
                          );
                        if (!v.age_group)
                          errors.push(
                            "Apparel feed rule: age group is required for free listings.",
                          );
                        const variants = editing.product_variants ?? [];
                        if (variants.some((variant: any) => !variant.size))
                          errors.push("Apparel feed rule: every variant needs a size.");
                        if (variants.some((variant: any) => !variant.color))
                          errors.push("Apparel feed rule: every variant needs a color.");
                      }
                      if (!v.product_type)
                        warnings.push(
                          "Catalog quality: add a detailed product type so channels can classify and report it accurately.",
                        );
                      if (v.identifier_exists === "unknown")
                        warnings.push(
                          "Catalog honesty: confirm whether manufacturer identifiers exist; the feed will not guess.",
                        );
                    }
                    setJsonLdErrors(errors);
                    setJsonLdWarnings(warnings);
                    if (errors.length && mode === "publish") {
                      toast.error("JSON-LD errors — fix before publishing");
                      return;
                    }
                    if (warnings.length && mode === "publish" && !warningsAcked) {
                      toast.error("Review the honesty warnings and tick the checkbox to continue");
                      return;
                    }
                    // Feed diagnostics remain available through Run validations.
                    // Publication previews saved content/media after this complete save.
                    let productId: string;
                    let savedProduct: Awaited<ReturnType<typeof onSave>>;
                    try {
                      const { saved, productId: savedProductId } = await saveProductWithContent({
                        mode: mode === "publish" ? "stage_publish" : "draft",
                        payload,
                        fallbackProductId: rest.id,
                        faq: cleanFaq.length > 0 ? cleanFaq : null,
                        pillars: hasAnyPillar ? (cleanPillars as any) : null,
                        saveProduct: async (body) => {
                          const row = await onSave(body);
                          // Preserve the id before the independent draft write can fail.
                          if (row?.id) {
                            persistedProductIdRef.current = row.id;
                            setPersistedProductId(row.id);
                            setPersistedProduct(row);
                            setV((previous) => ({ ...previous, id: row.id }));
                          }
                          return row;
                        },
                        saveDraft: upsertDraft,
                      });
                      productId = savedProductId;
                      savedProduct = saved;
                    } catch (e: any) {
                      // D-03: the parent's onSave already toasted the server's
                      // reason; the form state is kept so the admin can fix it.
                      if (!wasErrorToasted(e))
                        toast.error(`Save failed: ${e?.message ?? "unknown"}`);
                      return;
                    }
                    // Snapshot to draft history (best-effort, non-blocking).
                    if (productId) {
                      saveHistory({
                        data: {
                          product_id: productId,
                          snapshot: { ...payload, faq: cleanFaq, pillars: cleanPillars, mode },
                          label:
                            mode === "publish" ? "Publication review snapshot" : "Draft snapshot",
                        },
                      }).catch(() => {});
                    }
                    qcInner.invalidateQueries({ queryKey: ["admin-product-draft-ids"] });
                    qcInner.invalidateQueries({ queryKey: ["product-draft", productId] });
                    let imageFailures = 0;
                    if (productId && importedImages.length > 0) {
                      let ok = 0;
                      for (const url of Array.from(new Set(importedImages))) {
                        try {
                          let progress = importedImageProgress.current.get(url);
                          if (!progress) {
                            const branded = await brandFn({ data: { url } });
                            progress = {
                              plainUrl: branded.plainUrl,
                              brandedUrl: branded.brandedUrl,
                              plainPosition: nextImagePositionRef.current++,
                              brandedPosition: branded.brandedUrl
                                ? nextImagePositionRef.current++
                                : undefined,
                              plainSaved: false,
                              brandedSaved: false,
                            };
                            importedImageProgress.current.set(url, progress);
                            try {
                              const check = await validateImg({ data: { url: progress.plainUrl } });
                              if (check.errors?.length)
                                toast.error(`Image issue: ${check.errors[0]}`);
                              else if (check.warnings?.length)
                                toast.warning(`Image warning: ${check.warnings[0]}`);
                            } catch {
                              /* validation failure never blocks save */
                            }
                          }
                          if (!progress.plainSaved) {
                            const alt = defaultImageAlt(v.title, progress.plainPosition);
                            await addImg({
                              data: {
                                product_id: productId,
                                url: progress.plainUrl,
                                position: progress.plainPosition,
                                alt,
                              },
                            });
                            progress.plainSaved = true;
                            const savedImage = { url: progress.plainUrl, alt };
                            setSavedImportedImages((images) => [...images, savedImage]);
                          }
                          if (progress.brandedUrl && !progress.brandedSaved) {
                            const position = progress.brandedPosition!;
                            const alt =
                              `${defaultImageAlt(v.title, position)} (ILWIR branded)`.slice(0, 200);
                            await addImg({
                              data: {
                                product_id: productId,
                                url: progress.brandedUrl,
                                position,
                                alt,
                              },
                            });
                            progress.brandedSaved = true;
                            const savedImage = { url: progress.brandedUrl, alt };
                            setSavedImportedImages((images) => [...images, savedImage]);
                          }
                          // Retain partial attachment progress; remove only completed imports.
                          setImportedImages((images) => images.filter((image) => image !== url));
                          ok++;
                        } catch (e: any) {
                          imageFailures += 1;
                          toast.error(
                            `Couldn't rehost ${url.slice(0, 40)}… — ${e?.message ?? "failed"}`,
                          );
                        }
                      }
                      if (ok > 0)
                        toast.success(
                          `Imported ${ok} image${ok === 1 ? "" : "s"} (plain + ILWIR-branded)`,
                        );
                    }
                    if (imageFailures > 0) {
                      toast.error(
                        "Product saved, but one or more images were not persisted. Review and retry.",
                      );
                      return;
                    }
                    if (mode === "publish" || savedProduct?.publication_required === true) {
                      setPublicationTarget(productId);
                      setPublicationReview((review) => review + 1);
                      setPublicationOpen(true);
                      return;
                    }
                    // Spec 016 FR-016-10: say what really happened. Core fields
                    // (title, price, description, photos, variants) of an ACTIVE
                    // product are written to the live row by either button; only
                    // the FAQ/pillars stay in draft until separately published.
                    toast.success(
                      savedProduct?.is_active
                        ? "Saved — changes are live on the store (FAQ/pillars kept as draft)"
                        : "Draft saved (not visible to shoppers yet)",
                    );
                    onSaveComplete();
                  } finally {
                    submittingRef.current = false;
                    setSubmitting(null);
                  }
                }}
                disabled={
                  saving ||
                  submitting !== null ||
                  publicationOpen ||
                  publicationPending ||
                  publicationUnresolved ||
                  importing ||
                  polishing ||
                  generating ||
                  !v.title?.trim() ||
                  !v.slug?.trim() ||
                  (mode === "publish" &&
                    (!readiness.ok ||
                      (v.faq ?? []).some(
                        (r: any) => (r.q?.trim() || r.a?.trim()) && !(r.q?.trim() && r.a?.trim()),
                      )))
                }
                className={
                  mode === "publish"
                    ? "rounded-full bg-emerald-500 px-5 py-2 text-sm font-semibold text-emerald-950 hover:bg-emerald-400 disabled:opacity-50"
                    : "rounded-full bg-emerald-500/15 px-5 py-2 text-sm font-semibold text-foreground ring-1 ring-emerald-400/30 hover:bg-emerald-500/25 disabled:opacity-50"
                }
                title={
                  mode === "publish"
                    ? readiness.ok
                      ? "Save the product and review publication; FAQ and pillar content stays in draft"
                      : `Publish blocked: ${readiness.reasons.join(", ")}`
                    : "Save FAQ + pillars as a private draft (invisible to shoppers)"
                }
              >
                {submitting === mode || (saving && submitting === null)
                  ? "Saving…"
                  : mode === "publish"
                    ? "Review publication"
                    : "Save draft"}
              </button>
            ))}
          </div>
          {hasPendingDraft && (
            <p className="mt-2 text-right text-[11px] text-amber-300/80">
              FAQ / pillar content is kept as a private draft. Publish that content separately from
              its draft comparison.
            </p>
          )}
          {error && <p className="mt-2 text-xs text-rose-400">{error}</p>}
        </fieldset>
      </div>
      {publicationTarget && (
        <ProductPublicationConfirmation
          productId={publicationTarget}
          review={publicationReview}
          open={publicationOpen}
          onOpenChange={setPublicationOpen}
          onPendingChange={setPublicationPending}
          onUnresolvedChange={setPublicationUnresolved}
          onPublished={(receipt) => {
            // A durable receipt alone does not prove the product is still live.
            if (receipt.read_back !== "verified" || receipt.published !== true) return;
            for (const queryKey of [
              ["admin-products"],
              ["storefront"],
              ["admin-product-draft-ids"],
              ["staging-state"],
            ]) {
              void qcInner.invalidateQueries({ queryKey });
            }
            toast.success(
              receipt.replayed
                ? "Publication already recorded — current product verified live"
                : "Published — product verified live (FAQ/pillars kept as draft)",
            );
            if (receipt.changed && !receipt.replayed) {
              logDraftEvent({
                data: {
                  product_id: receipt.id,
                  action: "product_published",
                  details: { title: v.title, audit_id: receipt.audit_id },
                },
              }).catch(() => {});
            }
            onSaveComplete();
          }}
        />
      )}
      {historyOpen && (
        <div
          className="fixed inset-0 z-50 flex items-stretch justify-end bg-card p-0 sm:p-4"
          onClick={() => setHistoryOpen(false)}
        >
          <div
            className="ml-auto flex h-full w-full max-w-md flex-col overflow-hidden rounded-none border border-emerald-800/40 bg-card sm:rounded-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border p-4">
              <h4 className="text-sm font-semibold text-foreground">Draft history</h4>
              <button
                onClick={() => setHistoryOpen(false)}
                className="text-xs text-muted-foreground hover:text-foreground"
              >
                Close
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 text-xs text-foreground/80">
              {!historyRows || historyRows.length === 0 ? (
                <p className="text-muted-foreground">
                  No draft snapshots yet — each save records a timestamped version here.
                </p>
              ) : (
                <>
                  <div className="mb-3 rounded-lg border border-border bg-card p-2 text-[11px] text-muted-foreground">
                    Tick two snapshots below to compare their differences side by side.
                  </div>
                  <ul className="space-y-2">
                    {historyRows.map((row: any) => {
                      const [aId, bId] = compareIds;
                      const checked = aId === row.id || bId === row.id;
                      return (
                        <li key={row.id} className="rounded-xl border border-border bg-card p-3">
                          <div className="flex items-center justify-between gap-2">
                            <label className="flex flex-1 items-start gap-2 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    if (!aId) setCompareIds([row.id, bId]);
                                    else if (!bId) setCompareIds([aId, row.id]);
                                    else setCompareIds([bId, row.id]);
                                  } else {
                                    setCompareIds([
                                      aId === row.id ? null : aId,
                                      bId === row.id ? null : bId,
                                    ]);
                                  }
                                }}
                                className="mt-1"
                              />
                              <div>
                                <div className="text-foreground">{row.label ?? "Snapshot"}</div>
                                <div className="text-[10px] text-muted-foreground">
                                  {new Date(row.created_at).toLocaleString()}
                                </div>
                              </div>
                            </label>
                            <div className="flex gap-1.5">
                              <button
                                type="button"
                                onClick={() => setRestoreConfirm(row)}
                                className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2 py-1 text-[11px] text-foreground ring-1 ring-emerald-400/30 hover:bg-emerald-500/30"
                              >
                                <RotateCcw className="h-3 w-3" /> Restore
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  await deleteHistory({ data: { id: row.id } });
                                  refetchHistory();
                                }}
                                className="rounded-full px-2 py-1 text-[11px] text-rose-300/80 hover:text-rose-200"
                              >
                                Delete
                              </button>
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                  {compareIds[0] &&
                    compareIds[1] &&
                    (() => {
                      const a = historyRows.find((r: any) => r.id === compareIds[0]);
                      const b = historyRows.find((r: any) => r.id === compareIds[1]);
                      if (!a || !b) return null;
                      const keys = ["title", "description", "price_cents", "faq", "pillars"];
                      const diffs = keys.filter(
                        (k) =>
                          JSON.stringify((a.snapshot as any)?.[k]) !==
                          JSON.stringify((b.snapshot as any)?.[k]),
                      );
                      return (
                        <div className="mt-4 rounded-xl border border-emerald-800/40 bg-card p-3">
                          <div className="mb-2 text-[11px] font-semibold text-muted-foreground">
                            Diff: {new Date(a.created_at).toLocaleString()} →{" "}
                            {new Date(b.created_at).toLocaleString()}
                          </div>
                          {diffs.length === 0 ? (
                            <div className="text-[11px] text-emerald-300">
                              No differences in tracked fields.
                            </div>
                          ) : (
                            <div className="space-y-2">
                              {diffs.map((k) => (
                                <div key={k} className="grid grid-cols-2 gap-2 text-[11px]">
                                  <div className="rounded bg-rose-500/10 p-2 ring-1 ring-rose-500/30">
                                    <div className="mb-1 text-rose-200/80">{k} — before</div>
                                    <pre className="whitespace-pre-wrap break-words text-rose-100/90">
                                      {JSON.stringify((a.snapshot as any)?.[k] ?? null, null, 2)}
                                    </pre>
                                  </div>
                                  <div className="rounded bg-emerald-500/10 p-2 ring-1 ring-emerald-500/30">
                                    <div className="mb-1 text-muted-foreground/80">{k} — after</div>
                                    <pre className="whitespace-pre-wrap break-words text-foreground/90">
                                      {JSON.stringify((b.snapshot as any)?.[k] ?? null, null, 2)}
                                    </pre>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })()}
                </>
              )}
            </div>
            {preRestoreV && (
              <div className="border-t border-border bg-emerald-950/60 p-3 text-[11px] text-foreground">
                Restored a previous snapshot.{" "}
                <button
                  onClick={() => {
                    setV(preRestoreV);
                    setPreRestoreV(null);
                    toast.success("Reverted to your previous edits");
                  }}
                  className="ml-1 rounded-full bg-emerald-500/25 px-2 py-0.5 ring-1 ring-emerald-400/30 hover:bg-emerald-500/35"
                >
                  Undo restore
                </button>
              </div>
            )}
          </div>
        </div>
      )}
      {restoreConfirm && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4"
          onClick={() => setRestoreConfirm(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-emerald-800/40 bg-card p-5 text-sm text-foreground"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-2 text-base font-semibold">Restore this snapshot?</div>
            <div className="mb-4 text-xs text-muted-foreground">
              This will replace your current edits (title, description, price, FAQ, pillars) with
              the snapshot from{" "}
              <span className="text-foreground">
                {new Date(restoreConfirm.created_at).toLocaleString()}
              </span>
              . You can undo right after.
            </div>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setRestoreConfirm(null)}
                className="rounded-full px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  const s = restoreConfirm.snapshot ?? {};
                  setPreRestoreV(v);
                  setV((prev: any) => ({
                    ...prev,
                    title: s.title ?? prev.title,
                    description: s.description ?? prev.description,
                    price_cents: s.price_cents ?? prev.price_cents,
                    faq: (s.faq ?? prev.faq) as any,
                    pillars: (s.pillars ?? prev.pillars) as any,
                  }));
                  toast.success("Restored — review then Save to persist");
                  if (editing?.id) {
                    logDraftEvent({
                      data: {
                        product_id: editing.id,
                        action: "draft_restored",
                        details: {
                          snapshot_id: restoreConfirm.id,
                          snapshot_at: restoreConfirm.created_at,
                        },
                      },
                    }).catch(() => {});
                  }
                  setRestoreConfirm(null);
                }}
                className="rounded-full bg-emerald-500/30 px-3 py-1.5 text-xs text-foreground ring-1 ring-emerald-400/40 hover:bg-emerald-500/40"
              >
                Restore
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
