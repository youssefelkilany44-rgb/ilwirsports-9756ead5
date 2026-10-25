/**
 * Team wizard draft schema — T127, FR-117 (eight steps).
 *
 * Same permissive pattern as club-wizard.schema.ts. The team wizard opens
 * on season selection (FR-117, FR-119c) and creates through
 * registerForLeagueSeason (FR-118).
 */
import { z } from "zod";

export const teamDraftSchema = z
  .object({
    // Step 1: Select season (FR-119c: if none, honest state)
    season_id: z.string().uuid(),
    // Step 2: Sport and format (read from season's league)
    sport_slug: z.string(),
    format: z.enum(["team", "flex_singles", "flex_doubles"]),
    // Step 3: Name the team
    team_name: z.string().min(2).max(60),
    // Step 4: Confirm club identity
    club_id: z.string().uuid(),
    club_name: z.string(),
    // Step 5: Captain and manager
    captain_name: z.string(),
    manager_name: z.string(),
    // Step 6: Invite players (stored as user IDs)
    player_ids: z.array(z.string().uuid()),
    // Step 7: Fee review (read-only — computed from season + tier)
    // Step 8: Submit
    payment_method: z.enum(["free", "hitpay"]),
    // FR-040 (T031): explicit acceptance of the Code of Conduct on the submit
    // step; the hash of the text in force is sent with the registration.
    conduct_accepted: z.boolean(),
  })
  .partial()
  .passthrough();

export type TeamDraft = z.infer<typeof teamDraftSchema>;
