import React, { useMemo } from "react";
import {
  evaluatePublishReadiness,
  type ProductCatalogTruth,
  type PublishReadinessReason,
} from "@/lib/store-product-truth";

/** Human copy per readiness code — the code stays machine-readable for i18n. */
export const READINESS_COPY: Record<PublishReadinessReason, string> = {
  missing_title: "Add a public product title.",
  missing_slug: "Add a public product URL slug.",
  missing_description: "Write a description of at least 40 characters.",
  missing_image: "Attach at least one product image.",
  missing_alt: "Every image needs alt text describing that frame.",
  bad_image_format: "Use photo formats (WebP/AVIF/JPG/PNG) — see the media standard.",
  no_variants: "Add at least one variant with price and stock.",
  missing_price: "Set a selling price greater than zero (or mark Free with price 0).",
  missing_stock_policy: "Give a variant stock, or set an inventory policy.",
  missing_asset: "Attach the downloadable file (Digital file panel below).",
  bad_external_url: "Add the external product URL.",
  not_https: "The external URL must start with https://.",
  free_price_not_zero: "Free products must be priced at 0.",
};

/**
 * Spec 015 T040 / FR-A03 — publish readiness checklist driven by the same
 * `evaluatePublishReadiness` the server publish path enforces, so the dialog
 * can never show "ready" for a product the server would refuse.
 */
export function PublishReadinessPanel({
  truth,
  assetsLoading,
}: {
  truth: ProductCatalogTruth;
  assetsLoading: boolean;
}) {
  const readiness = useMemo(() => evaluatePublishReadiness(truth), [truth]);
  if (readiness.ok && !assetsLoading) {
    return (
      <div
        className="mt-4 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs text-emerald-100"
        data-testid="publish-readiness-ok"
      >
        <b>Publish readiness:</b> all checks pass — safe to publish.
      </div>
    );
  }
  return (
    <div
      className="mt-4 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-100"
      data-testid="publish-readiness-reasons"
    >
      <b>Publish readiness:</b>
      <ul className="mt-1 list-disc pl-5">
        {readiness.reasons.map((r) => (
          <li key={r}>{READINESS_COPY[r] ?? r}</li>
        ))}
        {assetsLoading && <li>Checking the attached file…</li>}
      </ul>
      <p className="mt-1 text-[11px] text-amber-200/80">
        You can still save an incomplete draft — publishing stays blocked until these clear.
      </p>
    </div>
  );
}
