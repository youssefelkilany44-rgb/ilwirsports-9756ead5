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
    <div className="relative overflow-hidden rounded-2xl border border-gold/35 bg-card/30 shadow-gold-soft">
      {/* Gold hairline — the tier signal, kept to one line so it stays premium. */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-gold/70 to-transparent"
      />
      <div className="pointer-events-none select-none blur-md opacity-50" aria-hidden>
        {children}
      </div>
      <div className="absolute inset-0 grid place-items-center bg-gradient-to-b from-onyx/50 via-onyx/65 to-onyx/85 p-4 text-center">
        <div className="space-y-2.5">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-gold/50 bg-gold/12 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.24em] text-gold shadow-[0_0_20px_-6px_var(--gold)]">
            <Lock className="h-3 w-3" aria-hidden /> {TIER_LABEL[need]} perk
          </div>
          <p className="font-display text-[15px] font-bold leading-tight text-pearl">
            {t("gate.unlockWith", { tier: brand })}
          </p>
          <p className="text-[11px] font-semibold tabular-nums text-gold/90">
            {t("gate.pricePerMonth", { amount: price })}
          </p>
          {flagOn ? (
            <Link
              to={"/membership" as never}
              hash={need}
              className="inline-flex min-h-11 items-center justify-center rounded-full bg-gradient-to-r from-gold to-[var(--gold-ink,var(--gold))] px-5 text-[11px] font-bold uppercase tracking-[0.18em] text-onyx shadow-[0_8px_24px_-10px_var(--gold)] transition hover:brightness-105 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2 focus-visible:ring-offset-onyx"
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
