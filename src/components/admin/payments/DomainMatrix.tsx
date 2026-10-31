import { useEffect, useState, useTransition } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Lock, Check, AlertCircle, Info, Sparkles } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { createSafeChannel } from "@/integrations/supabase/safe-channel";
import { updateDomainPaymentRules } from "@/lib/hitpay-settings.functions";
import {
  HITPAY_ONLY_DOMAINS,
  PAYMENT_DOMAINS,
  PAYMENT_RAILS,
  type HitpayAdminSettingsView,
  type PaymentDomain,
  type PaymentRail,
} from "@/lib/hitpay-settings.types";
import { HITPAY_SETTINGS_QUERY_KEY } from "@/components/admin/HitpaySettingsPanel";

export const DOMAIN_DISPLAY_META: Record<
  string,
  { label: string; description: string; tag?: string }
> = {
  store: {
    label: "Store Physical & Digital Products",
    description: "Merchandise, equipment, and digital downloads. Per-product rail toggles apply.",
    tag: "Multi-Rail",
  },
  flex_league: {
    label: "Flex League Entry",
    description: "Flexible tournament and competitive season entry fees.",
    tag: "Standalone",
  },
  team_league: {
    label: "Team League Entry",
    description: "Squad and full-team tournament registrations.",
    tag: "Standalone",
  },
  memberships: {
    label: "Tier Memberships",
    description: "Pro and Elite recurring athlete club subscriptions.",
    tag: "Owner Lock",
  },
  boosts: {
    label: "Boost XP Products",
    description: "XP power-up consumables and accelerator passes.",
    tag: "Owner Lock",
  },
};

const RAIL_LABELS: Record<PaymentRail, string> = {
  hitpay: "HitPay (Online Gateway)",
  duitnow: "DuitNow QR + OCR",
  whatsapp: "WhatsApp Direct",
};

interface DomainMatrixProps {
  settings: HitpayAdminSettingsView;
}

export function DomainMatrix({ settings }: DomainMatrixProps) {
  const qc = useQueryClient();
  const updateRule = useServerFn(updateDomainPaymentRules);
  const [, startTransition] = useTransition();

  // Cell-level Live ✓ badge map: key = `${domain}:${rail}` -> timestamp
  const [liveConfirmBadges, setLiveConfirmBadges] = useState<Record<string, number>>({});

  // Collect all domain keys: known + any extra dynamic keys in settings.domain_rules
  const allDomainKeys = Array.from(
    new Set([
      ...PAYMENT_DOMAINS,
      ...Object.keys(settings.domain_rules ?? settings.domainRules ?? {}),
    ]),
  );

  // Realtime echo synchronization: listen to changes in public_payment_methods / hitpay_settings
  useEffect(() => {
    const cleanup = createSafeChannel(
      "admin-domain-matrix-sync",
      (ch) => {
        ch.on(
          "postgres_changes",
          { event: "*", schema: "public", table: "public_payment_methods" },
          () => {
            void qc.invalidateQueries({ queryKey: HITPAY_SETTINGS_QUERY_KEY });
          },
        ).on(
          "postgres_changes",
          { event: "*", schema: "public", table: "hitpay_settings" },
          () => {
            void qc.invalidateQueries({ queryKey: HITPAY_SETTINGS_QUERY_KEY });
          },
        );
      },
      (status) => {
        if (status === "SUBSCRIBED") {
          void qc.invalidateQueries({ queryKey: HITPAY_SETTINGS_QUERY_KEY });
        }
      },
    );

    return cleanup;
  }, [qc]);

  const markLiveBadge = (domain: string, rail: PaymentRail) => {
    const key = `${domain}:${rail}`;
    setLiveConfirmBadges((prev) => ({ ...prev, [key]: Date.now() }));
    setTimeout(() => {
      setLiveConfirmBadges((prev) => {
        const copy = { ...prev };
        delete copy[key];
        return copy;
      });
    }, 2500);
  };

  const domainMutation = useMutation({
    mutationFn: (input: { domain: string; rail: PaymentRail; enabled: boolean }) =>
      updateRule({ data: input }),
    onMutate: async (input) => {
      await qc.cancelQueries({ queryKey: HITPAY_SETTINGS_QUERY_KEY });
      const previous = qc.getQueryData<HitpayAdminSettingsView>(HITPAY_SETTINGS_QUERY_KEY);

      if (previous) {
        const existingRules = previous.domain_rules ?? previous.domainRules ?? {};
        const domainRule = existingRules[input.domain as PaymentDomain] ?? {
          hitpay: true,
          duitnow: false,
          whatsapp: false,
        };

        const updatedRules = {
          ...existingRules,
          [input.domain]: {
            ...domainRule,
            [input.rail]: input.enabled,
          },
        };

        qc.setQueryData(HITPAY_SETTINGS_QUERY_KEY, {
          ...previous,
          domain_rules: updatedRules,
          domainRules: updatedRules,
        });
      }

      return { previous };
    },
    onError: (error, input, context) => {
      if (context?.previous) {
        qc.setQueryData(HITPAY_SETTINGS_QUERY_KEY, context.previous);
      }
      toast.error(
        error instanceof Error
          ? error.message
          : `Failed to toggle ${input.rail} for ${input.domain}`,
      );
    },
    onSuccess: (_data, input) => {
      markLiveBadge(input.domain, input.rail);
      toast.success(
        `${DOMAIN_DISPLAY_META[input.domain]?.label ?? input.domain} · ${RAIL_LABELS[input.rail]} is now ${
          input.enabled ? "enabled" : "disabled"
        }`,
      );
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: HITPAY_SETTINGS_QUERY_KEY });
    },
  });

  const handleToggle = (domain: string, rail: PaymentRail, enabled: boolean) => {
    startTransition(() => {
      domainMutation.mutate({ domain, rail, enabled });
    });
  };

  const getRailReadiness = (domain: string, rail: PaymentRail, isEnabled: boolean) => {
    const globalRail = settings.rails?.[rail] ?? {
      enabled:
        rail === "hitpay"
          ? settings.hitpayEnabled
          : rail === "duitnow"
            ? settings.duitnowEnabled
            : settings.whatsappEnabled,
      ready:
        rail === "hitpay"
          ? settings.mode === "live"
            ? settings.liveReady
            : settings.sandboxReady
          : rail === "duitnow"
            ? !!(
                settings.duitnow?.qr_image_url ||
                settings.duitnowQrImageUrl
              ) &&
              !!(
                settings.duitnow?.account_name ||
                settings.duitnowAccountName
              )
            : !!(settings.whatsapp_number || settings.whatsappNumber),
    };

    if (!isEnabled) {
      return {
        status: "off" as const,
        label: "Off",
        className: "bg-surface-2 text-muted-foreground border-border/40",
      };
    }

    if (globalRail.enabled && globalRail.ready) {
      return {
        status: "ready" as const,
        label: "Ready",
        className: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
      };
    }

    return {
      status: "unconfigured" as const,
      label: "Enabled · Not configured",
      className: "bg-amber-500/15 text-amber-300 border-amber-500/30",
    };
  };

  return (
    <TooltipProvider delayDuration={150}>
      <div className="rounded-2xl border border-border/80 bg-card p-5 shadow-sm">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="font-display text-lg font-bold text-foreground">
                Domain Flexibility Matrix
              </h3>
              <span className="inline-flex items-center rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-400">
                Instant Realtime Sync
              </span>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Configure active rails per checkout domain. Effective rail requires both global readiness
              and channel activation.
            </p>
          </div>
          <div className="flex items-center gap-2 rounded-xl border border-border/60 bg-surface-2/60 px-3 py-1.5 text-[11px] text-muted-foreground">
            <Info className="h-3.5 w-3.5 text-emerald-400" />
            <span>Digital items support per-product rails; Boost XP is HitPay only</span>
          </div>
        </div>

        <div className="mt-5 overflow-x-auto">
          <table className="w-full min-w-[640px] border-separate border-spacing-0 text-left text-xs">
            <thead>
              <tr className="border-b border-border/80 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                <th className="pb-3 pr-4">Channel / Domain</th>
                {PAYMENT_RAILS.map((rail) => (
                  <th key={rail} className="pb-3 px-3 text-center">
                    <div className="flex flex-col items-center gap-1">
                      <span>{RAIL_LABELS[rail]}</span>
                      <span className="text-[9px] font-normal normal-case text-muted-foreground/80">
                        {settings.rails?.[rail]?.ready ? "✓ Ready" : "⚠ Not Configured"}
                      </span>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {allDomainKeys.map((domain) => {
                const meta = DOMAIN_DISPLAY_META[domain] ?? {
                  label: domain,
                  description: "Custom domain rules",
                };
                const isLockedDomain = HITPAY_ONLY_DOMAINS.includes(
                  domain as (typeof HITPAY_ONLY_DOMAINS)[number],
                );
                const rules =
                  settings.domain_rules?.[domain as PaymentDomain] ??
                  settings.domainRules?.[domain as PaymentDomain] ?? {
                    hitpay: true,
                    duitnow: false,
                    whatsapp: false,
                  };

                return (
                  <tr key={domain} className="hover:bg-white/[0.01]">
                    <td className="py-4 pr-4">
                      <div className="flex flex-col">
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-foreground">{meta.label}</span>
                          {meta.tag && (
                            <span
                              className={`rounded-full px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider ${
                                isLockedDomain
                                  ? "bg-amber-500/10 text-amber-300 border border-amber-500/20"
                                  : "bg-surface-2 text-muted-foreground border border-border/40"
                              }`}
                            >
                              {meta.tag}
                            </span>
                          )}
                        </div>
                        <span className="mt-0.5 text-[11px] text-muted-foreground">
                          {meta.description}
                        </span>
                      </div>
                    </td>

                    {PAYMENT_RAILS.map((rail) => {
                      const isLockedHitPayOnly = isLockedDomain;
                      const isHitPayCell = rail === "hitpay";
                      const isCellLocked = isLockedHitPayOnly;

                      // For locked domain: hitpay is always true, others false
                      const isEnabled = isCellLocked
                        ? isHitPayCell
                        : Boolean(rules[rail]);

                      const badgeKey = `${domain}:${rail}`;
                      const hasLiveBadge = Boolean(liveConfirmBadges[badgeKey]);
                      const chip = getRailReadiness(domain, rail, isEnabled);

                      return (
                        <td key={rail} className="px-3 py-4 text-center align-middle">
                          <div className="flex flex-col items-center justify-center gap-1.5">
                            {isCellLocked ? (
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <div className="flex cursor-not-allowed items-center gap-1.5 opacity-80">
                                    <Switch
                                      checked={isEnabled}
                                      disabled
                                      aria-label={`${meta.label} ${RAIL_LABELS[rail]} locked`}
                                      className="cursor-not-allowed data-[state=checked]:bg-emerald-600/70"
                                    />
                                    <Lock className="h-3.5 w-3.5 text-amber-400" />
                                  </div>
                                </TooltipTrigger>
                                <TooltipContent className="bg-popover text-xs text-popover-foreground">
                                  HitPay only · owner rule
                                </TooltipContent>
                              </Tooltip>
                            ) : (
                              <div className="flex items-center gap-1.5">
                                <Switch
                                  checked={isEnabled}
                                  disabled={domainMutation.isPending}
                                  aria-label={`${meta.label} ${RAIL_LABELS[rail]}`}
                                  onCheckedChange={(next) =>
                                    handleToggle(domain, rail, Boolean(next))
                                  }
                                />
                                {hasLiveBadge && (
                                  <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-500/20 px-1.5 py-0.5 font-mono text-[9px] font-bold text-emerald-400 animate-pulse motion-reduce:animate-none">
                                    <Check className="h-2.5 w-2.5" /> Live ✓
                                  </span>
                                )}
                              </div>
                            )}

                            <span
                              className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[9px] font-semibold tabular-nums ${chip.className}`}
                            >
                              {chip.label}
                            </span>
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </TooltipProvider>
  );
}
