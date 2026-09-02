import React from "react";
import type { ClubSectionSlot } from "@/lib/club-section-order";
import { useI18n } from "@/lib/i18n";

export interface ClubActionTiersViewProps {
  actionTiers: Record<"explore" | "organize" | "manage", ClubSectionSlot[]>;
  renderSection: (slot: ClubSectionSlot) => React.ReactNode;
}

/**
 * T167 / T168 / D04 / S-C11f: Groups club section actions into semantic accessibility landmark groups
 * with localized aria-labels across all 7 supported locales (EN, MS, AR, ID, TR, UR, FR):
 * - role="group" aria-label={t("club.tier.explore")}
 * - role="group" aria-label={t("club.tier.organize")}
 * - role="group" aria-label={t("club.tier.manage")}
 *
 * Screen readers announce the localized accessible group name when focusing controls within each tier.
 * Direct children retain original space-y-6 styling without redundant intermediate div wrappers.
 */
export function ClubActionTiersView({
  actionTiers,
  renderSection,
}: ClubActionTiersViewProps) {
  const { t } = useI18n();

  return (
    <div className="space-y-6">
      {actionTiers.explore.length > 0 && (
        <div role="group" aria-label={t("club.tier.explore")} className="space-y-6">
          {actionTiers.explore.map((slot) => renderSection(slot))}
        </div>
      )}
      {actionTiers.organize.length > 0 && (
        <div role="group" aria-label={t("club.tier.organize")} className="space-y-6">
          {actionTiers.organize.map((slot) => renderSection(slot))}
        </div>
      )}
      {actionTiers.manage.length > 0 && (
        <div role="group" aria-label={t("club.tier.manage")} className="space-y-6">
          {actionTiers.manage.map((slot) => renderSection(slot))}
        </div>
      )}
    </div>
  );
}
