/**
 * club-section-order — the ONE canonical section order (contract C1, FR-016).
 *
 * FR-016 wrote the owner's seventeen-slot order into the spec on 2026-09-01.
 * Three independent hardcoded orders lived in `clubs.$clubId.tsx` before this
 * module existed — this module is the single ordered definition every branch
 * now renders from, so no two viewers can ever be shown different orders
 * (FR-151, FR-158).
 *
 * Relationship to `club-sections.ts` (which stays authoritative for state):
 * this module decides *which slot and where*; `club-sections.ts` decides *what
 * state the slot is in* from a `{ data, error }` result. Neither replaces the
 * other. Deliberately exports `ClubSectionDef` — `ClubSection` is already
 * taken by club-sections.ts:124 and a second taxonomy with that name is the
 * collision the tasks file warns about.
 */
import type { Authority } from "@/lib/club-authority";

/** Who may see the slot at all (data-model, Part 1 — Pure models). */
export type SectionMinAuthority = "public" | "member" | "admin" | "owner";

/** Whether a real data source exists for the slot today (FR-017). */
export type SectionSource = "live" | "unshipped";

/** The three action tiers for grouping club controls and sections (D04). */
export type ClubActionGroup = "explore" | "organize" | "manage";

/** The ordered definition of one canonical slot (FR-016a). */
export interface ClubSectionDef {
  /** Stable key, e.g. `identity`, `next_session`. */
  id: string;
  /** Canonical position, 1..17. Immutable across viewers (FR-016c). */
  position: number;
  /** i18n key — never a literal (FR-156). */
  titleKey: string;
  /** Minimum authority to see the slot; below it the slot is `hidden`. */
  minAuthority: SectionMinAuthority;
  /** Whether a data source exists today — data, declared once (FR-017). */
  source: SectionSource;
  /** Action tier for visual, semantic, and accessibility grouping (D04). */
  group: ClubActionGroup;
}

/** The seventeen canonical sections, in the owner's order (FR-016). */
export const CLUB_SECTIONS: readonly ClubSectionDef[] = [
  { id: "identity", position: 1, titleKey: "club.section.identity", minAuthority: "public", source: "live", group: "explore" },
  { id: "primary_action", position: 2, titleKey: "club.section.primary_action", minAuthority: "public", source: "live", group: "manage" },
  { id: "sport_location", position: 3, titleKey: "club.section.sport_location", minAuthority: "public", source: "live", group: "explore" },
  { id: "summary_stats", position: 4, titleKey: "club.section.summary_stats", minAuthority: "public", source: "live", group: "explore" },
  { id: "next_session", position: 5, titleKey: "club.section.next_session", minAuthority: "public", source: "live", group: "explore" },
  { id: "teams", position: 6, titleKey: "club.section.teams", minAuthority: "public", source: "live", group: "organize" },
  { id: "leagues", position: 7, titleKey: "club.section.leagues", minAuthority: "public", source: "live", group: "organize" },
  { id: "tournaments", position: 8, titleKey: "club.section.tournaments", minAuthority: "public", source: "live", group: "organize" },
  { id: "upcoming_sessions", position: 9, titleKey: "club.section.upcoming_sessions", minAuthority: "public", source: "live", group: "explore" },
  { id: "announcements", position: 10, titleKey: "club.section.announcements", minAuthority: "public", source: "live", group: "organize" },
  { id: "club_chat", position: 11, titleKey: "club.section.club_chat", minAuthority: "member", source: "unshipped", group: "organize" },
  { id: "crew_leadership", position: 12, titleKey: "club.section.crew_leadership", minAuthority: "public", source: "live", group: "manage" },
  { id: "roster", position: 13, titleKey: "club.section.roster", minAuthority: "public", source: "live", group: "manage" },
  { id: "rankings", position: 14, titleKey: "club.section.rankings", minAuthority: "public", source: "live", group: "explore" },
  { id: "history_achievements", position: 15, titleKey: "club.section.history_achievements", minAuthority: "public", source: "unshipped", group: "explore" },
  { id: "social", position: 16, titleKey: "club.section.social", minAuthority: "public", source: "live", group: "explore" },
  { id: "about_membership", position: 17, titleKey: "club.section.about_membership", minAuthority: "public", source: "unshipped", group: "explore" },
] as const;

/**
 * Returns the action tier ("explore" | "organize" | "manage") for a section id (D04).
 */
export function getActionGroup(sectionId: string): ClubActionGroup {
  const found = CLUB_SECTIONS.find((s) => s.id === sectionId);
  return found?.group ?? "explore";
}

/**
 * Partitions a list of club section slots into explore, organize, and manage buckets (D04).
 * For visitors and general public, administrative manage controls are omitted from the manage tier.
 */
export function groupSectionsByActionTier(
  slots: ClubSectionSlot[],
  authority?: Authority,
): {
  explore: ClubSectionSlot[];
  organize: ClubSectionSlot[];
  manage: ClubSectionSlot[];
} {
  const explore: ClubSectionSlot[] = [];
  const organize: ClubSectionSlot[] = [];
  const manage: ClubSectionSlot[] = [];

  const isAdminOrOwner = authority === "owner" || authority === "admin";

  for (const slot of slots) {
    const grp = slot.section.group ?? getActionGroup(slot.section.id);
    if (grp === "manage") {
      if (isAdminOrOwner) {
        manage.push(slot);
      } else {
        // Non-admins see public information (e.g. crew roster) under explore
        explore.push(slot);
      }
    } else if (grp === "organize") {
      organize.push(slot);
    } else {
      explore.push(slot);
    }
  }

  return { explore, organize, manage };
}

/**
 * One rendered slot: the definition plus the state composed from
 * `club-sections.ts`. `hidden` is a STATE, not an omission — the slot stays
 * in the array at its canonical position (FR-016b, FR-016c), which is what
 * makes the relative order between two viewers un-driftable.
 */
export interface ClubSectionSlot {
  section: ClubSectionDef;
  state: "loading" | "ready" | "empty" | "unavailable" | "hidden";
  reason: "unshipped" | "failed" | "restricted" | null;
}

/** What the caller knows about the club beyond the viewer's authority. */
export interface VisibleSectionsInput {
  authority: Authority;
  /** Whether the club itself currently renders (false = club-level failure). */
  detail: boolean;
  /** Per-slot loading flags, e.g. `{ social: true }` while socials resolve. */
  flags?: Record<string, boolean>;
}

/**
 * The authority ladder, used only to compare against `minAuthority`. The
 * authority value itself always comes from `club-authority.ts` — this module
 * never re-derives it (Principle VIII).
 */
const AUTHORITY_RANK: Record<SectionMinAuthority | Authority, number> = {
  indeterminate: 0,
  visitor: 1,
  public: 1,
  member: 2,
  admin: 3,
  owner: 4,
};

/**
 * Which slots render for this viewer, in canonical order — always exactly
 * `CLUB_SECTIONS.length` slots, for every caller and every state (FR-016b).
 *
 * Pure: no I/O, no clock, no randomness. A slot below the viewer's authority
 * (e.g. club chat for a visitor) is `hidden`, never dropped; a slot whose
 * club-level detail failed is also `hidden` rather than rendered from
 * fabricated data (Principle V).
 */
export function visibleSections({
  authority,
  detail,
  flags = {},
}: VisibleSectionsInput): ClubSectionSlot[] {
  const viewerRank = AUTHORITY_RANK[authority];
  return CLUB_SECTIONS.map((section) => {
    // A viewer below the slot's minimum authority sees the slot's PLACE held
    // (hidden), so the remaining sections keep canonical order (FR-016c).
    if (viewerRank < AUTHORITY_RANK[section.minAuthority]) {
      return { section, state: "hidden", reason: null } as const;
    }
    // Without the club itself there is nothing honest to put in any slot.
    if (!detail) {
      return { section, state: "hidden", reason: null } as const;
    }
    // Loading wins over everything else the caller knows about the slot.
    if (flags[section.id]) {
      return { section, state: "loading", reason: null } as const;
    }
    // The live/unshipped split is DATA declared at the definition (FR-017),
    // not a guess made at render time.
    if (section.source === "unshipped") {
      return { section, state: "unavailable", reason: "unshipped" } as const;
    }
    return { section, state: "ready", reason: null } as const;
  });
}
