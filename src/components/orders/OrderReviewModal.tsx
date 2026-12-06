import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { BadgeCheck, Camera, Loader2, Sparkles, Star, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import {
  getReviewPhotoUploadUrl,
  submitProductReview,
} from "@/lib/store-reviews.functions";
import { getProductReviewCopy } from "@/lib/store/review-copy";
import { useI18n } from "@/lib/i18n";

export type ReviewableOrderProduct = {
  productId: string;
  productSlug?: string | null;
  productTitle: string;
  productKind?: string | null;
  deliveryMethod?: string | null;
  existingReview?: {
    id: string;
    rating: number;
    body: string | null;
    photo_url: string | null;
  } | null;
};

export interface OrderReviewModalProps {
  open: boolean;
  onClose: () => void;
  orderId: string;
  orderRef: string;
  isFree?: boolean;
  products: ReviewableOrderProduct[];
  initialProductId?: string | null;
  /** Star 1..5 preselected from an email deep link (`?rating=`). Applies to the deep-linked product only. */
  initialRating?: number | null;
  onSubmitted?: (productId: string, productSlug?: string | null) => void;
}

const ALLOWED_PHOTO_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

export function OrderReviewModal({
  open,
  onClose,
  orderId,
  orderRef,
  isFree = false,
  products,
  initialProductId,
  initialRating = null,
  onSubmitted,
}: OrderReviewModalProps) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const submitFn = useServerFn(submitProductReview);
  const uploadUrlFn = useServerFn(getReviewPhotoUploadUrl);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [selectedProductId, setSelectedProductId] = useState<string>(
    initialProductId ?? products[0]?.productId ?? "",
  );
  const selected = useMemo(
    () => products.find((p) => p.productId === selectedProductId) ?? products[0] ?? null,
    [products, selectedProductId],
  );

  const [rating, setRating] = useState<number>(selected?.existingReview?.rating ?? 0);
  const [hoverRating, setHoverRating] = useState<number>(0);
  const [body, setBody] = useState<string>(selected?.existingReview?.body ?? "");
  const [photoUrl, setPhotoUrl] = useState<string | null>(selected?.existingReview?.photo_url ?? null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  useEffect(() => {
    if (!open) return;
    const nextId = initialProductId ?? products[0]?.productId ?? "";
    setSelectedProductId(nextId);
  }, [open, initialProductId, products]);

  useEffect(() => {
    if (!selected) return;
    const preselect =
      initialRating && initialRating >= 1 && initialRating <= 5 && selected.productId === initialProductId
        ? initialRating
        : null;
    setRating(preselect ?? selected.existingReview?.rating ?? 0);
    setHoverRating(0);
    setBody(selected.existingReview?.body ?? "");
    setPhotoUrl(selected.existingReview?.photo_url ?? null);
  }, [selected, initialRating, initialProductId]);

  const copy = useMemo(
    () =>
      getProductReviewCopy({
        product_kind: selected?.productKind,
        delivery_method: selected?.deliveryMethod,
        title: selected?.productTitle,
      }),
    [selected],
  );

  const submit = useMutation({
    mutationFn: async () => {
      if (!selected) throw new Error(t("ord.review.selectProduct"));
      if (rating < 1 || rating > 5) throw new Error("Choose a star rating from 1 to 5.");
      return submitFn({
        data: {
          product_id: selected.productId,
          order_id: orderId,
          rating,
          body: body.trim() || null,
          photo_url: photoUrl,
        },
      });
    },
    onSuccess: (res) => {
      if (res.xpAwarded > 0) {
        toast.success(`Review published · +${res.xpAwarded} XP awarded`);
      } else {
        toast.success(t("ord.review.updated"));
      }
      void qc.invalidateQueries({ queryKey: ["my-orders"] });
      void qc.invalidateQueries({ queryKey: ["xp"] });
      if (selected?.productSlug) {
        void qc.invalidateQueries({ queryKey: ["storefront", "live", "product", selected.productSlug] });
        void qc.invalidateQueries({ queryKey: ["product-reviews", selected.productSlug] });
      }
      onSubmitted?.(selected?.productId ?? "", selected?.productSlug);
      onClose();
    },
    onError: (err: Error) => {
      toast.error(err.message || t("ord.review.submitError"));
    },
  });

  async function handlePhotoSelect(file: File | null) {
    if (!file || !selected) return;
    if (!ALLOWED_PHOTO_TYPES.has(file.type)) {
      toast.error(t("ord.review.photoType"));
      return;
    }
    if (file.size > MAX_PHOTO_BYTES) {
      toast.error(t("ord.review.photoTooBig"));
      return;
    }
    setUploadingPhoto(true);
    try {
      const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
      const { signedUrl, publicUrl } = await uploadUrlFn({
        data: { product_id: selected.productId, ext },
      });
      const putRes = await fetch(signedUrl, {
        method: "PUT",
        headers: { "Content-Type": file.type },
        body: file,
      });
      if (!putRes.ok) throw new Error(t("ord.review.photoFailed"));
      setPhotoUrl(publicUrl);
      toast.success(t("ord.review.photoAttached"));
    } catch (err: any) {
      toast.error(err?.message ?? t("ord.review.uploadError"));
    } finally {
      setUploadingPhoto(false);
    }
  }

  if (!open || !selected) return null;
  if (typeof document === "undefined") return null;

  const cleanRef = orderRef.replace(/^#+/, "");
  const activeStars = hoverRating || rating;
  const isEditing = Boolean(selected.existingReview);

  return createPortal(
    <div
      data-testid="order-review-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="order-review-modal-title"
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submit.isPending) onClose();
      }}
    >
      <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-gold/25 bg-card p-5 text-pearl shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-gold">
              Order #{cleanRef}
            </p>
            <h2 id="order-review-modal-title" className="mt-0.5 font-display text-base font-bold text-pearl">
              {copy.modalTitle}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("ord.review.closeAria")}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-border text-mist hover:text-pearl"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-emerald-300 ring-1 ring-emerald-400/30">
            <BadgeCheck className="h-3 w-3" />
            {isFree ? t("ord.review.verifiedFree") : t("ord.review.verifiedPurchase")}
          </span>
          {!isEditing && (
            <span className="inline-flex items-center gap-1 rounded-full bg-gold/15 px-2.5 py-0.5 text-[10px] font-semibold text-gold ring-1 ring-gold/30">
              <Sparkles className="h-3 w-3" />
              {copy.xpNote}
            </span>
          )}
        </div>

        {products.length > 1 && (
          <div className="mt-4">
            <label className="text-xs font-medium text-mist">
              Choose item to review
              <select
                value={selected.productId}
                onChange={(e) => setSelectedProductId(e.target.value)}
                className="mt-1 block min-h-11 w-full rounded-xl border border-border bg-background px-3 text-sm text-pearl focus:border-gold focus:outline-none"
              >
                {products.map((p) => (
                  <option key={p.productId} value={p.productId}>
                    {p.productTitle}
                    {p.existingReview ? ` (${p.existingReview.rating}★)` : ""}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}

        {products.length === 1 && (
          <p className="mt-3 text-xs font-medium text-pearl/85">{selected.productTitle}</p>
        )}

        <div
          role="radiogroup"
          aria-label={t("ord.review.starAria")}
          className="mt-4 flex items-center gap-1"
          onKeyDown={(e) => {
            if (e.key === "ArrowRight" || e.key === "ArrowUp") {
              e.preventDefault();
              setRating((r) => Math.min(5, Math.max(1, r + 1)));
            } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
              e.preventDefault();
              setRating((r) => Math.max(1, r - 1));
            }
          }}
        >
          {[1, 2, 3, 4, 5].map((n) => {
            const active = n <= activeStars;
            return (
              <button
                key={n}
                type="button"
                role="radio"
                aria-checked={rating === n}
                aria-label={`${n} out of 5 stars`}
                onMouseEnter={() => setHoverRating(n)}
                onMouseLeave={() => setHoverRating(0)}
                onClick={() => setRating(n)}
                className="grid h-11 w-11 place-items-center rounded-full transition-transform hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold motion-reduce:hover:scale-100"
              >
                <Star
                  className={`h-7 w-7 transition-colors ${
                    active ? "fill-amber-400 text-amber-400 drop-shadow-[0_0_8px_rgba(251,191,36,0.45)]" : "text-mist/60"
                  }`}
                />
              </button>
            );
          })}
          {rating > 0 && (
            <span className="ml-2 text-xs font-semibold text-gold">{rating}.0 / 5</span>
          )}
        </div>

        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          maxLength={1000}
          rows={3}
          placeholder={copy.placeholder}
          className="mt-3 w-full resize-none rounded-xl border border-border bg-background/80 px-3 py-2.5 text-sm text-pearl placeholder:text-mist focus:border-gold/50 focus:outline-none"
        />

        <div className="mt-3">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0] ?? null;
              void handlePhotoSelect(f);
              e.target.value = "";
            }}
          />
          {photoUrl ? (
            <div className="relative inline-block">
              <img
                src={photoUrl}
                alt={t("ord.review.previewAria")}
                className="h-20 w-20 rounded-xl object-cover ring-1 ring-border"
              />
              <button
                type="button"
                onClick={() => setPhotoUrl(null)}
                aria-label={t("ord.review.removePhotoAria")}
                className="absolute -right-2 -top-2 grid h-6 w-6 place-items-center rounded-full bg-rose-600 text-white shadow"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={uploadingPhoto}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-full border border-border bg-background/60 px-3.5 py-1.5 text-xs font-medium text-mist hover:border-gold/40 hover:text-pearl disabled:opacity-50"
            >
              {uploadingPhoto ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Camera className="h-3.5 w-3.5" />
              )}
              {uploadingPhoto ? t("ord.review.uploading") : t("ord.review.addPhoto")}
            </button>
          )}
        </div>

        <div className="mt-5 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={submit.isPending}
            className="inline-flex min-h-[44px] items-center rounded-full border border-border px-4 text-xs font-semibold text-mist hover:text-pearl"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => submit.mutate()}
            disabled={rating === 0 || submit.isPending || uploadingPhoto}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-amber-400 px-5 text-xs font-bold text-onyx transition hover:bg-amber-300 disabled:opacity-50"
          >
            {submit.isPending ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                {t("ord.review.saving")}
              </>
            ) : isEditing ? (
              t("ord.review.updateCta")
            ) : (
              t("ord.review.postCta")
            )}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
