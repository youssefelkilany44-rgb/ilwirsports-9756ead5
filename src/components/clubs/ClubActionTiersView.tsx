import React from "react";
import type { ClubSectionSlot } from "@/lib/club-section-order";

export interface ClubActionTiersViewProps {
  actionTiers: Record<"explore" | "organize" | "manage", ClubSectionSlot[]>;
  renderSection: (slot: ClubSectionSlot) => React.ReactNode;
}

/**
 * T167 / T168 / D04: Groups club section actions into semantic accessibility landmark groups:
 * - role="group" aria-label="Explore"
 * - role="group" aria-label="Organize"
 * - role="group" aria-label="Manage"
 *
 * Screen readers announce the accessible group name when focusing controls within each tier.
 * Direct children retain original space-y-6 styling without redundant intermediate div wrappers.
 */
export function ClubActionTiersView({
  actionTiers,
  renderSection,
}: ClubActionTiersViewProps) {
  return (
    <div className="space-y-6">
      {actionTiers.explore.length > 0 && (
        <div role="group" aria-label="Explore" className="space-y-6">
          {actionTiers.explore.map((slot) => renderSection(slot))}
        </div>
      )}
      {actionTiers.organize.length > 0 && (
        <div role="group" aria-label="Organize" className="space-y-6">
          {actionTiers.organize.map((slot) => renderSection(slot))}
        </div>
      )}
      {actionTiers.manage.length > 0 && (
        <div role="group" aria-label="Manage" className="space-y-6">
          {actionTiers.manage.map((slot) => renderSection(slot))}
        </div>
      )}
    </div>
  );
}
