import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/lib/auth";
import { authBoot } from "@/lib/auth-boot";
import { Switch } from "@/components/ui/switch";
import { createSafeChannel } from "@/integrations/supabase/safe-channel";
import {
  getProductRailManagement,
  confirmProductRailManagement,
} from "@/lib/store/product-rail-management.functions";
import type { RailFlags, ProductRailView } from "@/lib/store/product-rail-policy";
const labels = { hitpay: "HitPay", whatsapp: "WhatsApp", duitnow: "DuitNow QR" };
const reasons = {
  available: "Available",
  free_claim: "Free claim",
  global_disabled: "Global switch off",
  acceptance_paused: "Saved; currently unavailable",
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
  const {user,session,authConfirmed,actorRevision}=useAuth();
  const scope=authConfirmed&&user&&session?.user.id===user.id?user.id+":"+actorRevision:null;
  const actorIsCurrent=()=>{
    const a=authBoot.getState();
    return !!scope&&a.authConfirmed&&!!a.user&&a.session?.user.id===a.user.id&&a.user.id+":"+a.actorRevision===scope;
  };
  const inFlight=useRef(false);
  const [open, setOpen] = useState(false),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const read = useServerFn(getProductRailManagement),
    command = useServerFn(confirmProductRailManagement),
    qc = useQueryClient();
  const query = useQuery({
    queryKey: ["product-rail-management", productId, scope],
    queryFn: async()=>{if(!actorIsCurrent())throw Error("Admin session changed");const result=await read({data:{product_id:productId}});if(!actorIsCurrent())throw Error("Admin session changed");return result;},
    enabled: open&&!!scope,
    throwOnError: false,
    retry: false,
    staleTime: 30_000,
    refetchOnWindowFocus: "always",
    refetchOnReconnect: "always",
    // Owner R101: reconcile on Realtime events, reconnect and focus; no fixed poll.
    refetchInterval: false,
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
          refresh();
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          refresh();
        }
      },
    );
    return () => { active = false; close(); };
  }, [open, productId, qc]);
  // Only a successful read or confirmed server receipt changes the stored UI.
  // A background refresh is not a failure, and the server CAS prevents stale writes.
  const view=query.data;
  const latest=useRef<ProductRailView|undefined>(view);
  latest.current=view;
  async function submit(next:RailFlags) {
    if(!view?.paid||inFlight.current||query.isError||!actorIsCurrent())return;
    if(view.active&&!Object.values(next).some(Boolean)){setMessage("Keep at least one payment method enabled for this paid product.");return;}
    inFlight.current=true;
    setBusy(true);
    setMessage("");
    try {
      const result=await command({data:{product_id:productId,payment_rails:next}});
      if(!actorIsCurrent())return;
      if(result.state!=="preview")throw Error("Unexpected payment settings response.");
      const current=latest.current;
      if(!current||result.current.product_id!==productId||
        result.current.revision!==view.revision||result.current.configuration_revision!==view.configuration_revision||
        current.revision!==view.revision||current.configuration_revision!==view.configuration_revision||
        (["hitpay","whatsapp","duitnow"] as const).some(rail=>result.proposed.saved[rail]!==next[rail])) {
        const modeDelta = result.current.mode !== view.mode
          ? `Global payment mode changed (${view.mode} → ${result.current.mode}). Latest settings refreshed — toggle again to confirm.`
          : "Global payment settings changed elsewhere. Refreshed latest settings — toggle again to confirm.";
        await qc.invalidateQueries({ queryKey: ["product-rail-management", productId] });
        throw Error(modeDelta);
      }
      if(result.blockers.length)throw Error(result.blockers.join(" "));
      const confirmed=await command({data:{product_id:productId,payment_rails:next,revision:result.current.revision,configuration_revision:result.current.configuration_revision,confirm_token:result.confirm_token}});
      if(!actorIsCurrent())return;
      if(confirmed.state!=="confirmed")throw Error("Payment settings save was not confirmed.");
      setMessage(confirmed.read_back==="verified"?"Payment methods saved.":"Change recorded; checking the latest settings.");
    } catch(e) {
      if(actorIsCurrent())setMessage(e instanceof Error?e.message:"Unable to save payment methods. Try again.");
    } finally {
      await Promise.all([
        qc.invalidateQueries({queryKey:["product-rail-management",productId]}),
        qc.invalidateQueries({queryKey:["admin-products"]}),
        qc.invalidateQueries({queryKey:["storefront"]}),
        qc.invalidateQueries({queryKey:["product-checkout-rails"]}),
        qc.invalidateQueries({queryKey:["checkout-rails"]}),
        qc.invalidateQueries({queryKey:["payment-methods"]}),
      ]);
      inFlight.current=false;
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
      <p className="text-[11px] text-muted-foreground">Turn payment methods on or off for this product. Global settings still apply.</p>
      {open && (
        <>
          {query.isPending && <p role="status" className="text-muted-foreground">Loading payment methods…</p>}
          {query.isError && (
            <p role="alert" className="text-amber-300">
              Latest payment settings could not be refreshed. Saved choices are unchanged.{" "}
              <button type="button" className="underline" onClick={()=>void query.refetch()}>Retry</button>
            </p>
          )}
          {view && (
            <>
              <p data-testid="product-rail-mode" className="font-medium text-muted-foreground">
                {view.mode==="sandbox"?"Sandbox mode":view.mode==="live"?"Live mode":"Payment environment"}
              </p>
              {!view.paid?<p>Free claim: no payment required.</p>:(
                <div className="space-y-2">
                  {view.rails.map(r=>(
                    <div key={r.rail} className="flex items-center justify-between gap-3 rounded-lg border border-border/60 p-3">
                      <div>
                        <p className="font-semibold">{labels[r.rail]}</p>
                        <p className="text-[11px] text-muted-foreground">{view.saved[r.rail]?reasons[r.reason]:"Off"}</p>
                      </div>
                      <Switch aria-label={labels[r.rail]+" preference"} checked={view.saved[r.rail]} disabled={busy||query.isError||!scope||view.boost}
                        onCheckedChange={next=>void submit({...view.saved,[r.rail]:next})}/>
                    </div>
                  ))}
                  {view.boost&&(!view.saved.hitpay||view.saved.whatsapp||view.saved.duitnow)&&
                    <button type="button" className="underline" disabled={busy||query.isError||!scope} onClick={()=>void submit({hitpay:true,whatsapp:false,duitnow:false})}>Restore HitPay-only preference</button>}
                </div>
              )}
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
