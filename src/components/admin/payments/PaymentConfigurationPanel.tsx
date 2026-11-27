import { useState } from "react";
import { useQuery, useMutation, useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { authBoot } from "@/lib/auth-boot";
import { PAYMENT_SETTINGS_INCIDENT_FREEZE } from "@/lib/store/payment-configuration";
import { Button } from "@/components/ui/button";
import {
  getPaymentConfigurationHistory,
  confirmPaymentConfiguration,
} from "@/lib/store/payment-configuration.functions";
import { PAYMENT_DOMAINS, PAYMENT_RAILS } from "@/lib/hitpay-settings.types";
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
}: {
  view: UseQueryResult<PaymentConfigView>;
  scope: string;
}) {
  const history = useServerFn(getPaymentConfigurationHistory),
    command = useServerFn(confirmPaymentConfiguration);
  const qc = useQueryClient();
  const past = useQuery({
    queryKey: ["payment-config-history-v1", scope],
    queryFn: () => history({ data: { limit: 20 } }),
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
    !PAYMENT_SETTINGS_INCIDENT_FREEZE &&
    actorIsCurrent() &&
    view.isSuccess &&
    !!view.data &&
    !view.isPlaceholderData &&
    !view.isFetching;
  const mutate = useMutation({
    mutationFn: (data: PaymentConfigCommand) => {
      if (!canWrite || !actorIsCurrent()) throw Error("Payment configuration is unverified");
      return command({ data });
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
    if (!canWrite) return;
    setPreview(null);
    setMessage("");
    mutate.mutate({ change });
  }
  const current = view.data;
  const live = preview?.change.kind === "mode" && preview.change.target === "live";
  return (
    <section className="rounded-xl border border-border bg-card p-4 space-y-4">
      <h3 className="font-semibold">Verified payment configuration</h3>
      <p className="text-xs text-muted-foreground">
        Preview a change before confirming. Existing orders retain their recorded payment
        environment. No credentials are displayed here.
      </p>
      {view.isPending ? (
        <p role="status">Loading configuration...</p>
      ) : view.isError ? (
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
            Sandbox credentials: {current!.sandbox.configured ? "verified" : "not verified"}; live
            credentials: {current!.live.configured ? "verified" : "not verified"}. Configuration
            alone is not payment verification.
          </p>
          <p className="text-sm">
            Webhook diagnostics:{" "}
            {current!.webhook.diagnostics_available ? "available" : "unavailable"}. Recent local
            webhook receipts: {current!.webhook.recent_valid} valid /{" "}
            {current!.webhook.recent_invalid} invalid signatures;{" "}
            {current!.webhook.live_order_deliveries} recent live-order receipts. Not provider
            acceptance.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              disabled={mutate.isPending}
              onClick={() => start({ kind: "mode", target: "sandbox" })}
            >
              Preview sandbox
            </Button>
            <Button variant="outline" disabled>
              Live activation outside release scope
            </Button>
          </div>
          <div className="flex flex-wrap gap-2">
            {PAYMENT_RAILS.map((rail) => (
              <Button
                key={rail}
                variant="outline"
                disabled={mutate.isPending}
                onClick={() => start({ kind: "rail", rail, enabled: !current!.enabled[rail] })}
              >
                {rail}: {current!.enabled[rail] ? "enabled" : "disabled"} /{" "}
                {current!.ready[rail] ? "ready" : "not ready"}
              </Button>
            ))}
          </div>
          <details>
            <summary className="cursor-pointer text-sm">Domain rail changes</summary>
            <div className="space-y-2 mt-2">
              {PAYMENT_DOMAINS.map((domain) => (
                <div key={domain} className="flex flex-wrap gap-2 items-center">
                  <span className="text-sm w-28">{domain}</span>
                  {PAYMENT_RAILS.map((rail) => (
                    <Button
                      key={rail}
                      variant="outline"
                      size="sm"
                      disabled={mutate.isPending || domain === "memberships" || domain === "boosts"}
                      onClick={() =>
                        start({
                          kind: "domain",
                          domain,
                          rail,
                          enabled: !current!.domain_rules[domain]?.[rail],
                        })
                      }
                    >
                      {rail}: {current!.domain_rules[domain]?.[rail] ? "on" : "off"} /{" "}
                      {current!.effective_domain_rails[domain]?.[rail]
                        ? "available"
                        : "unavailable"}
                    </Button>
                  ))}
                </div>
              ))}
            </div>
          </details>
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
          {live && <p role="status">Live activation is not available in this release scope.</p>}
          <div className="flex flex-wrap gap-2">
            <Button
              variant={live ? "destructive" : "default"}
              disabled={!canWrite || mutate.isPending || preview.blockers.length > 0 || live}
              onClick={() =>
                mutate.mutate({
                  change: preview.change,
                  revision: preview.revision,
                  confirm_token: preview.confirm_token,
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
      <details>
        <summary className="cursor-pointer text-sm">Recent configuration history</summary>
        {past.isPending ? (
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
