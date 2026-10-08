/**
 * <PerkGate perk="..."> — renders children when the current user has the
 * required perk; otherwise renders a blurred preview with an upgrade CTA.
 *
 * Single gating primitive. ALL membership-gated UI flows through here.
 * Fail-CLOSED on loading/read errors: gated children never render until tier
 * is confirmed and sufficient. A failed read is reported as unavailable, not
 * as a confirmed Free membership.
 */
import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Lock } from "lucide-react";
import { useMembership } from "@/hooks/use-membership";
import { useFeatureFlag } from "@/lib/feature-flags";
import { useI18n } from "@/lib/i18n";
import {
  TIER_LABEL,
  requiredTierFor,
  MEMBERSHIP_PRICING,
  type PerkKey,
} from "@/lib/membership-perks";

export function PerkGate({
  perk,
  children,
  fallback,
}: {
  perk: PerkKey;
  children: ReactNode;
  fallback?: ReactNode;
}) {
  const { t } = useI18n();
  const { has, isLoading, isResolved, isError } = useMembership();
  const membershipsFlag = useFeatureFlag("memberships");
  if (isError) {
    return (
      <div
        role="status"
        className="rounded-2xl border border-border/60 bg-card/30 p-4 text-sm text-mist"
      >
        {t("membership.statusUnavailableRetry")}
      </div>
    );
  }
  if (isLoading || !isResolved) return fallback ? <>{fallback}</> : null;
  if (has(perk)) return <>{children}</>;
  if (fallback) return <>{fallback}</>;

  const need = requiredTierFor(perk);
  const flagOn = (membershipsFlag as any)?.enabled ?? false;
  // D-155/156: the real MYR price from the same table /membership reads, and a
  // tier anchor so the CTA lands on the right card. "ILWIR+" is already the full
  // brand for the plus tier — never prefix it with another "ILWIR ".
  const price = MEMBERSHIP_PRICING[need].monthly;
  const brand = need === "plus" ? TIER_LABEL[need] : `ILWIR ${TIER_LABEL[need]}`;

  return (
    <div className="relative overflow-hidden rounded-2xl border border-gold/30 bg-card/30">
      <div className="pointer-events-none select-none blur-md opacity-60" aria-hidden>
        {children}
      </div>
      <div className="absolute inset-0 grid place-items-center bg-gradient-to-b from-black/40 to-black/70 p-4 text-center">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-gold/40 bg-gold/10 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.22em] text-gold">
            <Lock className="h-3 w-3" /> {TIER_LABEL[need]} perk
          </div>
          <p className="font-display text-sm font-bold text-pearl">
            {t("gate.unlockWith", { tier: brand })}
          </p>
          <p className="text-[11px] font-semibold text-gold/90">
            {t("gate.pricePerMonth", { amount: price })}
          </p>
          {flagOn ? (
            <Link
              to={"/membership" as never}
              hash={need}
              className="inline-flex items-center rounded-full bg-gold px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.18em] text-onyx hover:bg-gold/90"
            >
              {t("gate.upgradeCta")}
            </Link>
          ) : (
            <p className="text-[10px] text-mist">Memberships coming soon</p>
          )}
        </div>
      </div>
    </div>
  );
}
