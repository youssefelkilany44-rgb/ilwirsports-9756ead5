import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { excludeNonXpReasons } from "@/lib/scoring/xp-reasons";

export type BoardType =
  | "xp"
  | "sessions_hosted"
  | "attendance"
  | "mvp"
  | "goals"
  | "assists"
  | "streak"
  | "club"
  // Phase C3.5 — sport-agnostic boards (sport-filterable via scope_type='sport').
  | "top_scorers"
  | "top_assists"
  | "top_run_scorers"
  | "top_wicket_takers";
export type Period = "weekly" | "monthly" | "all_time";
export type ScopeType = "global" | "city" | "sport" | "club";

export type LeaderboardRow = {
  user_id: string;
  rank: number;
  prev_rank: number | null;
  score: number;
  display_name: string | null;
  username: string | null;
  avatar_url: string | null;
  display_tier: string | null;
  is_verified: boolean;
  can_organize: boolean;
  is_self: boolean;
};

export type LeaderboardResult = {
  rows: LeaderboardRow[];
  selfRow: LeaderboardRow | null;
  computedAt: string | null;
  total: number;
};

export type FilterOptions = {
  cities: string[];
  sports: { id: string; name: string }[];
  clubs: { id: string; name: string }[];
  myCity: string | null;
  myPrimarySport: string | null;
  myClubs: { id: string; name: string }[];
};

export type MyRank = {
  board_type: BoardType;
  period: Period;
  scope_type: ScopeType;
  scope_value: string;
  rank: number;
  prev_rank: number | null;
  score: number;
  next_score: number | null; // score of the rank above (rank-1), null if #1 or unknown
};

export type DeenCounter = {
  weekTotal: number;
  monthTotal: number;
  weekStart: string;
};

const LIMIT = 100;

export const getLeaderboard = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (d: { board: BoardType; period: Period; scopeType: ScopeType; scopeValue: string }) => d,
  )
  .handler(async ({ data, context }): Promise<LeaderboardResult> => {
    const { supabase, userId } = context;
    const { board, period, scopeType, scopeValue } = data;
    const effectivePeriod = board === "streak" || board === "club" ? "all_time" : period;

    const { data: rows } = await supabase
      .from("leaderboard_entries")
      .select("user_id, rank, prev_rank, score, computed_at")
      .eq("board_type", board)
      .eq("period", effectivePeriod)
      .eq("scope_type", scopeType)
      .eq("scope_value", scopeValue)
      .order("rank", { ascending: true })
      .limit(LIMIT);

    const list = rows ?? [];
    const userIds = Array.from(new Set(list.map((r) => r.user_id)));

    // self row (may be outside top 100)
    let selfEntry = list.find((r) => r.user_id === userId) ?? null;
    if (!selfEntry) {
      const { data: self } = await supabase
        .from("leaderboard_entries")
        .select("user_id, rank, prev_rank, score, computed_at")
        .eq("board_type", board)
        .eq("period", effectivePeriod)
        .eq("scope_type", scopeType)
        .eq("scope_value", scopeValue)
        .eq("user_id", userId)
        .maybeSingle();
      selfEntry = self ?? null;
      if (selfEntry) userIds.push(userId);
    }

    const { data: profs } = userIds.length
      ? await supabase
          .from("profiles")
          .select(
            "id, display_name, username, avatar_url, is_public, display_tier, is_verified, can_organize",
          )
          .in("id", userIds)
      : { data: [] as any[] };

    const pmap = new Map((profs ?? []).map((p: any) => [p.id, p]));

    const decorate = (r: any): LeaderboardRow => {
      const p = pmap.get(r.user_id);
      const isSelf = r.user_id === userId;
      const visible = isSelf || (p?.is_public ?? true);
      return {
        user_id: r.user_id,
        rank: r.rank,
        prev_rank: r.prev_rank,
        score: Number(r.score),
        display_name: visible ? (p?.display_name ?? "Player") : "Anonymous Player",
        username: visible ? (p?.username ?? null) : null,
        avatar_url: visible ? (p?.avatar_url ?? null) : null,
        display_tier: visible ? (p?.display_tier ?? null) : null,
        is_verified: visible ? !!p?.is_verified : false,
        can_organize: visible ? !!p?.can_organize : false,
        is_self: isSelf,
      };
    };

    const decorated = list.map(decorate);
    const selfRow = selfEntry ? decorate(selfEntry) : null;

    return {
      rows: decorated,
      selfRow,
      computedAt: list[0]?.computed_at ?? selfEntry?.computed_at ?? null,
      total: decorated.length,
    };
  });

export const getFriendsLeaderboard = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (d: { board: BoardType; period: Period; scopeType?: ScopeType; scopeValue?: string }) => d,
  )
  .handler(async ({ data, context }): Promise<LeaderboardResult> => {
    const { supabase, userId } = context;
    const effectivePeriod =
      data.board === "streak" || data.board === "club" ? "all_time" : data.period;
    const scopeType = data.scopeType ?? "global";
    const scopeValue = data.scopeValue ?? "all";

    // Friends = (a) one-way follows the user has made, PLUS
    // (b) accepted mutual friendships in either direction.
    // The previous version only read user_follows, so accepted friends who
    // hadn't also been "followed" never appeared on the Friends board.
    const [{ data: follows }, { data: friendsA }, { data: friendsB }] = await Promise.all([
      supabase.from("user_follows").select("followed_id").eq("follower_id", userId),
      supabase
        .from("friendships")
        .select("addressee_id")
        .eq("requester_id", userId)
        .eq("status", "accepted"),
      supabase
        .from("friendships")
        .select("requester_id")
        .eq("addressee_id", userId)
        .eq("status", "accepted"),
    ]);
    const ids = Array.from(
      new Set([
        userId,
        ...(follows ?? []).map((f: any) => f.followed_id),
        ...(friendsA ?? []).map((f: any) => f.addressee_id),
        ...(friendsB ?? []).map((f: any) => f.requester_id),
      ]),
    );

    const { data: rows } = await supabase
      .from("leaderboard_entries")
      .select("user_id, rank, prev_rank, score, computed_at")
      .eq("board_type", data.board)
      .eq("period", effectivePeriod)
      .eq("scope_type", scopeType)
      .eq("scope_value", scopeValue)
      .in("user_id", ids);

    const list = (rows ?? []).slice().sort((a: any, b: any) => b.score - a.score);

    const { data: profs } = ids.length
      ? await supabase
          .from("profiles")
          .select(
            "id, display_name, username, avatar_url, is_public, display_tier, is_verified, can_organize",
          )
          .in("id", ids)
      : { data: [] as any[] };
    const pmap = new Map((profs ?? []).map((p: any) => [p.id, p]));

    const decorated: LeaderboardRow[] = list.map((r: any, i: number) => {
      const p = pmap.get(r.user_id);
      const isSelf = r.user_id === userId;
      const visible = isSelf || (p?.is_public ?? true);
      return {
        user_id: r.user_id,
        rank: i + 1,
        prev_rank: null,
        score: Number(r.score),
        display_name: visible ? (p?.display_name ?? "Player") : "Anonymous Player",
        username: visible ? (p?.username ?? null) : null,
        avatar_url: visible ? (p?.avatar_url ?? null) : null,
        display_tier: visible ? (p?.display_tier ?? null) : null,
        is_verified: visible ? !!p?.is_verified : false,
        can_organize: visible ? !!p?.can_organize : false,
        is_self: isSelf,
      };
    });

    return {
      rows: decorated,
      selfRow: decorated.find((r) => r.is_self) ?? null,
      computedAt: list[0]?.computed_at ?? null,
      total: decorated.length,
    };
  });

export const getLeaderboardFilterOptions = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<FilterOptions> => {
    const { supabase, userId } = context;

    const [
      { data: cityRows },
      { data: sportRows },
      { data: myProfile },
      { data: myPrefs },
      { data: myMemberships },
    ] = await Promise.all([
      supabase.from("leaderboard_entries").select("scope_value").eq("scope_type", "city"),
      supabase.from("sports").select("id, name").order("name"),
      supabase.from("profiles").select("city").eq("id", userId).maybeSingle(),
      supabase
        .from("user_sport_prefs")
        .select("favorite_sport_ids")
        .eq("user_id", userId)
        .maybeSingle(),
      supabase.from("club_members").select("club_id, clubs(id, name)").eq("user_id", userId),
    ]);

    const cities = Array.from(
      new Set((cityRows ?? []).map((r: any) => r.scope_value).filter(Boolean)),
    ).sort();

    const myClubs = (myMemberships ?? [])
      .map((m: any) => m.clubs)
      .filter(Boolean)
      .map((c: any) => ({ id: c.id, name: c.name }));

    return {
      cities,
      sports: (sportRows ?? []).map((s: any) => ({ id: s.id, name: s.name })),
      clubs: myClubs,
      myCity: myProfile?.city ? String(myProfile.city).toLowerCase().trim() : null,
      myPrimarySport: (myPrefs?.favorite_sport_ids as string[] | null)?.[0] ?? null,
      myClubs,
    };
  });

export const getMyLeaderboardRanks = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<MyRank[]> => {
    const { data } = await context.supabase
      .from("leaderboard_entries")
      .select("board_type, period, scope_type, scope_value, rank, prev_rank, score")
      .eq("user_id", context.userId)
      .eq("scope_type", "global")
      .in("period", ["all_time"])
      .order("rank", { ascending: true });

    const rows = (data ?? []) as Array<Omit<MyRank, "next_score">>;

    // Enrich each row with the score of the player one rank above so the
    // profile can render "X to overtake #N". N+1 query, but bounded by the
    // small number of boards a user appears on (~5).
    const enriched: MyRank[] = await Promise.all(
      rows.map(async (r) => {
        if (r.rank <= 1) return { ...r, next_score: null };
        const { data: above } = await context.supabase
          .from("leaderboard_entries")
          .select("score")
          .eq("board_type", r.board_type)
          .eq("period", r.period)
          .eq("scope_type", r.scope_type)
          .eq("scope_value", r.scope_value)
          .eq("rank", r.rank - 1)
          .maybeSingle();
        return { ...r, next_score: above ? Number(above.score) : null };
      }),
    );
    return enriched;
  });

export const getDeenCommunityCounter = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<DeenCounter> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const now = new Date();
    const weekStart = new Date(now);
    const day = weekStart.getUTCDay();
    const diff = (day + 6) % 7; // Monday start
    weekStart.setUTCDate(weekStart.getUTCDate() - diff);
    weekStart.setUTCHours(0, 0, 0, 0);
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

    const [{ count: weekCount }, { count: monthCount }] = await Promise.all([
      supabaseAdmin
        .from("prayer_logs")
        .select("id", { count: "exact", head: true })
        .gte("prayed_at", weekStart.toISOString()),
      supabaseAdmin
        .from("prayer_logs")
        .select("id", { count: "exact", head: true })
        .gte("prayed_at", monthStart.toISOString()),
    ]);

    return {
      weekTotal: weekCount ?? 0,
      monthTotal: monthCount ?? 0,
      weekStart: weekStart.toISOString(),
    };
  });

// Top Movers — biggest rank improvements on the weekly XP global board.
export type TopMover = {
  user_id: string;
  rank: number;
  prev_rank: number;
  delta: number;
  score: number;
  display_name: string | null;
  avatar_url: string | null;
  display_tier: string | null;
  is_verified: boolean;
};

export const getTopMovers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<TopMover[]> => {
    const { supabase } = context;
    let { data: rows } = await supabase
      .from("leaderboard_entries")
      .select("user_id, rank, prev_rank, score")
      .eq("board_type", "xp")
      .eq("period", "weekly")
      .eq("scope_type", "global")
      .eq("scope_value", "all")
      .not("prev_rank", "is", null)
      .limit(200);
    if (!rows || rows.length === 0) {
      const fb = await supabase
        .from("leaderboard_entries")
        .select("user_id, rank, prev_rank, score")
        .eq("board_type", "xp")
        .eq("period", "all_time")
        .eq("scope_type", "global")
        .eq("scope_value", "all")
        .not("prev_rank", "is", null)
        .limit(200);
      rows = fb.data ?? [];
    }
    const movers = (rows ?? [])
      .map((r: any) => ({
        user_id: r.user_id as string,
        rank: r.rank as number,
        prev_rank: r.prev_rank as number,
        score: Number(r.score),
        delta: (r.prev_rank as number) - (r.rank as number),
      }))
      .filter((m) => m.delta > 0)
      .sort((a, b) => b.delta - a.delta)
      .slice(0, 8);
    if (movers.length === 0) return [];
    const ids = movers.map((m) => m.user_id);
    const { data: profs } = await supabase
      .from("profiles")
      .select("id, display_name, avatar_url, is_public, display_tier, is_verified")
      .in("id", ids);
    const pmap = new Map((profs ?? []).map((p: any) => [p.id, p]));
    return movers.map((m) => {
      const p = pmap.get(m.user_id);
      const visible = p?.is_public ?? true;
      return {
        ...m,
        display_name: visible ? (p?.display_name ?? "Player") : "Anonymous",
        avatar_url: visible ? (p?.avatar_url ?? null) : null,
        display_tier: visible ? (p?.display_tier ?? null) : null,
        is_verified: visible ? !!p?.is_verified : false,
      };
    });
  });

// Club XP standings — live aggregate from xp_events for club members.
export type ClubStanding = {
  user_id: string;
  total_xp: number;
  rank: number;
  display_name: string | null;
  avatar_url: string | null;
  display_tier: string | null;
  is_self: boolean;
};

export const getClubXpStandings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { clubId: string }) => d)
  .handler(async ({ data, context }): Promise<ClubStanding[]> => {
    const { supabase, userId } = context;
    const { data: members } = await supabase
      .from("club_members")
      .select("user_id")
      .eq("club_id", data.clubId);
    const ids = (members ?? []).map((m: any) => m.user_id);
    if (ids.length === 0) return [];
    const { data: events } = await excludeNonXpReasons(
      supabase.from("xp_events").select("user_id, amount"),
    ).in("user_id", ids);
    const totals = new Map<string, number>();
    for (const id of ids) totals.set(id, 0);
    for (const e of (events ?? []) as any[]) {
      totals.set(e.user_id, (totals.get(e.user_id) ?? 0) + Number(e.amount ?? 0));
    }
    const { data: profs } = await supabase
      .from("profiles")
      .select("id, display_name, avatar_url, is_public, display_tier")
      .in("id", ids);
    const pmap = new Map((profs ?? []).map((p: any) => [p.id, p]));
    return [...totals.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 50)
      .map(([uid, total], i) => {
        const p = pmap.get(uid);
        const isSelf = uid === userId;
        const visible = isSelf || (p?.is_public ?? true);
        return {
          user_id: uid,
          total_xp: total,
          rank: i + 1,
          display_name: visible ? (p?.display_name ?? "Player") : "Anonymous",
          avatar_url: visible ? (p?.avatar_url ?? null) : null,
          display_tier: visible ? (p?.display_tier ?? null) : null,
          is_self: isSelf,
        };
      });
  });
