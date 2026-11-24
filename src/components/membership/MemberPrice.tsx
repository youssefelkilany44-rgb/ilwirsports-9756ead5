/**
 * <MemberPrice /> — surfaces the member price for the current user.
 *
 * - Pro / Elite members: shows their effective price (5% / 10% off) as the
 *   primary number with the regular price struck through.
 * - Free / Plus users: shows the regular price with a small teaser
 *   "ILWIR Pro price RM X · upgrade" → /membership.
 *
 * The server-side `calculateCommerceQuote()` engine is the source of truth;
 * this component just mirrors its member math for display.
 */
import { Link } from "@tanstack/react-router";
import { Crown } from "lucide-react";
import { useMembership } from "@/hooks/use-membership";
import {
  applyMemberPrice,
  formatPriceCents,
  memberDiscountPct,
  teaserTierFor,
} from "@/lib/store-pricing";
import { TIER_LABEL } from "@/lib/membership-perks";

interface Props {
  priceCents: number;
  currency?: string;
  /** Compact variant for product cards (no teaser line). */
  compact?: boolean;
  className?: string;
  /** Explicit zero-price merchandising label; never changes price math. */
  freeLabel?: string;
}

export function MemberPrice({ priceCents, currency = "MYR", compact, className, freeLabel }: Props) {
  const { tier, isResolved } = useMembership();

  // A missing membership read is not evidence of the Free tier. Show only
  // the authoritative regular price until the current-user read resolves.
  if (priceCents === 0 || !isResolved || !tier) {
    return (
      <div className={className}>
        <span
          className={`font-display font-bold uppercase text-gold ${compact ? "text-[12px] tracking-[0.1em]" : "text-[13px] tracking-[0.18em]"}`}
        >
          {priceCents === 0 && freeLabel ? freeLabel : formatPriceCents(priceCents, currency)}
        </span>
      </div>
    );
  }

  const pct = memberDiscountPct(tier);
  const memberCents = applyMemberPrice(priceCents, tier);

  if (pct > 0 && memberCents < priceCents) {
    return (
      <div className={className}>
        {/* Compact = product-card context (~54–80px text zone beside the
            quick-add button at 320–375px). Wrap-safe and tighter tracking so
            the price never slides under the button or clips at the card
            edge; digits are never truncated. */}
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span
            className={`font-display font-bold uppercase text-gold ${compact ? "text-[12px] tracking-[0.1em]" : "text-[13px] tracking-[0.18em]"}`}
          >
            {formatPriceCents(memberCents, currency)}
          </span>
          <span className="text-[11px] text-mist line-through">
            {formatPriceCents(priceCents, currency)}
          </span>
        </div>
        {!compact && (
          <p className="mt-0.5 inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-amber-300">
            <Crown className="h-3 w-3" /> {TIER_LABEL[tier]} member price
          </p>
        )}
      </div>
    );
  }

  // Non-discount tiers → show regular price + teaser
  const teaseTier = teaserTierFor(tier);
  const teaseCents = applyMemberPrice(priceCents, teaseTier);
  return (
    <div className={className}>
      <span
        className={`font-display font-bold uppercase text-gold ${compact ? "text-[12px] tracking-[0.1em]" : "text-[13px] tracking-[0.18em]"}`}
      >
        {formatPriceCents(priceCents, currency)}
      </span>
      {!compact && (
        <Link
          to="/membership"
          className="mt-0.5 block text-[10px] font-medium text-mist hover:text-amber-300"
        >
          <Crown className="mr-1 inline h-3 w-3 text-amber-300" />
          {TIER_LABEL[teaseTier]} price {formatPriceCents(teaseCents, currency)} · upgrade
        </Link>
      )}
    </div>
  );
}
