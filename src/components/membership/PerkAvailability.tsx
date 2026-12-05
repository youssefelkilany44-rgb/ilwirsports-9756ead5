/**
 * 021 T049 / FR-031 — the one availability-aware perk renderer for every membership surface.
 *
 * A perk listed in UNBUILT_PERKS has no real entry point yet: it reads "Coming soon" and never offers a link, even
 * when the caller passes a route. A built perk with a route offers "Open"; a built perk without one renders nothing.
 * "Coming soon" is the single wording (owner decision 2026-10-19), replacing the earlier "On the roadmap" chip.
 */
import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { isPerkUnbuilt, type PerkKey } from "@/lib/membership-perks";
import { useI18n } from "@/lib/i18n";

const BADGE_CLASS =
  "rounded-full border border-mist/40 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-mist";

export function PerkComingSoonBadge({ className }: { className?: string }) {
  const { t } = useI18n();
  return (
    <span data-testid="perk-coming-soon" className={className ?? BADGE_CLASS}>
      {t("membership.perk.comingSoon")}
    </span>
  );
}

export function PerkAvailability({ perk, to }: { perk: PerkKey; to?: string | null }) {
  const { t } = useI18n();
  if (isPerkUnbuilt(perk)) return <PerkComingSoonBadge />;
  if (!to) return null;
  return (
    <Link
      to={to as never}
      className="flex items-center gap-1 rounded-full border border-gold/40 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-gold hover:bg-gold/10"
    >
      {t("membership.perk.open")} <ArrowRight className="h-3 w-3" />
    </Link>
  );
}
