/**
 * Normalizers + zod schemas for venue display metadata.
 *
 * Server payloads carry `venue_badge` and `venue_social` as optional, loosely
 * typed fields. Surfaces (session cards, picker, details) all feed
 * <VenueBadgeChip /> and <VenueSocialProof /> through these normalizers so a
 * malformed payload never crashes the UI — invalid values collapse to `null`
 * and components render their documented empty-state fallback.
 */
import { z } from "zod";
import type { VenueBadgeKind } from "./venues-utils";
import type { VenueSocial } from "@/components/sessions/VenueSocialProof";

const BADGE_KINDS = ["trending", "popular", "featured", "community", "host", "verified"] as const;

const BadgeKindSchema = z
  .union([z.enum(BADGE_KINDS), z.null(), z.undefined()])
  .transform((v) => (v ?? null) as VenueBadgeKind);

const SocialSchema = z
  .object({
    session_count: z.coerce.number().int().nonnegative().nullish(),
    favorite_count: z.coerce.number().int().nonnegative().nullish(),
    recent_session_count: z.coerce.number().int().nonnegative().nullish(),
  })
  .partial()
  .nullable();

export function normalizeVenueBadge(value: unknown): VenueBadgeKind {
  const r = BadgeKindSchema.safeParse(value);
  return r.success ? r.data : null;
}

export function normalizeVenueSocial(value: unknown): VenueSocial {
  if (value == null) return null;
  const r = SocialSchema.safeParse(value);
  if (!r.success || !r.data) return null;
  const s = r.data;
  const session_count = Number(s.session_count ?? 0);
  const favorite_count = Number(s.favorite_count ?? 0);
  const recent_session_count = Number(s.recent_session_count ?? 0);
  if (session_count + favorite_count + recent_session_count <= 0) return null;
  return { session_count, favorite_count, recent_session_count };
}

export type NormalizedVenueMeta = {
  badge: VenueBadgeKind;
  social: VenueSocial;
};

export function normalizeVenueMeta(input: {
  venue_badge?: unknown;
  venue_social?: unknown;
}): NormalizedVenueMeta {
  return {
    badge: normalizeVenueBadge(input.venue_badge),
    social: normalizeVenueSocial(input.venue_social),
  };
}

/**
 * Client-side venue city resolver.
 *
 * `sessions.venue_city` no longer exists as a column; the canonical city
 * lives on `venues.city` (joined) or must be inferred from the address.
 * This returns a display string plus a `source` marker so surfaces can
 * badge fallbacks ("From address" / "Venue name") instead of silently
 * showing an inferred value.
 */
export type VenueCityResolved = {
  city: string | null;
  source: "city" | "address" | "name" | "none";
};

export function resolveVenueCity(input: {
  venue_city?: string | null;
  venues?: { city?: string | null } | null;
  venue_address?: string | null;
  venue_name?: string | null;
}): VenueCityResolved {
  const direct = (input.venues?.city ?? input.venue_city ?? "").toString().trim();
  if (direct) return { city: direct, source: "city" };
  const addr = (input.venue_address ?? "").toString();
  if (addr.includes(",")) {
    const parts = addr.split(",").map((s) => s.trim()).filter(Boolean);
    const guess = parts.length >= 2 ? parts[parts.length - 2] : parts[0];
    if (guess) return { city: guess, source: "address" };
  }
  const name = (input.venue_name ?? "").toString().trim();
  if (name) return { city: name, source: "name" };
  return { city: null, source: "none" };
}
