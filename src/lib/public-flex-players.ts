import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { resolveActiveMembershipTier } from "@/lib/membership.functions";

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

export type PublicFlexDivisionRow = {
  id: string;
  code: string;
  name: string;
  sort: number;
  min_rating: number | null;
  max_rating: number | null;
};

/** Shared reader used by the public server function and its visibility regression. */
export async function readPublicFlexDivisions(
  supabaseAdmin: any,
  leagueId: string,
): Promise<PublicFlexDivisionRow[]> {
  const { data: league, error: leagueError } = await supabaseAdmin
    .from("leagues")
    .select("id, status, review_status, format, is_hidden")
    .eq("id", leagueId)
    .maybeSingle();
  if (leagueError) throw new Error("Could not load competition divisions.");
  if (
    !league ||
    league.status === "draft" ||
    league.status === "archived" ||
    league.is_hidden === true ||
    league.review_status !== "approved"
  ) return [];
  if (league.format !== "flex_singles" && league.format !== "flex_doubles") return [];
  const { data: rows, error } = await supabaseAdmin
    .from("league_divisions")
    .select("id, code, name, sort, min_rating, max_rating")
    .eq("league_id", leagueId)
    .order("sort", { ascending: true });
  if (error) throw new Error("Could not load competition divisions.");
  return (rows ?? []) as PublicFlexDivisionRow[];
}

const playerArgs = z.object({
  seasonId: z.string().uuid().optional(),
  userId: z.string().uuid().optional(),
  userIds: z.array(z.string().uuid()).max(200).optional(),
});

export const getPublicFlexPlayers = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) => playerArgs.parse(input))
  .handler(async ({ data }): Promise<PublicFlexPlayerRow[]> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: rows, error } = await supabaseAdmin.rpc(
      "list_public_flex_players" as never,
      {
        _season_id: data.seasonId,
        _user_id: data.userId,
        _user_ids: data.userIds,
      } as never,
    );
    if (error) throw new Error(error.message);
    return (rows ?? []) as PublicFlexPlayerRow[];
  });

export const getPublicFlexRatingHistory = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ userId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const membership = await resolveActiveMembershipTier(supabase, userId);
    if (!membership.ok) {
      throw new Error(
        `Membership resolution failed (${membership.reason}): cannot verify access to flex rating history`,
      );
    }
    if (membership.tier !== "pro" && membership.tier !== "elite") {
      throw new Error("Upgrade required: flex rating history needs Pro or Elite");
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: rows, error } = await supabaseAdmin.rpc(
      "list_public_flex_rating_history" as never,
      { _user_id: data.userId, _limit: 200 } as never,
    );
    if (error) throw new Error(error.message);
    return (rows ?? []) as Array<{ rating_after: number; computed_at: string; season_id: string }>;
  });

/**
 * Count-only companion for Free/visitor profiles. It deliberately reuses the
 * same public, approved-season projection and never returns rating points.
 * The 200-row ceiling is an honest bounded count for the teaser copy.
 */
export const getPublicFlexRatingHistoryCount = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) => z.object({ userId: z.string().uuid() }).parse(input))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const limit = 200;
    const { data: rows, error } = await supabaseAdmin.rpc(
      "list_public_flex_rating_history" as never,
      { _user_id: data.userId, _limit: limit } as never,
    );
    if (error) throw new Error(error.message);
    const publicRows = (rows ?? []) as unknown[];
    const count = publicRows.length;
    return { count, capped: count >= limit };
  });

export const getPublicFlexDivisions = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) => z.object({ leagueId: z.string().uuid() }).parse(input))
  .handler(async ({ data }): Promise<PublicFlexDivisionRow[]> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    return readPublicFlexDivisions(supabaseAdmin, data.leagueId);
  });
