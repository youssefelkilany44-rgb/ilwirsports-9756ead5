import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

export type PublicFlexPlayerRow = {
  id: string;
  season_id: string;
  user_id: string;
  division_id: string | null;
  rating: number | null;
  rating_deviation: number | null;
  status: string | null;
  joined_at: string;
  club_id: string | null;
  display_name: string | null;
  avatar_url: string | null;
  display_tier: string | null;
  club_name: string | null;
  club_logo_url: string | null;
  club_listing_kind: string | null;
};

const playerArgs = z.object({
  seasonId: z.string().uuid().optional(),
  userId: z.string().uuid().optional(),
  userIds: z.array(z.string().uuid()).max(200).optional(),
});

export const getPublicFlexPlayers = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) => playerArgs.parse(input))
  .handler(async ({ data }): Promise<PublicFlexPlayerRow[]> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: rows, error } = await supabaseAdmin.rpc("list_public_flex_players" as never, {
      _season_id: data.seasonId,
      _user_id: data.userId,
      _user_ids: data.userIds,
    } as never);
    if (error) throw new Error(error.message);
    return (rows ?? []) as PublicFlexPlayerRow[];
  });

export const getPublicFlexRatingHistory = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) => z.object({ userId: z.string().uuid() }).parse(input))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: rows, error } = await supabaseAdmin.rpc(
      "list_public_flex_rating_history" as never,
      { _user_id: data.userId, _limit: 200 } as never,
    );
    if (error) throw new Error(error.message);
    return (rows ?? []) as Array<{ rating_after: number; computed_at: string; season_id: string }>;
  });