import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createSafeChannel } from "@/integrations/supabase/safe-channel";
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
  acceptance_paused: "Selected; checkout approval is separate",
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
  const lastRevision = useRef<string | null>(null);
  const [open, setOpen] = useState(false),
    [edit, setEdit] = useState<RailFlags | null>(null),
    [preview, setPreview] = useState<Extract<ProductRailResult, { state: "preview" }> | null>(null),
    [busy, setBusy] = useState(false),
    [channelLive, setChannelLive] = useState(false),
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
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: true,
    // Spec 028 FR-028-111: 15-second recovery whenever Realtime drops.
    refetchInterval: open && !channelLive ? 15_000 : false,
    meta: { errorToastHandledLocally: true },
  });
  // Spec 028 FR-028-111: paid product switches live-sync between admin screens
  // and with the customer PDP. Subscribe only while the card is expanded;
  // closing/unmounting it releases the socket and all listeners.
  useEffect(() => {
    if (!open) return;
    let active = true;
    const refresh = () => {
      if (active) void qc.invalidateQueries({ queryKey: ["product-rail-management", productId] });
    };
    const close = createSafeChannel(
      `merchant:product-rails:${productId}`,
      (channel) => {
        channel.on("postgres_changes", {
          event: "UPDATE", schema: "public", table: "products", filter: `id=eq.${productId}`,
        }, refresh);
        channel.on("postgres_changes", {
          event: "*", schema: "public", table: "public_payment_methods",
        }, refresh);
      },
      (status) => {
        if (!active) return;
        if (status === "SUBSCRIBED") {
          setChannelLive(true);
          refresh();
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          setChannelLive(false);
          refresh();
        }
      },
    );
    return () => { active = false; close(); };
  }, [open, productId, qc]);
  // Keep a known snapshot visible while a background request runs or fails.
  // The server still refuses every write until the new read succeeds.
  const view = query.data,
    saved = edit ?? view?.saved;
  useEffect(() => {
    const revision = query.data ? `${query.data.revision}:${query.data.configuration_revision}` : null;
    if (!revision) return;
    if (lastRevision.current && lastRevision.current !== revision) {
      setPreview(null);
      if (edit) setMessage("Settings changed elsewhere. Your selections are preserved; review them and preview again.");
    }
    lastRevision.current = revision;
  }, [productId, query.data?.revision, query.data?.configuration_revision, edit]);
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
        setMessage(result.read_back === "verified"
          ? "Saved and verified. Open product pages will update automatically."
          : "Change recorded. The latest read-back is pending; check again before making another change.");
        setEdit(null);
        setPreview(null);
        await Promise.all([
          qc.invalidateQueries({ queryKey: ["product-rail-management", productId] }),
          qc.invalidateQueries({ queryKey: ["admin-products"] }),
          qc.invalidateQueries({ queryKey: ["storefront"] }),
          qc.invalidateQueries({ queryKey: ["product-checkout-rails"] }),
          qc.invalidateQueries({ queryKey: ["payment-methods"] }),
        ]);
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
      <p className="text-[11px] text-muted-foreground">Choose the payment methods for this product. Global Sandbox/Live settings and provider checks govern actual checkout.</p>
      {open && (
        <>
          {query.isFetching && <p role="status" className="text-xs text-muted-foreground">Syncing current settings… Your selections are preserved.</p>}
          {query.isError && (
            <p role="alert">
              Latest payment settings could not be verified. Saved choices are shown for reference, but saving is paused.{" "}
              <button type="button" onClick={() => void query.refetch()}>
                Retry
              </button>
            </p>
          )}
          {view && saved && (
            <>
              <p role="status" data-testid="product-rail-mode" className="font-medium">
                {view.mode === "sandbox" ? "Sandbox mode" : view.mode === "live" ? "Live mode" : "Checking store mode"}
                {" · "}Selections sync with Store settings and every open product page.
              </p>
              <p>
                {view.paid
                  ? "Step 1: Choose methods for this product. Saved choices are shown to shoppers; only verified checkout readiness allows payment."
                  : "Free claim: no payment required."}
              </p>
              {view.paid && (
                <div className="space-y-2">
                  {(preview?.proposed.rails ?? view.rails).map((r) => (
                    <div key={r.rail} className="border rounded p-2">
                      <label className="flex items-center justify-between gap-2">
                        <span>
                          <span className="font-semibold">{labels[r.rail]}</span>
                          <span className="ml-1 text-muted-foreground">· Saved {view.saved[r.rail] ? "on" : "off"}</span>
                        </span>
                        <input
                          aria-label={labels[r.rail] + " preference"}
                          type="checkbox"
                          checked={saved[r.rail]}
                          disabled={busy || query.isError || query.isFetching || !!preview || view.boost || !view.paid}
                          onChange={(e) => {
                            setEdit({ ...saved, [r.rail]: e.target.checked });
                            setPreview(null);
                          }}
                        />
                      </label>
                      <p>
                        {preview ? "After saving" : "Customer checkout"}: {reasons[r.reason]}
                      </p>
                      <p>
                        Platform {r.global_enabled ? "allows" : "blocks"} · Setup {r.provider_configured ? "saved" : "missing"} · Store rule {r.domain_allowed ? "allows" : "blocks"}
                      </p>
                    </div>
                  ))}
                </div>
              )}
              {view.paid && (
                <p className="text-[11px] text-muted-foreground">
                  Step 2: Preview the impact of your choices. Step 3: Confirm to save them for this product.
                  Saving does not bypass global checkout approval.
                </p>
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
                    disabled={busy || query.isError || query.isFetching || !edit || !!preview}
                    onClick={() => void submit(false)}
                  >
                    Preview change
                  </button>
                  {preview && (
                    <>
                      <p role="status" className="w-full text-xs font-semibold">Step 3: Confirm this product's payment preferences. Open product pages update when the audited save is verified.</p>
                      <button
                        className="border rounded px-3 py-2"
                        type="button"
                        disabled={busy || query.isError || query.isFetching || preview.blockers.length > 0}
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
                    These choices can be saved now. Customer payments still require provider verification and global approval.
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
