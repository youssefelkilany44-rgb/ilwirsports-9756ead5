import { TIER_ORDER, type MembershipTier } from "@/lib/membership-perks";

type ProductTierAccess = "eligible" | "ineligible" | "invalid";

/** The caller must supply the effective tier resolved on the server. */
export function productTierAccess(metadata: unknown, tier: MembershipTier): ProductTierAccess {
  // Existing catalog rows can have no metadata or no restriction at all.
  if (metadata == null) return "eligible";
  if (typeof metadata !== "object" || Array.isArray(metadata)) return "invalid";

  const record = metadata as Record<string, unknown>;
  if (!Object.prototype.hasOwnProperty.call(record, "tier_restriction")) return "eligible";
  const restriction = record.tier_restriction;
  if (restriction === "none") return "eligible";

  let required: MembershipTier;
  switch (restriction) {
    case "plus_only":
      required = "plus";
      break;
    case "pro_only":
      required = "pro";
      break;
    case "elite_only":
      required = "elite";
      break;
    default:
      return "invalid";
  }
  const actualIndex = TIER_ORDER.indexOf(tier);
  if (actualIndex < 0) return "invalid";
  return actualIndex >= TIER_ORDER.indexOf(required) ? "eligible" : "ineligible";
}
