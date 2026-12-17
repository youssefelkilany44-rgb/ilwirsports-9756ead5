/**
 * Who a captain may put on a team sheet: accepted friends, or members of a
 * club the captain belongs to. The database trigger
 * `league_team_players_require_connection` is the authority; these helpers
 * mirror it for search results and readable errors. They take the caller's
 * own client, so they see only what that caller may read, and fail closed:
 * an unreadable relationship counts as "not connected".
 */
type Client = { from: (table: string) => any };

/** Of `ids`, the players `userId` is connected to. */
export async function connectedPlayerIds(supabase: Client, userId: string, ids: string[]): Promise<Set<string>> {
  const out = new Set<string>();
  if (ids.length === 0) return out;
  const [sent, received, mine] = await Promise.all([
    supabase.from("friendships").select("addressee_id").eq("requester_id", userId).eq("status", "accepted").in("addressee_id", ids),
    supabase.from("friendships").select("requester_id").eq("addressee_id", userId).eq("status", "accepted").in("requester_id", ids),
    supabase.from("club_members").select("club_id").eq("user_id", userId),
  ]);
  for (const r of (sent.data ?? []) as Array<{ addressee_id: string }>) out.add(r.addressee_id);
  for (const r of (received.data ?? []) as Array<{ requester_id: string }>) out.add(r.requester_id);
  const clubIds = ((mine.data ?? []) as Array<{ club_id: string }>).map((r) => r.club_id);
  if (clubIds.length > 0) {
    const { data: mates } = await supabase.from("club_members").select("user_id").in("club_id", clubIds).in("user_id", ids);
    for (const r of (mates ?? []) as Array<{ user_id: string }>) out.add(r.user_id);
  }
  return out;
}

const SEARCH_IN_LIST_MAX = 300;

/**
 * Every player `userId` is connected to, or null when there are too many to
 * pass as an id list (the caller then filters a wider name search instead).
 */
export async function allConnectedPlayerIds(supabase: Client, userId: string): Promise<string[] | null> {
  const out = new Set<string>();
  const [sent, received, mine] = await Promise.all([
    supabase.from("friendships").select("addressee_id").eq("requester_id", userId).eq("status", "accepted").limit(1000),
    supabase.from("friendships").select("requester_id").eq("addressee_id", userId).eq("status", "accepted").limit(1000),
    supabase.from("club_members").select("club_id").eq("user_id", userId),
  ]);
  for (const r of (sent.data ?? []) as Array<{ addressee_id: string }>) out.add(r.addressee_id);
  for (const r of (received.data ?? []) as Array<{ requester_id: string }>) out.add(r.requester_id);
  const clubIds = ((mine.data ?? []) as Array<{ club_id: string }>).map((r) => r.club_id);
  if (clubIds.length > 0) {
    const { data: mates } = await supabase.from("club_members").select("user_id").in("club_id", clubIds).limit(SEARCH_IN_LIST_MAX + 1);
    for (const r of (mates ?? []) as Array<{ user_id: string }>) out.add(r.user_id);
    if ((mates ?? []).length > SEARCH_IN_LIST_MAX) return null;
  }
  out.delete(userId);
  return out.size > SEARCH_IN_LIST_MAX ? null : [...out];
}

type Candidate = { id: string; display_name: string | null; username: string | null; avatar_url: string | null };

/** Name search limited to the players `userId` may roster. */
export async function searchConnectedPlayers(
  supabase: Client, userId: string, like: string, handleLike: string, limit = 12,
): Promise<Candidate[]> {
  const base = () => supabase.from("profiles").select("id, display_name, username, avatar_url")
    .or(`display_name.ilike.${like},username.ilike.${handleLike}`).neq("id", userId);
  const all = await allConnectedPlayerIds(supabase, userId);
  if (all !== null) {
    if (all.length === 0) return [];
    const { data, error } = await base().in("id", all).limit(limit);
    if (error) throw new Error(error.message);
    return (data ?? []) as Candidate[];
  }
  const { data, error } = await base().limit(200);
  if (error) throw new Error(error.message);
  const found = (data ?? []) as Candidate[];
  const connected = await connectedPlayerIds(supabase, userId, found.map((p) => p.id));
  return found.filter((p) => connected.has(p.id)).slice(0, limit);
}
