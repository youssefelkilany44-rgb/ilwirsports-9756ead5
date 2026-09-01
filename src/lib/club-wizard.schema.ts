/**
 * Club wizard draft schema — T123, FR-110 (eleven steps).
 *
 * The schema is deliberately permissive (.partial()) because useWizardDraft
 * gates next() on schema validity across ALL collected data, and the wizard
 * must navigate freely between steps. Per-step validation lives in
 * WizardStep.validate, not here.
 *
 * Fields map to the eleven FR-110 steps. Only a subset maps to the current
 * createClub server fn; the rest persist in the draft for future backend
 * support. The submit path extracts only what createClub accepts.
 */
import { z } from "zod";

export const clubDraftSchema = z
  .object({
    // Step 1: Purpose
    purpose: z.enum(["community", "competitive", "training", "team_club"]),
    // Step 2: Identity
    name: z.string().min(2).max(60),
    slug: z.string().max(40),
    logo_url: z.string().url().nullable(),
    banner_url: z.string().url().nullable(),
    description: z.string().max(1000),
    // Step 3: Sport
    sport_id: z.string().uuid().nullable(),
    // Step 4: Location
    region: z.string().max(80),
    country: z.string().max(80),
    city: z.string().max(80),
    // Step 5: Visibility
    visibility: z.enum(["public", "private", "invite_only", "approval"]),
    // Step 6: Leadership (owner is auto; others are future)
    // Step 7: Activities (future)
    // Step 8: Community (future)
    whatsapp_link: z.string().max(200),
    // Step 9: Competition connections (future)
    // Step 10: Paid products (future)
    is_paid: z.boolean(),
  })
  .partial()
  .passthrough();

export type ClubDraft = z.infer<typeof clubDraftSchema>;

/**
 * Extracts only the fields createClub currently accepts.
 * Everything else stays in the draft for when the backend catches up.
 */
export function extractCreateClubPayload(draft: ClubDraft) {
  return {
    name: (draft.name ?? "").trim(),
    slug: draft.slug || autoSlug(draft.name ?? ""),
    sport_id: draft.sport_id ?? null,
    description: draft.description?.trim() || undefined,
    region: draft.region?.trim() || undefined,
    logo_url: draft.logo_url ?? undefined,
    banner_url: draft.banner_url ?? undefined,
  };
}

export function autoSlug(v: string): string {
  return v
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}
