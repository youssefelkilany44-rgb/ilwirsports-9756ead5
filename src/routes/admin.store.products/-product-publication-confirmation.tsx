import { useCallback, useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  previewProductPublicationFn,
  confirmProductPublicationFn,
} from "@/lib/store/product-publication.functions";
import type { ProductRailView, RailFlags } from "@/lib/store/product-rail-policy";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type PublicationPreview = {
  product_id: string;
  title: string | null;
  publishable: boolean;
  reasons: string[];
  publication_revision: string;
  configuration_revision: string;
  effective_payment_rails: RailFlags;
  payment_rail_diagnostics: ProductRailView["rails"];
  confirm_token?: string;
  next_action: string;
};

export type ProductPublicationReceipt = {
  id: string;
  published: boolean | null;
  committed_published: true;
  changed: boolean;
  committed_changed: boolean;
  replayed: boolean;
  audit_id: string;
  read_back: "verified" | "superseded" | "unavailable";
};

const railLabels = { hitpay: "HitPay", whatsapp: "WhatsApp", duitnow: "DuitNow QR" };
const railReasons = {
  available: "Available",
  free_claim: "Free claim",
  global_disabled: "Global switch is off",
  acceptance_paused: "Selected; checkout approval is separate",
  provider_not_configured: "Provider is not configured",
  domain_restricted: "Unavailable for this product domain",
  product_disabled: "Product preference is off",
};
const reasonLabels: Record<string, string> = {
  missing_title: "Add a product title.",
  missing_slug: "Add a product URL slug.",
  missing_description: "Add a product description.",
  missing_image: "Attach a stored product image.",
  missing_alt: "Add alternative text to every image.",
  bad_image_format: "Use a supported catalog image format.",
  no_variants: "Add a product variant.",
  missing_price: "Set a valid selling price.",
  missing_stock_policy: "Set a valid inventory policy.",
  missing_asset: "Attach a current digital file.",
  bad_external_url: "Set a valid external link.",
  not_https: "Use an HTTPS external link.",
  free_price_not_zero: "A free product must have a zero price.",
  payment_rail_unavailable:
    "Configure at least one available payment method for this paid product.",
  boost_rail_invalid: "Boost products require the HitPay-only payment preference.",
  archived_or_revision_draft: "This archived product or revision draft cannot be published.",
  publication_state_unavailable: "The saved product could not be read. Request another preview.",
  publication_preview_stale: "The saved product changed. Request another preview.",
};

function errorMessage(error: unknown): string {
  const message = error && typeof error === "object" && "message" in error ? error.message : null;
  return typeof message === "string" ? message : "The publication result could not be verified.";
}

function isKnownRefusal(error: unknown): boolean {
  const value = error as {
    code?: string;
    name?: string;
    reasons?: unknown[];
    message?: string;
  } | null;
  if (Array.isArray(value?.reasons) && value.reasons.length > 0) return true;
  if (
    value?.name === "PublishNotReadyError" ||
    value?.message?.startsWith("Can't publish product:")
  )
    return true;
  if (
    value?.code === "STAFF_REQUIRED" ||
    value?.name === "StaffAccessError" ||
    value?.message === "Staff access required"
  )
    return true;
  return (
    /^(confirm_token_(?:expired|invalid|stale)|publication_(?:confirmation_required|busy))$/.test(
      value?.code ?? value?.message ?? "",
    ) || value?.code === "PUBLISH_NOT_READY"
  );
}

/** Keep this component mounted while hidden so an uncertain operation keeps its original token. */
export function ProductPublicationConfirmation({
  productId,
  review,
  open,
  onOpenChange,
  onPendingChange,
  onUnresolvedChange,
  onPublished,
}: {
  productId: string;
  review: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPendingChange: (pending: boolean) => void;
  onUnresolvedChange: (unresolved: boolean) => void;
  onPublished: (receipt: ProductPublicationReceipt) => void;
}) {
  const readPreview = useServerFn(previewProductPublicationFn);
  const confirm = useServerFn(confirmProductPublicationFn);
  const [preview, setPreview] = useState<PublicationPreview | null>(null);
  const [loading, setLoading] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<ProductPublicationReceipt | null>(null);
  const [uncertain, setUncertain] = useState(false);
  const [needsPreview, setNeedsPreview] = useState(false);
  const requestVersion = useRef(0);
  const pendingRef = useRef(false);

  const loadPreview = useCallback(async () => {
    if (pendingRef.current) return;
    const version = ++requestVersion.current;
    setLoading(true);
    setPreview(null);
    setReceipt(null);
    setError(null);
    setUncertain(false);
    setNeedsPreview(false);
    onUnresolvedChange(false);
    try {
      const result = await readPreview({ data: { productId } });
      if (version === requestVersion.current) setPreview(result as PublicationPreview);
    } catch (cause) {
      if (version === requestVersion.current) setError(errorMessage(cause));
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  }, [productId, readPreview, onUnresolvedChange]);

  useEffect(() => {
    void loadPreview();
    return () => {
      requestVersion.current += 1;
    };
  }, [review, loadPreview]);

  async function confirmPublication() {
    if (!preview?.confirm_token || pendingRef.current || needsPreview) return;
    pendingRef.current = true;
    setPending(true);
    setError(null);
    onPendingChange(true);
    try {
      // Retry this exact token after an uncertain result; never mint a new approval automatically.
      const result = (await confirm({
        data: { productId, confirmToken: preview.confirm_token },
      })) as ProductPublicationReceipt;
      setReceipt(result);
      const unresolved = result.read_back === "unavailable";
      setUncertain(unresolved);
      onUnresolvedChange(unresolved);
      if (result.read_back === "verified" && result.published === true) onPublished(result);
    } catch (cause) {
      // An earlier transport failure may still be completing. A later expired
      // token response cannot erase that uncertainty; keep reconciling its token.
      const refused = !uncertain && receipt?.read_back !== "unavailable" && isKnownRefusal(cause);
      setError(errorMessage(cause));
      setNeedsPreview(refused);
      setUncertain(!refused);
      onUnresolvedChange(!refused);
    } finally {
      pendingRef.current = false;
      setPending(false);
      onPendingChange(false);
    }
  }

  const canConfirm =
    !!preview?.publishable && !!preview.confirm_token && !loading && !pending && !needsPreview;
  const superseded = receipt?.read_back === "superseded";
  const availableRails = preview
    ? (Object.keys(railLabels) as Array<keyof RailFlags>).filter(
        (rail) => preview.effective_payment_rails[rail],
      )
    : [];

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!pendingRef.current) onOpenChange(next);
      }}
    >
      <DialogContent
        className="max-h-[90dvh] overflow-y-auto"
        onInteractOutside={(event) => event.preventDefault()}
        onEscapeKeyDown={(event) => {
          if (pendingRef.current) event.preventDefault();
        }}
      >
        <DialogHeader>
          <DialogTitle>Review publication</DialogTitle>
          <DialogDescription>
            Confirm the saved product and its available payment methods. FAQ and pillar edits remain
            in their private draft.
          </DialogDescription>
        </DialogHeader>
        {loading && <p role="status">Reading the saved product and payment configuration…</p>}
        {preview && (
          <div className="space-y-3 text-sm">
            <p className="font-semibold">{preview.title ?? "Untitled product"}</p>
            <p>
              Available payment methods:{" "}
              {availableRails.length
                ? availableRails.map((rail) => railLabels[rail]).join(", ")
                : "none shown in this preview"}
              .
            </p>
            {preview.payment_rail_diagnostics.length > 0 && (
              <ul className="space-y-1 text-muted-foreground">
                {preview.payment_rail_diagnostics.map((rail) => (
                  <li key={rail.rail}>
                    {railLabels[rail.rail]}: {railReasons[rail.reason]}
                  </li>
                ))}
              </ul>
            )}
            {preview.reasons.length > 0 && (
              <div
                className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3"
                role="alert"
              >
                <p className="font-semibold">Resolve these items before publication:</p>
                <ul className="mt-2 list-disc space-y-1 pl-5">
                  {preview.reasons.map((reason, index) => (
                    <li key={`${reason}-${index}`}>
                      {reasonLabels[reason] ?? reason.replace(/_/g, " ")}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {preview.publishable && !preview.confirm_token && (
              <p role="alert">This preview has no confirmation. Request another preview.</p>
            )}
            {preview.publishable && !receipt && (
              <p>
                Confirming makes this saved product visible to shoppers. Changes to its saved state
                require another review.
              </p>
            )}
          </div>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        {uncertain && (
          <p role="status" className="text-sm">
            {receipt?.committed_published
              ? "Publication is recorded, but its current state could not be verified. Check the same publication result below."
              : "The request may have completed. Check the same publication result before editing or starting another publication."}
          </p>
        )}
        {superseded && (
          <p role="status" className="text-sm">
            Publication is recorded, but this product changed afterwards. Return to the editor or
            review its current state before another publication.
          </p>
        )}
        {receipt && (
          <p className="break-all text-xs text-muted-foreground">
            Receipt: {receipt.audit_id}
            {receipt.replayed ? " · Earlier operation" : ""}
          </p>
        )}
        {needsPreview && (
          <p className="text-sm">
            Publication was refused. Review the current saved state before confirming again.
          </p>
        )}
        <DialogFooter className="gap-2">
          <button
            type="button"
            disabled={pending}
            onClick={() => onOpenChange(false)}
            className="rounded-full border px-4 py-2 text-sm disabled:opacity-50"
          >
            Back to editor
          </button>
          {!uncertain && (
            <button
              type="button"
              disabled={loading || pending}
              onClick={() => void loadPreview()}
              className="rounded-full border px-4 py-2 text-sm disabled:opacity-50"
            >
              {superseded ? "Review current state" : "Refresh preview"}
            </button>
          )}
          {!superseded && (
            <button
              type="button"
              disabled={!canConfirm}
              onClick={() => void confirmPublication()}
              className="rounded-full bg-emerald-500 px-4 py-2 text-sm font-semibold text-emerald-950 disabled:opacity-50"
            >
              {pending
                ? "Checking publication…"
                : uncertain
                  ? "Check publication result"
                  : "Confirm publication"}
            </button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
