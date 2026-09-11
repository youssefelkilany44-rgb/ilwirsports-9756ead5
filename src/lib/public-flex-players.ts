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

type PublicFlexPlayerArgs = {
  _season_id?: string;
  _user_id?: string;
  _user_ids?: string[];
};

type PublicFlexPlayerRpcClient = {
  rpc: (
    name: "list_public_flex_players",
    args: PublicFlexPlayerArgs,
  ) => PromiseLike<{
    data: PublicFlexPlayerRow[] | null;
    error: { message: string } | null;
  }>;
};

export async function listPublicFlexPlayers(
  client: unknown,
  args: PublicFlexPlayerArgs,
): Promise<PublicFlexPlayerRow[]> {
  const { data, error } = await (client as PublicFlexPlayerRpcClient).rpc(
    "list_public_flex_players",
    args,
  );
  if (error) throw new Error(error.message);
  return data ?? [];
}

type PublicFlexHistoryRpcClient = {
  rpc: (
    name: "list_public_flex_rating_history",
    args: { _user_id: string; _limit: number },
  ) => PromiseLike<{
    data: Array<{ rating_after: number; computed_at: string; season_id: string }> | null;
    error: { message: string } | null;
  }>;
};

export async function listPublicFlexRatingHistory(client: unknown, userId: string) {
  const { data, error } = await (client as PublicFlexHistoryRpcClient).rpc(
    "list_public_flex_rating_history",
    { _user_id: userId, _limit: 200 },
  );
  if (error) throw new Error(error.message);
  return data ?? [];
}