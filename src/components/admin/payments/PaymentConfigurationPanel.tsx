import { useState } from "react";
import { useQuery, useMutation, useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { authBoot } from "@/lib/auth-boot";
import { PAYMENT_SETTINGS_INCIDENT_FREEZE } from "@/lib/store/payment-configuration";
import { HITPAY_GO_LIVE_PHRASE } from "@/lib/hitpay-settings.types";
import { Button } from "@/components/ui/button";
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
    !view.isFetching;
  const mutate = useMutation({
    mutationFn: async (data: PaymentConfigCommand) => {
      if (!canWrite || !actorIsCurrent()) throw Error("Payment configuration is unverified");
      const response=await command({ data });
      // One mode selector, with the revision and actor bound confirmation still
      // performed on the server. The Live button is an explicit real-mode choice.
      if(data.change.kind==="mode" && !data.confirm_token && response.state==="preview" && response.blockers.length===0){
        if(!actorIsCurrent()||response.revision!==view.data?.revision)throw Error("Payment configuration changed");
        return command({data:{change:data.change,revision:response.revision,confirm_token:response.confirm_token,
          ...(data.change.target==="live"?{confirm_phrase:HITPAY_GO_LIVE_PHRASE}:{})}});
      }
      return response;
    },
    retry: false,
    throwOnError: false,
    onSuccess: (r) => {
      if (!actorIsCurrent()) return;
      if (r.state === "preview") {
        setPreview(r);
        setMessage("");
      } else {
        setPreview(null);
        setMessage("Audit receipt " + r.receipt_id + "; read-back " + r.read_back + ".");
        void qc.invalidateQueries({ queryKey: ["payment-config-v1", scope] });
        void qc.invalidateQueries({ queryKey: ["payment-config-history-v1", scope] });
        void qc.invalidateQueries({ queryKey: [...HITPAY_SETTINGS_QUERY_KEY, scope] });
      }
    },
    onError: () => {
      if (!actorIsCurrent()) return;
      setMessage(
        "Configuration refused or outcome uncertain. Refresh and reconcile the audit history before retrying.",
      );
    },
  });
  function start(change: PaymentChange) {
    if (!canWrite || mutate.isPending || !actorIsCurrent()) return;
    setPreview(null);
    setMessage("");
    mutate.mutate({ change });
  }
  const current = view.data;
  const previewMatchesCurrent = !!current && preview?.revision === current.revision;
  const live = preview?.change.kind === "mode" && preview.change.target === "live";
  return (
    <section className="rounded-xl border border-border bg-card p-4 space-y-4">
      <h3 className="font-semibold">Verified payment configuration</h3>
      <p className="text-xs text-muted-foreground">
        Choose the gateway environment. Existing orders retain their recorded payment environment.
      </p>
      {readOnly ? (
        <p role="alert" className="rounded-lg border border-amber-500/40 p-3 text-sm">
          Latest payment configuration verification is unavailable. Displayed values are for reference;
          editing is paused until the next successful refresh.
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
            {view.isFetching && <span role="status" className="ml-2 text-xs text-muted-foreground">Refreshing in background…</span>}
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
            className="rounded-2xl border border-border/80 bg-card p-4 space-y-3"
          >
            <h4 className="font-display font-bold">HitPay Gateway Mode</h4>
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
                variant={current.mode === "live" ? "default" : "outline"}
                aria-pressed={current.mode === "live"}
                disabled={!canWrite || mutate.isPending || current.mode === "live"}
                onClick={() => start({ kind: "mode", target: "live" })}
                aria-describedby="payment-mode-description"
              >
                Live
              </Button>
            </div>
            <p id="payment-mode-description" className="text-xs text-muted-foreground">
              Sandbox uses test payments. Live selects the real-payment environment and checks the saved Live credentials before switching.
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
      {canWrite && preview && (
        <div className="rounded-lg border border-border p-3 space-y-2">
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
          <div className="flex flex-wrap gap-2">
            <Button
              variant={live ? "destructive" : "default"}
              disabled={
                !canWrite ||
                !previewMatchesCurrent ||
                mutate.isPending ||
                preview.blockers.length > 0
              }
              onClick={() =>
                mutate.mutate({
                  change: preview.change,
                  revision: preview.revision,
                  confirm_token: preview.confirm_token,
                  ...(live ? {confirm_phrase:HITPAY_GO_LIVE_PHRASE} : {}),
                })
              }
            >
              Confirm exact change
            </Button>
            <Button variant="outline" onClick={() => setPreview(null)}>
              Cancel
            </Button>
          </div>
        </div>
      )}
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
