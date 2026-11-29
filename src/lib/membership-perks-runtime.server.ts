import { hasPerk, type MembershipTier } from "@/lib/membership-perks";

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export interface MemberBonusMission {
  id: string;
  title: string;
  description: string;
  xpReward: number;
  targetCount: number;
}

const MEMBER_BONUS_MISSIONS: readonly MemberBonusMission[] = [
  {
    id: "member-weekly-brotherhood",
    title: "Brotherhood Captain",
    description: "Check in on time to 2 community sessions this week.",
    xpReward: 75,
    targetCount: 2,
  },
  {
    id: "member-weekly-verified-review",
    title: "Matchday Chronicler",
    description: "Leave an honest post-match review after attending a session.",
    xpReward: 50,
    targetCount: 1,
  },
];

/** Server gate for `host.featured`. */
export function isHostSessionFeatured(tier: MembershipTier, explicitlyFeatured = false): boolean {
  return Boolean(explicitlyFeatured) || hasPerk(tier, "host.featured");
}

/** Server gate for `host.spotlight7d` — returns 7-day spotlight expiry ISO string. */
export function computeSpotlightExpiresAt(tier: MembershipTier, now = new Date()): string | null {
  if (!hasPerk(tier, "host.spotlight7d")) return null;
  return new Date(now.getTime() + SEVEN_DAYS_MS).toISOString();
}

/** Server gate for `host.proTools` (saved host templates & roster export). */
export function assertHostProToolsAccess(tier: MembershipTier): void {
  if (!hasPerk(tier, "host.proTools")) {
    throw new Error("membership_perk_required:host.proTools");
  }
}

/** Server gate for `missions.membersOnly`. */
export function getMemberBonusMissions(tier: MembershipTier): readonly MemberBonusMission[] {
  if (!hasPerk(tier, "missions.membersOnly")) return [];
  return MEMBER_BONUS_MISSIONS;
}

/** Server gate for `voices.all` — free accounts get 2 default voices; members get full catalog. */
export function resolveAllowedCoachVoices<T>(tier: MembershipTier, catalog: readonly T[]): T[] {
  if (hasPerk(tier, "voices.all")) return [...catalog];
  return catalog.slice(0, 2);
}
