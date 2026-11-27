import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  getProductRailManagement,
  confirmProductRailManagement,
} from "@/lib/store/product-rail-management.functions";
import type { RailFlags, ProductRailResult } from "@/lib/store/product-rail-policy";
const labels = { hitpay: "HitPay", whatsapp: "WhatsApp", duitnow: "DuitNow QR" };
const reasons = {
  available: "Available",
  free_claim: "Free claim",
  global_disabled: "Global switch off",
  acceptance_paused: "Configured; customer payments paused",
  provider_not_configured: "Provider readiness not verified",
  domain_restricted: "Domain restriction",
  product_disabled: "Product preference off",
};
import type { MerchantProductPaymentKind } from "@/lib/store/merchant-product-index";

export function ProductRailControls({
  productId,
  catalogPaymentKind,
}: {
  productId: string;
  catalogPaymentKind?: MerchantProductPaymentKind;
}) {
  if (catalogPaymentKind === "free")
    return (
      <p className="rounded-lg border border-border p-3 text-xs text-muted-foreground">
        Free claim: no payment required.
      </p>
    );
  if (catalogPaymentKind === "external")
    return (
      <p className="rounded-lg border border-border p-3 text-xs text-muted-foreground">
        External checkout: no ILWIR payment methods.
      </p>
    );
  return <PaidProductRailControls key={productId} productId={productId} />;
}

function PaidProductRailControls({ productId }: { productId: string }) {
  const [open, setOpen] = useState(false),
    [edit, setEdit] = useState<RailFlags | null>(null),
    [preview, setPreview] = useState<Extract<ProductRailResult, { state: "preview" }> | null>(null),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const read = useServerFn(getProductRailManagement),
    command = useServerFn(confirmProductRailManagement),
    qc = useQueryClient();
  const query = useQuery({
    queryKey: ["product-rail-management", productId],
    queryFn: () => read({ data: { product_id: productId } }),
    enabled: open,
    throwOnError: false,
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
    refetchInterval: open ? 15_000 : false,
    meta: { errorToastHandledLocally: true },
  });
  const view = query.isSuccess && !query.isFetching ? query.data : undefined,
    saved = edit ?? view?.saved;
  useEffect(() => {
    setEdit(null);
    setPreview(null);
  }, [productId, query.data?.revision, query.data?.configuration_revision, query.isError]);
  async function submit(confirm: boolean) {
    if (!view || !view.paid || !saved || busy || query.isError || query.isFetching) return;
    if (
      confirm &&
      (!preview ||
        preview.current.revision !== view.revision ||
        preview.current.configuration_revision !== view.configuration_revision)
    ) {
      setPreview(null);
      setEdit(null);
      setMessage("Configuration changed. Preview again.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const result = await command({
        data:
          confirm && preview
            ? {
                product_id: productId,
                payment_rails: preview.proposed.saved,
                revision: preview.current.revision,
                configuration_revision: preview.current.configuration_revision,
                confirm_token: preview.confirm_token,
              }
            : { product_id: productId, payment_rails: saved },
      });
      if (result.state === "preview") setPreview(result);
      else {
        setMessage("Audit receipt " + result.audit_id + " · Read-back: " + result.read_back);
        setEdit(null);
        setPreview(null);
        await qc.invalidateQueries({ queryKey: ["product-rail-management", productId] });
      }
    } catch (e) {
      setMessage(
        e instanceof Error ? e.message : "Unable to verify operation. Refresh and reconcile.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      className="rounded-lg border border-border p-3 space-y-2 text-xs"
      aria-label="Product payment controls"
    >
      <button
        type="button"
        className="font-semibold text-sm underline"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        Payment methods {open ? "−" : "+"}
      </button>
      {open && (
        <>
          {query.isFetching && <p>Reading configuration…</p>}
          {query.isError && (
            <p role="alert">
              Configuration unavailable.{" "}
              <button type="button" onClick={() => void query.refetch()}>
                Retry
              </button>
            </p>
          )}
          {view && saved && (
            <>
              <p>
                {view.paid
                  ? "Saved preferences are separate from effective checkout availability."
                  : "Free claim: no payment required."}
              </p>
              {view.paid && (
                <div className="space-y-2">
                  {(preview?.proposed.rails ?? view.rails).map((r) => (
                    <div key={r.rail} className="border rounded p-2">
                      <label className="flex items-center justify-between gap-2">
                        <span>
                          {labels[r.rail]} · saved {view.saved[r.rail] ? "on" : "off"}
                        </span>
                        <input
                          aria-label={labels[r.rail] + " preference"}
                          type="checkbox"
                          checked={saved[r.rail]}
                          disabled={busy || !!preview || view.boost || !view.paid}
                          onChange={(e) => {
                            setEdit({ ...saved, [r.rail]: e.target.checked });
                            setPreview(null);
                          }}
                        />
                      </label>
                      <p>
                        {preview ? "Proposed" : "Current"}: {reasons[r.reason]}
                      </p>
                      <p>
                        Global {r.global_enabled ? "on" : "off"} · provider{" "}
                        {r.provider_configured ? "configured" : "not verified"} · domain{" "}
                        {r.domain_allowed ? "allowed" : "blocked"}
                      </p>
                    </div>
                  ))}
                </div>
              )}
              {view.paid && (
                <div className="flex flex-wrap gap-2">
                  {view.boost && (!saved.hitpay || saved.whatsapp || saved.duitnow) && !preview && (
                    <button
                      type="button"
                      disabled={busy}
                      className="border rounded px-3 py-2"
                      onClick={() => setEdit({ hitpay: true, whatsapp: false, duitnow: false })}
                    >
                      Restore HitPay-only preference
                    </button>
                  )}
                  <button
                    className="border rounded px-3 py-2"
                    type="button"
                    disabled={busy || !edit || !!preview}
                    onClick={() => void submit(false)}
                  >
                    Preview change
                  </button>
                  {preview && (
                    <>
                      <button
                        className="border rounded px-3 py-2"
                        type="button"
                        disabled={busy || preview.blockers.length > 0}
                        onClick={() => void submit(true)}
                      >
                        Confirm change
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setPreview(null);
                          setEdit(null);
                        }}
                      >
                        Cancel
                      </button>
                    </>
                  )}
                </div>
              )}
              {preview &&
                preview.proposed.active &&
                preview.proposed.paid &&
                !preview.proposed.rails.some((r) => r.effective) &&
                preview.blockers.length === 0 && (
                  <p role="status">
                    This reduction leaves the product visible, but without an available payment
                    method.
                  </p>
                )}
              {preview?.blockers.map((b) => (
                <p role="alert" key={b}>
                  {b}
                </p>
              ))}
            </>
          )}
          {message && (
            <p role="status" className="break-all">
              {message}
            </p>
          )}
        </>
      )}
    </section>
  );
}
