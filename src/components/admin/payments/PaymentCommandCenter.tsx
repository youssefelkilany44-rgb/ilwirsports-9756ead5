import { useEffect, useState } from "react";
import { createSafeChannel } from "@/integrations/supabase/safe-channel";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useAuth } from "@/lib/auth";
import { ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getPaymentOrchestrationSettings } from "@/lib/hitpay-settings.functions";
import { type HitpayAdminSettingsView } from "@/lib/hitpay-settings.types";
import { HITPAY_SETTINGS_QUERY_KEY } from "@/components/admin/HitpaySettingsPanel";
import { TelemetryHeader } from "@/components/admin/payments/TelemetryHeader";
import { PaymentConfigurationPanel } from "@/components/admin/payments/PaymentConfigurationPanel";
import { getPaymentConfiguration } from "@/lib/store/payment-configuration.functions";
import { PAYMENT_SETTINGS_INCIDENT_FREEZE } from "@/lib/store/payment-configuration";
import { PAYMENT_RAILS } from "@/lib/hitpay-settings.types";
import { PaymentRecoveryOverview } from "@/components/admin/payments/PaymentRecoveryOverview";
import { SecretCards } from "@/components/admin/payments/SecretCards";
import { ManualRailsCard } from "@/components/admin/payments/ManualRailsCard";
import { TransactionStream } from "@/components/admin/payments/TransactionStream";

export function PaymentCommandCenter() {
  const { user, session, authConfirmed, loading, actorRevision } = useAuth();
  if (loading || !authConfirmed || !user || !session || session.user.id !== user.id)
    return <p role="status">Confirming payment administrator session...</p>;
  const scope = user.id + ":" + actorRevision;
  return <PaymentCommandCenterForActor key={scope} scope={scope} />;
}
function PaymentCommandCenterForActor({ scope }: { scope: string }) {
  const qc = useQueryClient();
  const [connected,setConnected]=useState(false);
  const loadSettings = useServerFn(getPaymentOrchestrationSettings);
  const loadVerified = useServerFn(getPaymentConfiguration);

  const { data, isLoading, isError, refetch, isFetching } = useQuery<HitpayAdminSettingsView>({
    queryKey: [...HITPAY_SETTINGS_QUERY_KEY, scope],
    queryFn: () => loadSettings(),
    // Background verification must never unmount the editor or erase unsaved drafts.
    // Realtime invalidation and explicit Refresh provide faster updates on writes.
    staleTime: 30_000,
    placeholderData: undefined,
    refetchOnWindowFocus: "always",
    refetchOnReconnect: "always",
    refetchInterval: connected ? false : 15_000,
    throwOnError: false,
    retry: false,
  });

  const verified = useQuery({
    queryKey: ["payment-config-v1", scope],
    queryFn: () => loadVerified(),
    enabled: !!data && !isError,
    // Still report the actual incident; avoid duplicating the visible inline alert.
    meta: { errorToastHandledLocally: true },
    throwOnError: false,
    retry: false,
    placeholderData: undefined,
    staleTime: 30_000,
    refetchOnWindowFocus: "always",
    refetchOnReconnect: "always",
    refetchInterval: connected ? false : 15_000,
  });
  useEffect(() => {
    const refresh = () => {
      void qc.invalidateQueries({ queryKey: [...HITPAY_SETTINGS_QUERY_KEY, scope] });
      void qc.invalidateQueries({ queryKey: ["payment-config-v1", scope] });
      void qc.invalidateQueries({ queryKey: ["payment-config-history-v1", scope] });
      void qc.invalidateQueries({ queryKey: ["product-rail-management"] });
      void qc.invalidateQueries({ queryKey: ["initial-sandbox-setup-v2",scope] });
    };
    return createSafeChannel(
      "admin:payment-config",
      (ch) => {
        ch.on(
          "postgres_changes",
          { event: "*", schema: "public", table: "public_payment_methods" },
          refresh,
        );
      },
      (status) => {
        setConnected(status==="SUBSCRIBED");
        if (status === "SUBSCRIBED" || status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") refresh();
      },
    );
  }, [qc, scope]);

  if (isLoading) {
    return (
      <section className="rounded-2xl border border-border/70 bg-card p-10 text-center text-xs text-muted-foreground shadow-sm">
        <div className="mx-auto h-6 w-6 animate-spin rounded-full border-2 border-emerald-500 border-t-transparent motion-reduce:animate-none" />
        <p className="mt-3">Loading payment orchestration command center…</p>
      </section>
    );
  }

  if (!data) {
    return (
      <section className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-6 shadow-sm">
        <div className="flex items-center gap-2 text-rose-300">
          <ShieldAlert className="h-5 w-5" />
          <h3 className="font-display text-base font-bold">Failed to Load Payment Architecture</h3>
        </div>
        <p className="mt-1 text-xs text-rose-200/80">
          Payment settings could not be loaded from database. No configuration was changed.
        </p>
        <Button
          variant="outline"
          size="sm"
          className="mt-4 border-rose-500/30 text-rose-300 hover:bg-rose-500/10"
          onClick={() => refetch()}
        >
          Retry Loading
        </Button>
      </section>
    );
  }

  const activeMode = data.active_mode ?? data.mode ?? "sandbox";
  const updatedAt = data.modeUpdatedAt;

  // The existing authenticated settings view is a read-only incident fallback.
  // It is never treated as verified payment readiness or mutation authorization.
  const verifiedSnapshotValid =
    !!verified.data &&
    !verified.isPlaceholderData &&
    verified.data.control_plane_version === "vault-control-v1" &&
    typeof verified.data.accepting_new_payments === "boolean";
  const restricted =
    (PAYMENT_SETTINGS_INCIDENT_FREEZE && !verifiedSnapshotValid) ||
    !verified.isSuccess ||
    !verified.data ||
    verified.isPlaceholderData ||
    isError ||
    verified.isError;
  return (
    <section className="space-y-6">
      <TelemetryHeader
        scope={scope}
        activeMode={activeMode}
        updatedAt={updatedAt}
        onRefresh={() => {
          void refetch();
          void verified.refetch();
        }}
        isRefreshing={isFetching || verified.isFetching}
        authorityUnverified={restricted}
      />
      {restricted && !verifiedSnapshotValid ? (
        <section
          className="space-y-4 rounded-xl border border-border bg-card p-4"
          aria-label="Payment configuration recovery"
        >
          <h3 className="font-display font-bold">Payment Command Center — recovery</h3>
          {verified.isPending ? (
            <p role="status">Checking payment configuration authority...</p>
          ) : verified.isSuccess && verified.data && !verified.isPlaceholderData ? (
            <div role="status" className="space-y-2 rounded-lg border border-amber-500/40 p-3">
              <p>
                Configuration read verified. Payment settings changes remain paused pending the full
                release verification.
              </p>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  void verified.refetch({ throwOnError: false });
                }}
              >
                Retry verification
              </Button>
            </div>
          ) : (
            <div role="alert" className="space-y-2 rounded-lg border border-amber-500/40 p-3">
              <p>
                Payment configuration authority is unavailable. Required database migrations may be
                missing.
              </p>
              <p className="text-sm">
                Mode, rail and destination changes remain paused. Initial Sandbox credential setup
                is shown below when available. New payment availability is not verified.
              </p>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  void verified.refetch({ throwOnError: false });
                }}
              >
                Retry verification
              </Button>
            </div>
          )}
          <p className="text-sm">
            Reported mode: <strong>{data.active_mode ?? data.mode ?? "unknown"}</strong> (
            {data.modeSource === "settings" ? "stored configuration" : "legacy effective mode"}; not
            readiness evidence)
          </p>
          <ul className="space-y-1 text-sm">
            {PAYMENT_RAILS.map((rail) => (
              <li key={rail}>
                {rail}:{" "}
                {data.rails?.[rail]?.enabled === true
                  ? "legacy reported enabled"
                  : data.rails?.[rail]?.enabled === false
                    ? "legacy reported disabled"
                    : "unknown"}
                ; readiness unverified
              </li>
            ))}
          </ul>
          <PaymentRecoveryOverview settings={data} scope={scope} />
        </section>
      ) : (
        <PaymentConfigurationPanel view={verified} scope={scope} readOnly={restricted || isFetching || verified.isFetching} />
      )}
      {isError && data && (
        <p role="alert" className="rounded-lg border border-amber-500/40 p-3 text-sm">
          A background settings refresh failed. Your visible values and unsaved drafts are preserved;
          edits are paused until Refresh succeeds.
        </p>
      )}
      <SecretCards
        settings={data}
        scope={scope}
        recovery={restricted}
        revision={verified.data?.revision ?? null}
        acceptancePaused={verified.data?.accepting_new_payments!==true}
        suspended={restricted || isFetching || verified.isFetching}
      />
      <ManualRailsCard
        settings={data}
        scope={scope}
        readOnly={restricted || isFetching || verified.isFetching}
        acceptancePaused={verified.data?.accepting_new_payments!==true}
        authority={!restricted?verified.data:undefined}
        revision={verified.data?.revision ?? null}
      />
      <TransactionStream activeMode={activeMode} />
    </section>
  );
}
