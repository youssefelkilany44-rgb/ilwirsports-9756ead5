/**
 * <EarlyAccessGate /> — countdown banner for member-only early access windows.
 *
 * Renders nothing if the drop is already public (early_access_until is null
 * or in the past). For active windows it shows:
 *   - A member whose own window has opened (Elite 72h before release,
 *     ILWIR+ / Pro 48h before): a "Members shopping now" badge, and `children`
 *     (the buy CTA) renders.
 *   - A member whose window has not opened yet: a countdown to their own
 *     access, no buy CTA.
 *   - A non-member: the upgrade CTA + countdown to public release.
 *
 * The same window rule is enforced server-side by the commerce quote
 * (`earlyAccessOpensAt` in commerce-quote.server.ts); this is presentation.
 */
import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Clock, Crown } from "lucide-react";
import { useMembership } from "@/hooks/use-membership";
import { useI18n } from "@/lib/i18n";
import { hasPerk, requiredTierFor, MEMBERSHIP_PRICING, earlyAccessOpensAt } from "@/lib/membership-perks";

interface Props {
  earlyAccessUntil: string | null | undefined;
  children: React.ReactNode;
}

function fmtCountdown(ms: number): string {
  if (ms <= 0) return "0s";
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m`;
  return `${s}s`;
}

export function EarlyAccessGate({ earlyAccessUntil, children }: Props) {
  const { t } = useI18n();
  const { tier, isResolved, isError } = useMembership();
  const until = useMemo(
    () => (earlyAccessUntil ? new Date(earlyAccessUntil).getTime() : 0),
    [earlyAccessUntil],
  );
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!until || until <= Date.now()) return;
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, [until]);

  // No active window → render children unchanged.
  if (!until || until <= now) return <>{children}</>;

  // Do not turn an unavailable membership read into an upgrade or Free
  // decision while an early-access window is active.
  if (isError || !isResolved || !tier) {
    return (
      <div
        role="status"
        className="rounded-2xl border border-border/60 bg-card/30 p-4 text-sm text-mist"
      >
        {t("membership.statusUnavailableRetry")}
      </div>
    );
  }

  // Their own window, measured back from the public release.
  const opensAt = earlyAccessOpensAt(until, tier);
  const canShop = Number.isFinite(opensAt) && now >= opensAt;
  const isMemberTier = hasPerk(tier, "store.earlyAccess48h");
  const remaining = until - now;

  if (canShop) {
    return (
      <div>
        <div className="mb-3 flex items-center gap-2 rounded-full bg-amber-400/10 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-amber-300 ring-1 ring-amber-400/40">
          <Crown className="h-3 w-3" /> Members shopping now · Public in {fmtCountdown(remaining)}
        </div>
        {children}
      </div>
    );
  }

  // Member whose window has not opened yet: count down to their access, no CTA.
  if (isMemberTier) {
    const opensIn = Number.isFinite(opensAt) ? opensAt - now : remaining;
    return (
      <div className="rounded-2xl border border-amber-400/30 bg-gradient-to-b from-amber-400/10 to-transparent p-4 text-pearl">
        <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-amber-300">
          <Clock className="h-3 w-3" /> {t("membership.earlyAccessMembers")}
        </div>
        <p className="mt-2 text-sm leading-snug text-pearl/85">
          {t("membership.earlyAccessOpensIn", { time: fmtCountdown(opensIn) })}
        </p>
      </div>
    );
  }

  // Non-members → block buy CTA, show upgrade prompt.
  // D-155/156: real MYR price from the same table /membership reads, and a tier
  // anchor so the CTA lands on the correct card.
  const need = requiredTierFor("store.earlyAccess48h");
  const price = MEMBERSHIP_PRICING[need].monthly;
  return (
    <div className="rounded-2xl border border-amber-400/30 bg-gradient-to-b from-amber-400/10 to-transparent p-4 text-pearl">
      <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-amber-300">
        <Clock className="h-3 w-3" /> Members early access
      </div>
      <p className="mt-2 text-sm leading-snug text-pearl/85">
        Members are shopping now. Goes public in{" "}
        <span className="font-mono font-bold text-amber-200">{fmtCountdown(remaining)}</span>.
      </p>
      <Link
        to="/membership"
        hash={need}
        className="mt-3 inline-flex items-center gap-2 rounded-full bg-amber-400 px-4 py-2 text-xs font-bold uppercase tracking-[0.2em] text-onyx hover:bg-amber-300"
      >
        <Crown className="h-3.5 w-3.5" /> {t("gate.unlockEarlyAccess")}
      </Link>
      <p className="mt-1 text-[11px] text-pearl/70">
        {t("gate.pricePerMonth", { amount: price })}
      </p>
    </div>
  );
}

/** Pure helper — true when a non-member should be blocked from buying. */
export function isLockedByEarlyAccess(
  earlyAccessUntil: string | null | undefined,
  tier: import("@/lib/membership-perks").MembershipTier,
): boolean {
  if (!earlyAccessUntil) return false;
  const release = new Date(earlyAccessUntil).getTime();
  if (!Number.isFinite(release) || release <= Date.now()) return false;
  const opensAt = earlyAccessOpensAt(release, tier);
  return !Number.isFinite(opensAt) || Date.now() < opensAt;
}

