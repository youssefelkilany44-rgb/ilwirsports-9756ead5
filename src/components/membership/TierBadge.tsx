/**
 * MEM-6 — Tier badge chip. Use anywhere we surface another user's tier.
 * Free renders nothing (no shame). For the current user, omit `tier` and it
 * reads from useMembership().
 */
import { Link } from "@tanstack/react-router";
import { TIER_LABEL, type MembershipTier } from "@/lib/membership-perks";
import { useMembership } from "@/hooks/use-membership";

const TIER_STYLE: Record<MembershipTier, string> = {
  free: "",
  plus: "bg-gradient-to-br from-amber-300/20 to-amber-500/10 text-amber-200 border-amber-400/40",
  pro: "bg-gradient-to-br from-cyan-300/20 to-fuchsia-400/10 text-cyan-100 border-cyan-300/40",
  elite:
    "bg-gradient-to-br from-emerald-300/25 to-amber-400/15 text-emerald-50 border-emerald-300/50",
};

export function TierBadge({
  tier,
  size = "sm",
  asLink = true,
  className = "",
}: {
  /** Other user's tier. Omit to render the current user's tier. */
  tier?: MembershipTier;
  size?: "xs" | "sm" | "md";
  asLink?: boolean;
  className?: string;
}) {
  const me = useMembership();
  // An explicit tier is a display-only value for another user. Without one,
  // render the current user's badge only after the membership read succeeds.
  const effective: MembershipTier | null = tier ?? (me.isResolved ? me.tier : null);
  if (!effective || effective === "free") return null;

  const sz =
    size === "xs"
      ? "px-1.5 py-[1px] text-[8px] tracking-[0.18em]"
      : size === "md"
        ? "px-2.5 py-1 text-[11px] tracking-[0.2em]"
        : "px-2 py-0.5 text-[9px] tracking-[0.2em]";

  const inner = (
    <span
      className={`inline-flex select-none items-center gap-1 rounded-full border font-bold uppercase ${TIER_STYLE[effective]} ${sz} ${className}`}
      aria-label={`${TIER_LABEL[effective]} member`}
    >
      {TIER_LABEL[effective]}
    </span>
  );

  if (!asLink || tier) return inner;
  return (
    <Link to={"/membership" as never} className="inline-block">
      {inner}
    </Link>
  );
}
