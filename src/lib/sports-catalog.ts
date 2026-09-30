import { z } from "zod";
import { ALLOWED_SPORTS } from "@/lib/allowed-sports";

export const publicSportsSchema = z.array(z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  slug: z.string().min(1),
}));
export type PublicSport = z.infer<typeof publicSportsSchema>[number];

export function parsePublicSports(value: unknown): PublicSport[] {
  const result = publicSportsSchema.safeParse(value);
  if (!result.success) throw new Error("Sports are unavailable. Please try again.");
  return result.data;
}

// Canonical DB names are not localized. View filters are projections of this same all-sports data.
export const SPORTS_CATALOG_KEY = ["sports-catalog", "v1", "canonical", "all"] as const;
// The catalogue is admin-edited and rarely changes; explicit invalidation covers edits.
export const SPORTS_CATALOG_STALE_MS = 30 * 60_000;
const allowed = new Set<string>(ALLOWED_SPORTS);
export const selectAllowedSports = (sports: PublicSport[]) => sports.filter((sport) => allowed.has(sport.name));
