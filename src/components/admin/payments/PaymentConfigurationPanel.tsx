import { useEffect, useRef, useState } from "react";
import { useQuery, useMutation, useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { authBoot } from "@/lib/auth-boot";
import { PAYMENT_SETTINGS_INCIDENT_FREEZE } from "@/lib/store/payment-configuration";
import { HITPAY_GO_LIVE_PHRASE } from "@/lib/hitpay-settings.types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { toast } from "sonner";
import {
  getPaymentConfigurationHistory,
  confirmPaymentConfiguration,
} from "@/lib/store/payment-configuration.functions";
import { DomainMatrix, GlobalRailMasterSwitches } from "./DomainMatrix";
import type {
  PaymentChange,
  PaymentConfigResult,
  PaymentConfigCommand,
  PaymentConfigView,
} from "@/lib/store/payment-configuration";
import { HITPAY_SETTINGS_QUERY_KEY } from "@/components/admin/HitpaySettingsPanel";
type Preview = Extract<PaymentConfigResult, { state: "preview" }>;
export function PaymentConfigurationPanel({
  view,
  scope,
  readOnly = false,
}: {
  view: UseQueryResult<PaymentConfigView>;
  scope: string;
  readOnly?: boolean;
}) {
  const history = useServerFn(getPaymentConfigurationHistory),
    command = useServerFn(confirmPaymentConfiguration);
  const qc = useQueryClient();
  const [historyOpen, setHistoryOpen] = useState(false);
  const past = useQuery({
    queryKey: ["payment-config-history-v1", scope],
    queryFn: () => history({ data: { limit: 20 } }),
    enabled: historyOpen,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    throwOnError: false,
    retry: false,
    placeholderData: undefined,
  });
  const [preview, setPreview] = useState<Preview | null>(null),
    [message, setMessage] = useState("");
  const [confirmPhrase,setConfirmPhrase]=useState("");
  const [liveDialog,setLiveDialog]=useState(false);
  const requested=useRef(false);
  const latestRevision=useRef(view.data?.revision);
  latestRevision.current=view.data?.revision;
  useEffect(()=>{setPreview(null);setConfirmPhrase("");setLiveDialog(false);},[scope,view.data?.revision]);
  const actorIsCurrent = () => {
    const a = authBoot.getState();
    return (
      a.authConfirmed &&
      !!a.user &&
      a.session?.user.id === a.user.id &&
      a.user.id + ":" + a.actorRevision === scope
    );
  };
  const canWrite =
    !readOnly &&
    (!PAYMENT_SETTINGS_INCIDENT_FREEZE || (view.data?.control_plane_version === "vault-control-v1" && typeof view.data?.accepting_new_payments === "boolean")) &&
    actorIsCurrent() &&
    view.isSuccess &&
    !!view.data &&
    !view.isPlaceholderData &&
    !view.isError;
  const mutate = useMutation({
    mutationFn: async (data: PaymentConfigCommand) => {
      if (!canWrite || !actorIsCurrent()) throw Error("Payment configuration is unverified");
      const response=await command({ data });
      // One user interaction for rail/domain switches and returning to Sandbox.
      // Keep the exact revision-bound preview, signed token and audited server CAS.
      const immediate=data.change.kind!=="mode"||data.change.target==="sandbox";
      if(immediate&&!data.confirm_token&&response.state==="preview"){
        if(response.blockers.length)throw Error(response.blockers.join(" "));
        if(!actorIsCurrent()||response.revision!==view.data?.revision||response.revision!==latestRevision.current)throw Error("Payment configuration changed");
        return command({data:{change:data.change,revision:response.revision,confirm_token:response.confirm_token}});
      }
      return response;
    },
    retry: false,
    throwOnError: false,
    onSuccess: (r) => {
      if (!actorIsCurrent()) return;
      if (r.state === "preview") {
        if(r.change.kind!=="mode"||r.change.target!=="live"||r.revision!==latestRevision.current)return;
        setPreview(r);
        setConfirmPhrase("");
        setMessage("");
      } else {
        setPreview(null);
        setConfirmPhrase("");
        setLiveDialog(false);
        const outcome=r.read_back==="verified"?"Payment settings saved.":"Change recorded; refreshing the latest settings.";
        setMessage(outcome);
        if(r.read_back==="verified")toast.success(outcome);else toast.info(outcome);
        void qc.invalidateQueries({ queryKey: ["payment-config-v1", scope] });
        void qc.invalidateQueries({ queryKey: ["payment-config-history-v1", scope] });
        void qc.invalidateQueries({queryKey:["payment-methods"]});
        void qc.invalidateQueries({queryKey:["payment-methods-public"]});
        void qc.invalidateQueries({queryKey:["checkout-rails"]});
        void qc.invalidateQueries({queryKey:["product-checkout-rails"]});
        void qc.resetQueries({queryKey:["duitnow-qr"]});
        void qc.invalidateQueries({ queryKey: [...HITPAY_SETTINGS_QUERY_KEY, scope] });
      }
    },
    onError: (error) => {
      if (!actorIsCurrent()) return;
      const failure=error instanceof Error?error.message:"Configuration refused or outcome uncertain.";
      setMessage(failure);
      toast.error(failure);
      void qc.invalidateQueries({queryKey:["payment-config-v1",scope]});
      void qc.invalidateQueries({queryKey:[...HITPAY_SETTINGS_QUERY_KEY,scope]});
    },
    onSettled:()=>{requested.current=false;},
  });
  function start(change: PaymentChange) {
    if (!canWrite || mutate.isPending || requested.current || !actorIsCurrent()) return;
    requested.current=true;
    setPreview(null);
    setConfirmPhrase("");
    setMessage("");
    setLiveDialog(change.kind==="mode"&&change.target==="live");
    mutate.mutate({ change });
  }
  const current = view.data;
  const previewMatchesCurrent = !!current && preview?.revision === current.revision;
  const live = preview?.change.kind === "mode" && preview.change.target === "live";
  const closeDialog=()=>{if(!mutate.isPending){setLiveDialog(false);setPreview(null);setConfirmPhrase("");}};
  return (
    <section className="rounded-xl border border-border bg-card p-4 space-y-4">
      <h3 className="font-semibold">Verified payment configuration</h3>
      <p className="text-xs text-muted-foreground">
        One platform-wide payment environment for new orders. Existing orders keep their recorded environment.
      </p>
      {readOnly ? (
        <p role="alert" className="rounded-lg border border-amber-500/40 p-3 text-sm">
          Payment settings could not be refreshed. Showing the last available values.
          <Button type="button" size="sm" variant="outline" className="ml-2" onClick={()=>void view.refetch()}>Retry</Button>
        </p>
      ) : null}
      {view.isPending ? (
        <p role="status">Loading configuration...</p>
      ) : !current || view.isPlaceholderData ? (
        <div role="alert">
          Configuration revision unavailable.{" "}
          <Button variant="outline" onClick={() => void view.refetch()}>
            Retry
          </Button>
        </div>
      ) : (
        <>
          <p>
            Effective mode: <strong>{current!.mode.toUpperCase()}</strong> ({current!.mode_source})

          </p>
          <p className="text-sm">
            Credential availability: Sandbox {current!.sandbox.configured ? "stored" : "not stored"}; Live{" "}
            {current!.live.configured ? "stored" : "not stored"}. Credentials being stored does
            not mean the provider or customer checkout has been verified.
          </p>
          <p className="text-sm">
            Webhook diagnostics:{" "}
            {current!.webhook.diagnostics_available ? "available" : "unavailable"}. Recent local
            webhook receipts: {current!.webhook.recent_valid} valid /{" "}
            {current!.webhook.recent_invalid} invalid signatures;{" "}
            {current!.webhook.live_order_deliveries} recent live-order receipts. Not provider
            acceptance.
          </p>
          <section
            aria-label="Sandbox and Live environment"
            className={`rounded-2xl border p-4 space-y-3 ${current.mode==="live"?"border-red-500/60 bg-red-950/30":"border-border/80 bg-card"}`}
          >
            <h4 className="font-display font-bold">Global payment environment</h4>
            <div className="grid grid-cols-2 gap-3">
              <Button
                variant={current.mode === "sandbox" ? "default" : "outline"}
                aria-pressed={current.mode === "sandbox"}
                disabled={!canWrite || mutate.isPending || current.mode === "sandbox"}
                onClick={() => start({ kind: "mode", target: "sandbox" })}
              >
                Sandbox
              </Button>
              <Button
                variant="destructive"
                aria-pressed={current.mode === "live"}
                disabled={!canWrite || mutate.isPending || current.mode === "live"}
                onClick={() => start({ kind: "mode", target: "live" })}
                aria-describedby="payment-mode-description"
              >
                Live
              </Button>
            </div>
            <p id="payment-mode-description" className="text-xs text-muted-foreground">
              Sandbox is for test transactions. Live selects the real-payment environment for new orders across the platform. Live requires an explicit confirmation and a credential check. Enabled methods follow domain and product settings.
            </p>
          </section>
          <GlobalRailMasterSwitches
            view={current}
            disabled={!canWrite || mutate.isPending}
            onPreview={start}
          />
          <DomainMatrix view={current} disabled={!canWrite || mutate.isPending} onPreview={start} />
        </>
      )}
      <Dialog open={liveDialog} onOpenChange={open=>{if(!open)closeDialog();}}>
        <DialogContent className="max-h-[90dvh] w-[calc(100%-2rem)] overflow-y-auto rounded-xl border-red-500/50">
          <DialogTitle>Go Live?</DialogTitle>
          <DialogDescription>Switch new orders to real-money payments. Existing orders retain their original environment.</DialogDescription>
          {!preview&&<p role="status" className="text-sm">{mutate.isPending?"Checking payment configuration...":message||"Preview unavailable. Cancel and try again."}</p>}
          {preview&&live&&(
        <div className={`rounded-lg border p-3 space-y-2 ${live?"border-red-500/50 bg-red-950/20":"border-border"}`}>
          <p className="font-medium">
            Confirm{" "}
            {preview.change.kind === "mode"
              ? "mode " + preview.change.target
              : preview.change.kind === "rail"
                ? preview.change.rail + " " + (preview.change.enabled ? "enable" : "disable")
                : preview.change.domain +
                  " / " +
                  preview.change.rail +
                  " " +
                  (preview.change.enabled ? "enable" : "disable")}
          </p>
          {preview.blockers.map((b) => (
            <p key={b} className="text-sm text-rose-300">
              {b}
            </p>
          ))}
          {live && preview.blockers.length > 0 && (
            <p role="status" className="text-sm">Nothing changed. Sandbox stays active and no real payment is attempted by this preview.</p>
          )}
          {!previewMatchesCurrent && (
            <p role="alert">
              Configuration changed. Select the switch again to preview its current revision.
            </p>
          )}
          {live && <div className="space-y-2">
            <p className="text-sm text-red-200">Real-money mode affects all new payment journeys. Type <strong>{HITPAY_GO_LIVE_PHRASE}</strong> exactly to confirm. A provider credential check is not proof that all customer payment paths are released.</p>
            <label htmlFor="payment-live-confirmation" className="block text-sm">Confirmation phrase</label>
            <Input id="payment-live-confirmation" value={confirmPhrase} onChange={e=>setConfirmPhrase(e.target.value)} autoComplete="off" spellCheck={false} className="min-h-11 font-mono" />
          </div>}
          <DialogFooter>
            <Button
              variant={live ? "destructive" : "default"}
              disabled={
                !canWrite ||
                !previewMatchesCurrent ||
                mutate.isPending ||
                preview.blockers.length > 0 ||
                (live && confirmPhrase !== HITPAY_GO_LIVE_PHRASE)
              }
              onClick={() => {
                if(!canWrite||requested.current||!previewMatchesCurrent||!live||confirmPhrase!==HITPAY_GO_LIVE_PHRASE||preview.blockers.length)return;
                requested.current=true;
                mutate.mutate({
                  change: preview.change,
                  revision: preview.revision,
                  confirm_token: preview.confirm_token,
                  ...(live ? {confirm_phrase:confirmPhrase} : {}),
                });
              }}
            >
              Confirm exact change
            </Button>
            <Button variant="outline" disabled={mutate.isPending} onClick={closeDialog}>Cancel</Button>
          </DialogFooter>
        </div>
        )}
        {!preview&&!mutate.isPending&&<Button variant="outline" onClick={closeDialog}>Cancel</Button>}
        {preview&&message&&<p role="alert" className="text-sm text-rose-300">{message}</p>}
        </DialogContent>
      </Dialog>
      {message && (
        <p role="status" className="break-all text-sm">
          {message}
        </p>
      )}
      <details onToggle={(event) => setHistoryOpen(event.currentTarget.open)}>
        <summary className="cursor-pointer text-sm">Recent configuration history</summary>
        {!historyOpen ? (
          <p className="mt-2 text-xs text-muted-foreground">Open to load audit history.</p>
        ) : past.isPending ? (
          <p>Loading...</p>
        ) : past.isError ? (
          <p role="alert">History unavailable.</p>
        ) : (
          <div className="space-y-2 mt-2">
            {past.data.items.length === 0 ? (
              <p>No receipts.</p>
            ) : (
              past.data.items.map((r) => (
                <div key={r.id} className="border-b border-border py-2 text-xs break-all">
                  <p>
                    {r.action} · {new Date(r.at).toLocaleString("en-MY")}
                  </p>
                  {r.change && <p>{JSON.stringify(r.change)}</p>}
                  <p>Receipt {r.id}</p>
                  {r.restore_change && (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={!canWrite || mutate.isPending}
                      onClick={() => start(r.restore_change!)}
                    >
                      Preview restore previous value
                    </Button>
                  )}
                </div>
              ))
            )}
            {past.data.truncated && <p>Showing latest 20 only.</p>}
          </div>
        )}
      </details>
    </section>
  );
}
