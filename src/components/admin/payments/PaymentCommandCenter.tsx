import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  CreditCard,
  QrCode,
  MessageSquare,
  ShieldAlert,
} from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import {
  getPaymentOrchestrationSettings,
  updatePaymentRailMode,
} from "@/lib/hitpay-settings.functions";
import {
  PAYMENT_RAILS,
  type HitpayAdminSettingsView,
  type PaymentRail,
} from "@/lib/hitpay-settings.types";
import { HITPAY_SETTINGS_QUERY_KEY } from "@/components/admin/HitpaySettingsPanel";
import { TelemetryHeader } from "@/components/admin/payments/TelemetryHeader";
import { DomainMatrix } from "@/components/admin/payments/DomainMatrix";
import { SecretCards } from "@/components/admin/payments/SecretCards";
import { ManualRailsCard } from "@/components/admin/payments/ManualRailsCard";
import { TransactionStream } from "@/components/admin/payments/TransactionStream";

const RAIL_TITLES: Record<
  PaymentRail,
  { label: string; desc: string; icon: typeof CreditCard }
> = {
  hitpay: {
    label: "HitPay Payment Gateway",
    desc: "Card payments, FPX online banking, GrabPay, ShopeePay",
    icon: CreditCard,
  },
  duitnow: {
    label: "DuitNow QR + OCR",
    desc: "Instant PayNet QR transfers with automated OCR analysis",
    icon: QrCode,
  },
  whatsapp: {
    label: "WhatsApp Direct",
    desc: "Direct-to-host order messaging and payment coordination",
    icon: MessageSquare,
  },
};

export function PaymentCommandCenter() {
  const qc = useQueryClient();
  const loadSettings = useServerFn(getPaymentOrchestrationSettings);
  const setRail = useServerFn(updatePaymentRailMode);

  const { data, isLoading, isError, refetch, isFetching } = useQuery<HitpayAdminSettingsView>({
    queryKey: HITPAY_SETTINGS_QUERY_KEY,
    queryFn: () => loadSettings(),
    staleTime: 15_000,
  });

  const railMutation = useMutation({
    mutationFn: (input: { rail: PaymentRail; enabled: boolean }) =>
      setRail({ data: input }),
    onMutate: async (input) => {
      await qc.cancelQueries({ queryKey: HITPAY_SETTINGS_QUERY_KEY });
      const previous = qc.getQueryData<HitpayAdminSettingsView>(HITPAY_SETTINGS_QUERY_KEY);
      if (previous) {
        const nextRails = {
          ...previous.rails,
          [input.rail]: {
            ...previous.rails[input.rail],
            enabled: input.enabled,
          },
        };
        qc.setQueryData(HITPAY_SETTINGS_QUERY_KEY, {
          ...previous,
          rails: nextRails,
          hitpayEnabled: input.rail === "hitpay" ? input.enabled : previous.hitpayEnabled,
          whatsappEnabled: input.rail === "whatsapp" ? input.enabled : previous.whatsappEnabled,
          duitnowEnabled: input.rail === "duitnow" ? input.enabled : previous.duitnowEnabled,
        });
      }
      return { previous };
    },
    onError: (err, input, context) => {
      if (context?.previous) {
        qc.setQueryData(HITPAY_SETTINGS_QUERY_KEY, context.previous);
      }
      toast.error(
        err instanceof Error
          ? err.message
          : `Failed to update ${input.rail} global status`,
      );
    },
    onSuccess: (_, input) => {
      toast.success(
        `${RAIL_TITLES[input.rail].label} is now ${input.enabled ? "enabled globally" : "disabled globally"}`,
      );
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: HITPAY_SETTINGS_QUERY_KEY });
    },
  });

  if (isLoading) {
    return (
      <section className="rounded-2xl border border-border/70 bg-card p-10 text-center text-xs text-muted-foreground shadow-sm">
        <div className="mx-auto h-6 w-6 animate-spin rounded-full border-2 border-emerald-500 border-t-transparent motion-reduce:animate-none" />
        <p className="mt-3">Loading payment orchestration command center…</p>
      </section>
    );
  }

  if (isError || !data) {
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

  return (
    <section className="space-y-6">
      {/* 1. Telemetry Header */}
      <TelemetryHeader
        activeMode={activeMode}
        updatedAt={updatedAt}
        onRefresh={() => refetch()}
        isRefreshing={isFetching}
      />

      {/* 2. Global Payment Rails Overview */}
      <div className="rounded-2xl border border-border/80 bg-card p-5 shadow-sm">
        <div>
          <h3 className="font-display text-base font-bold text-foreground">
            Global Rail Master Switches
          </h3>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Master kill-switches across the entire platform. Turning a rail off here immediately
            deactivates it across all store and league entry points.
          </p>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          {PAYMENT_RAILS.map((rail) => {
            const meta = RAIL_TITLES[rail];
            const Icon = meta.icon;
            const railStatus = data.rails?.[rail] ?? {
              enabled:
                rail === "hitpay"
                  ? data.hitpayEnabled
                  : rail === "duitnow"
                    ? data.duitnowEnabled
                    : data.whatsappEnabled,
              ready:
                rail === "hitpay"
                  ? activeMode === "live"
                    ? data.liveReady
                    : data.sandboxReady
                  : rail === "duitnow"
                    ? Boolean(data.duitnow?.qr_image_url || data.duitnowQrImageUrl)
                    : Boolean(data.whatsapp_number || data.whatsappNumber),
            };

            const isEnabled = railStatus.enabled;
            const isReady = railStatus.ready;

            return (
              <div
                key={rail}
                className="flex flex-col justify-between rounded-xl border border-white/[0.06] bg-[#161B25]/70 p-4 transition-all hover:border-border"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <div className="rounded-lg border border-border/60 bg-surface-2 p-1.5 text-foreground">
                        <Icon className="h-4 w-4" />
                      </div>
                      <span className="font-display text-xs font-bold text-foreground">
                        {meta.label}
                      </span>
                    </div>
                    <Switch
                      checked={isEnabled}
                      disabled={railMutation.isPending && railMutation.variables?.rail === rail}
                      aria-label={`Toggle ${meta.label}`}
                      onCheckedChange={(next) =>
                        railMutation.mutate({ rail, enabled: Boolean(next) })
                      }
                    />
                  </div>
                  <p className="mt-2 text-[11px] text-muted-foreground">{meta.desc}</p>
                </div>

                <div className="mt-3 flex items-center justify-between border-t border-border/40 pt-2 text-[10px]">
                  <span className="font-mono uppercase text-muted-foreground">Status</span>
                  <span
                    className={`font-semibold uppercase tracking-wider ${
                      isEnabled && isReady
                        ? "text-emerald-400"
                        : isEnabled && !isReady
                          ? "text-amber-400"
                          : "text-muted-foreground"
                    }`}
                  >
                    {isEnabled && isReady
                      ? "Ready ✓"
                      : isEnabled && !isReady
                        ? "Enabled · Missing Config"
                        : "Disabled"}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 3. Domain Flexibility Matrix (T021, T106, T114) */}
      <DomainMatrix settings={data} />

      {/* 4. Dual Secret Vault Cards (T022) */}
      <SecretCards settings={data} />

      {/* 5. WhatsApp & Store DuitNow QR Studio (T023, T106) */}
      <ManualRailsCard settings={data} />

      {/* 6. Live Transaction Stream (T024) */}
      <TransactionStream activeMode={activeMode} />
    </section>
  );
}
