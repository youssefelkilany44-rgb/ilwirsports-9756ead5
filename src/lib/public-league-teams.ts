export type PublicLeagueTeamRow = {
  id: string;
  season_id: string;
  name: string;
  club_id: string | null;
  captain_user_id: string;
  status: string;
  featured: boolean;
  created_at: string;
  captain_display_name: string | null;
  captain_avatar_url: string | null;
  captain_display_tier: string | null;
};

export type PublicLeagueTeam = PublicLeagueTeamRow & {
  captain: {
    display_name: string | null;
    avatar_url: string | null;
    display_tier: string | null;
  };
};

type PublicLeagueTeamArgs = {
  _season_id?: string;
  _team_ids?: string[];
};

type PublicLeagueTeamRpcClient = {
  rpc: (
    name: "list_public_league_teams",
    args: PublicLeagueTeamArgs,
  ) => PromiseLike<{
    data: PublicLeagueTeamRow[] | null;
    error: { message: string } | null;
  }>;
};

export async function listPublicLeagueTeams(
  client: unknown,
  args: PublicLeagueTeamArgs,
): Promise<PublicLeagueTeamRow[]> {
  const { data, error } = await (client as PublicLeagueTeamRpcClient).rpc(
    "list_public_league_teams",
    args,
  );
  if (error) throw new Error(error.message);
  return data ?? [];
}

export function withCaptain(team: PublicLeagueTeamRow): PublicLeagueTeam {
  return {
    ...team,
    captain: {
      display_name: team.captain_display_name,
      avatar_url: team.captain_avatar_url,
      display_tier: team.captain_display_tier,
    },
  };
}
