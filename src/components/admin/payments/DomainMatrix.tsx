import { useEffect, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Lock, Check, Info, Loader2 } from "lucide-react";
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

function isKnownPaymentDomain(domain: string): domain is PaymentDomain {
  return (PAYMENT_DOMAINS as readonly string[]).includes(domain);
}

interface DomainMatrixProps {
  settings: HitpayAdminSettingsView;
}

export function DomainMatrix({ settings }: DomainMatrixProps) {
  const qc = useQueryClient();
  const updateRule = useServerFn(updateDomainPaymentRules);

  const [savingCells, setSavingCells] = useState<Record<string, boolean>>({});
  const [awaitingEchoCells, setAwaitingEchoCells] = useState<Record<string, boolean>>({});
  const [liveConfirmBadges, setLiveConfirmBadges] = useState<Record<string, number>>({});
  const awaitingEchoRef = useRef<Record<string, boolean>>({});

  useEffect(() => {
    awaitingEchoRef.current = awaitingEchoCells;
  }, [awaitingEchoCells]);

  const allDomainKeys = Array.from(
    new Set([
      ...PAYMENT_DOMAINS,
      ...Object.keys(settings.domain_rules ?? settings.domainRules ?? {}),
    ]),
  );

  const markLiveBadge = (key: string) => {
    setLiveConfirmBadges((prev) => ({ ...prev, [key]: Date.now() }));
    setTimeout(() => {
      setLiveConfirmBadges((prev) => {
        const copy = { ...prev };
        delete copy[key];
        return copy;
      });
    }, 2500);
  };

  useEffect(() => {
    const confirmPendingEchoes = () => {
      const pendingKeys = Object.keys(awaitingEchoRef.current);
      if (pendingKeys.length > 0) {
        setAwaitingEchoCells({});
        for (const k of pendingKeys) {
          markLiveBadge(k);
        }
      }
      void qc.invalidateQueries({ queryKey: HITPAY_SETTINGS_QUERY_KEY });
    };

    const cleanup = createSafeChannel(
      "admin-domain-matrix-sync",
      (ch) => {
        ch.on(
          "postgres_changes",
          { event: "*", schema: "public", table: "public_payment_methods" },
          confirmPendingEchoes,
        ).on(
          "postgres_changes",
          { event: "*", schema: "public", table: "hitpay_settings" },
          confirmPendingEchoes,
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

  const domainMutation = useMutation({
    mutationFn: (input: { domain: PaymentDomain; rail: PaymentRail; enabled: boolean }) =>
      updateRule({ data: input }),
    onMutate: async (input) => {
      const cellKey = `${input.domain}:${input.rail}`;
      setSavingCells((prev) => ({ ...prev, [cellKey]: true }));
      await qc.cancelQueries({ queryKey: HITPAY_SETTINGS_QUERY_KEY });
      const previous = qc.getQueryData<HitpayAdminSettingsView>(HITPAY_SETTINGS_QUERY_KEY);

      if (previous) {
        const existingRules = previous.domain_rules ?? previous.domainRules ?? {};
        const domainRule = existingRules[input.domain] ?? {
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

      return { previous, cellKey };
    },
    onError: (error, input, context) => {
      if (context?.previous) {
        qc.setQueryData(HITPAY_SETTINGS_QUERY_KEY, context.previous);
      }
      if (context?.cellKey) {
        setAwaitingEchoCells((prev) => {
          const copy = { ...prev };
          delete copy[context.cellKey];
          return copy;
        });
      }
      toast.error(
        error instanceof Error
          ? error.message
          : `Failed to toggle ${input.rail} for ${input.domain}`,
      );
    },
    onSuccess: (_data, input) => {
      const cellKey = `${input.domain}:${input.rail}`;
      setAwaitingEchoCells((prev) => ({ ...prev, [cellKey]: true }));
      markLiveBadge(cellKey);
      toast.success(
        `${DOMAIN_DISPLAY_META[input.domain]?.label ?? input.domain} · ${RAIL_LABELS[input.rail]} is now ${
          input.enabled ? "enabled" : "disabled"
        }`,
      );
    },
    onSettled: (_data, _err, input) => {
      const cellKey = `${input.domain}:${input.rail}`;
      setSavingCells((prev) => {
        const copy = { ...prev };
        delete copy[cellKey];
        return copy;
      });
      void qc.invalidateQueries({ queryKey: HITPAY_SETTINGS_QUERY_KEY });
    },
  });

  const handleToggle = (domain: string, rail: PaymentRail, enabled: boolean) => {
    if (!isKnownPaymentDomain(domain)) {
      toast.error(`Domain "${domain}" is not editable from this matrix.`);
      return;
    }
    domainMutation.mutate({ domain, rail, enabled });
  };

  const getRailReadiness = (rail: PaymentRail, isEnabled: boolean) => {
    const activeMode = settings.active_mode ?? settings.mode;
    const globalRail = settings.rails?.[rail] ?? {
      enabled:
        rail === "hitpay"
          ? settings.hitpayEnabled
          : rail === "duitnow"
            ? settings.duitnowEnabled
            : settings.whatsappEnabled,
      ready:
        rail === "hitpay"
          ? activeMode === "live"
            ? settings.liveReady
            : settings.sandboxReady
          : rail === "duitnow"
            ? Boolean(
                (settings.duitnow?.qr_image_url || settings.duitnowQrImageUrl) &&
                  (settings.duitnow?.account_name || settings.duitnowAccountName) &&
                  settings.duitnow?.qr_verified_at,
              )
            : Boolean(settings.whatsapp_number || settings.whatsappNumber),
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

  const renderCellControl = (
    domain: string,
    rail: PaymentRail,
    metaLabel: string,
    isCellLocked: boolean,
    isEnabled: boolean,
  ) => {
    const badgeKey = `${domain}:${rail}`;
    const isSaving = Boolean(savingCells[badgeKey]);
    const hasLiveBadge = Boolean(liveConfirmBadges[badgeKey]);
    const chip = getRailReadiness(rail, isEnabled);

    return (
      <div className="flex flex-col items-center justify-center gap-1.5">
        {isCellLocked ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <div className="flex min-h-11 cursor-not-allowed items-center gap-1.5 opacity-80">
                <Switch
                  checked={isEnabled}
                  disabled
                  aria-label={`${metaLabel} ${RAIL_LABELS[rail]} locked`}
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
          <div className="flex min-h-11 items-center gap-1.5">
            <Switch
              checked={isEnabled}
              disabled={isSaving || !isKnownPaymentDomain(domain)}
              aria-label={`${metaLabel} ${RAIL_LABELS[rail]}`}
              onCheckedChange={(next) => handleToggle(domain, rail, Boolean(next))}
            />
            {isSaving ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-amber-300">
                <Loader2 className="h-2.5 w-2.5 animate-spin motion-reduce:animate-none" /> Saving…
              </span>
            ) : hasLiveBadge ? (
              <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-500/20 px-1.5 py-0.5 font-mono text-[9px] font-bold text-emerald-400">
                <Check className="h-2.5 w-2.5" /> Live ✓
              </span>
            ) : null}
          </div>
        )}

        <span
          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[9px] font-semibold tabular-nums ${chip.className}`}
        >
          {chip.label}
        </span>
      </div>
    );
  };

  return (
    <TooltipProvider delayDuration={150}>
      <div className="rounded-2xl border border-border/80 bg-card p-5 shadow-sm">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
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
            <Info className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
            <span>Memberships &amp; Boost XP: HitPay only · Store &amp; Leagues: all 3 rails</span>
          </div>
        </div>

        {/* Mobile 375px-first stacked domain cards */}
        <div className="mt-5 space-y-3 sm:hidden">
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
              <div
                key={`mob-${domain}`}
                className="rounded-xl border border-border/60 bg-surface-2/50 p-3.5"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-foreground">{meta.label}</span>
                  {meta.tag && (
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider ${
                        isLockedDomain
                          ? "border border-amber-500/20 bg-amber-500/10 text-amber-300"
                          : "border border-border/40 bg-surface-2 text-muted-foreground"
                      }`}
                    >
                      {meta.tag}
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-[11px] text-muted-foreground">{meta.description}</p>
                <div className="mt-3 divide-y divide-border/40">
                  {PAYMENT_RAILS.map((rail) => {
                    const isEnabled = isLockedDomain
                      ? rail === "hitpay"
                      : Boolean(rules[rail]);
                    return (
                      <div
                        key={`mob-${domain}-${rail}`}
                        className="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0"
                      >
                        <span className="text-xs font-medium text-foreground">
                          {RAIL_LABELS[rail]}
                        </span>
                        {renderCellControl(domain, rail, meta.label, isLockedDomain, isEnabled)}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        {/* Tablet & Desktop Table */}
        <div className="mt-5 hidden overflow-x-auto sm:block">
          <table className="w-full min-w-[640px] border-separate border-spacing-0 text-left text-xs">
            <thead>
              <tr className="border-b border-border/80 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                <th className="pb-3 pr-4">Channel / Domain</th>
                {PAYMENT_RAILS.map((rail) => (
                  <th key={rail} className="px-3 pb-3 text-center">
                    <div className="flex flex-col items-center gap-1">
                      <span>{RAIL_LABELS[rail]}</span>
                      <span className="text-[9px] font-normal normal-case text-muted-foreground/80">
                        {settings.rails?.[rail]?.ready ? "Ready" : "Not Configured"}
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
                                  ? "border border-amber-500/20 bg-amber-500/10 text-amber-300"
                                  : "border border-border/40 bg-surface-2 text-muted-foreground"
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
                      const isEnabled = isLockedDomain
                        ? rail === "hitpay"
                        : Boolean(rules[rail]);
                      return (
                        <td key={rail} className="px-3 py-4 text-center align-middle">
                          {renderCellControl(domain, rail, meta.label, isLockedDomain, isEnabled)}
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
