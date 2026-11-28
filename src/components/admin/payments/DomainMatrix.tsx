import { Lock } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import {
  PAYMENT_DOMAINS,
  PAYMENT_RAILS,
  isHitpayOnlyDomain,
  type PaymentDomain,
  type PaymentRail,
} from "@/lib/hitpay-settings.types";
import type { PaymentChange, PaymentConfigView } from "@/lib/store/payment-configuration";

const DOMAIN_DISPLAY_META: Record<
  PaymentDomain,
  { label: string; description: string; tag: string }
> = {
  store: {
    label: "Store Physical & Digital Products",
    description: "Merchandise, equipment and digital downloads. Per-product rail rules also apply.",
    tag: "Multi-rail",
  },
  memberships: {
    label: "Tier Memberships",
    description: "Recurring athlete club subscriptions.",
    tag: "HitPay only",
  },
  boosts: {
    label: "Boost XP Products",
    description: "XP power-up consumables and accelerator passes.",
    tag: "HitPay only",
  },
  flex_league: {
    label: "Flex League Entry",
    description: "Flexible competition and season entry fees.",
    tag: "Standalone",
  },
  team_league: {
    label: "Team League Entry",
    description: "Squad and team registrations.",
    tag: "Standalone",
  },
};

const RAIL_LABELS: Record<PaymentRail, string> = {
  hitpay: "HitPay",
  whatsapp: "WhatsApp",
  duitnow: "DuitNow QR + OCR",
};

function Availability({
  enabled,
  ready,
  master,
  configured,
  paused = false,
  unverified = false,
}: {
  enabled: boolean;
  ready: boolean;
  configured?: boolean;
  master: boolean;
  paused?: boolean;
  unverified?: boolean;
}) {
  const text = unverified
    ? enabled
      ? "Reported enabled; readiness unverified"
      : "Reported disabled"
    : !enabled
      ? "Off"
      : !master
        ? "Master switch off"
        : ready
          ? "Configured and enabled"
          : configured === true
            ? "Configured · release held"
            : configured === false
              ? "Enabled · Not configured"
              : "Enabled · Not ready";
  return <span className="text-[11px] text-muted-foreground">{text}</span>;
}

type Props = {
  view: Pick<PaymentConfigView, "enabled" | "configured" | "ready" | "domain_rules" | "effective_domain_rails" | "accepting_new_payments">;
  disabled: boolean;
  onPreview: (change: PaymentChange) => void;
  unverified?: boolean;
};

/** Spec 028 T021: stored flags and effective rails come from the revision-bound authority.
 * A switch only requests a preview; it cannot mutate the legacy settings or optimistically
 * mark a rail ready. Confirm and read-back remain owned by PaymentConfigurationPanel.
 */
export function DomainMatrix({ view, disabled, onPreview, unverified = false }: Props) {
  return (
    <section
      aria-label="Domain Flexibility Matrix"
      className="rounded-2xl border border-border/80 bg-card p-4 sm:p-5 space-y-4"
    >
      <div>
        <h3 className="font-display font-bold">Domain Flexibility Matrix</h3>
        <p className="mt-1 text-xs text-muted-foreground">
          Store and leagues can use all three rails. Memberships and Boost XP are HitPay-only. A
          global master switch overrides every domain.
        </p>
      </div>
      {PAYMENT_DOMAINS.map((domain) => {
        const meta = DOMAIN_DISPLAY_META[domain];
        const locked = isHitpayOnlyDomain(domain);
        return (
          <div key={domain} className="rounded-xl border border-border/60 p-3 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="text-sm font-semibold">{meta.label}</h4>
              <span className="text-[11px] text-muted-foreground">{meta.tag}</span>
            </div>
            <p className="text-xs text-muted-foreground">{meta.description}</p>
            <div className="grid gap-2 sm:grid-cols-3">
              {PAYMENT_RAILS.map((rail) => {
                const enabled = view.domain_rules[domain]?.[rail] === true;
                const available = view.effective_domain_rails[domain]?.[rail] === true;
                return (
                  <div
                    key={rail}
                    className="flex min-w-0 items-center justify-between gap-2 rounded-lg border border-border/50 p-2.5"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium">{RAIL_LABELS[rail]}</div>
                      <Availability
                        enabled={enabled}
                        master={view.enabled[rail]}
                        ready={available}
                        configured={view.configured?.[rail]}
                        paused={view.accepting_new_payments === false}
                        unverified={unverified}
                      />
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {locked && (
                        <Lock aria-hidden="true" className="h-3.5 w-3.5 text-muted-foreground" />
                      )}
                      <Switch
                        checked={enabled}
                        disabled={disabled || locked || unverified}
                        aria-label={meta.label + " " + RAIL_LABELS[rail]}
                        onCheckedChange={(next) => {
                          if (!disabled && !locked && !unverified)
                            onPreview({ kind: "domain", domain, rail, enabled: next });
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </section>
  );
}

export function GlobalRailMasterSwitches({ view, disabled, onPreview, unverified = false }: Props) {
  return (
    <section
      aria-label="Global Rail Master Switches"
      className="rounded-2xl border border-border/80 bg-card p-4 sm:p-5 space-y-3"
    >
      <div>
        <h3 className="font-display font-bold">Global Rail Master Switches</h3>
        <p className="mt-1 text-xs text-muted-foreground">
          Turning a master switch off disables that rail platform-wide without deleting individual
          settings.
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {PAYMENT_RAILS.map((rail) => (
          <div
            key={rail}
            className="flex items-center justify-between gap-2 rounded-xl border border-border/60 p-3"
          >
            <div>
              <div className="text-sm font-semibold">{RAIL_LABELS[rail]}</div>
              <Availability
                enabled={view.enabled[rail]}
                master={true}
                ready={view.ready[rail]}
                configured={view.configured?.[rail]}
                paused={view.accepting_new_payments === false}
                unverified={unverified}
              />
            </div>
            <Switch
              checked={view.enabled[rail]}
              disabled={disabled || unverified}
              aria-label={"Global " + RAIL_LABELS[rail]}
              onCheckedChange={(next) => {
                if (!disabled && !unverified) onPreview({ kind: "rail", rail, enabled: next });
              }}
            />
          </div>
        ))}
      </div>
    </section>
  );
}
