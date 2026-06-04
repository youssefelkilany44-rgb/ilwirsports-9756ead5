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
