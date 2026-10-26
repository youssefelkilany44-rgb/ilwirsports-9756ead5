/**
 * Spec 024 US4 (T033, FR-014, FR-015, FR-038): reads the rows the leaders boards count. The counting
 * rules are in leaders.ts (pure); this file only fetches. league_match_events and league_mvp_votes are
 * readable by signed-in users only, so a signed-out visitor gets no rows and the caller shows a
 * sign-in state instead of an empty board.
 */
import { supabase } from "@/integrations/supabase/client";
import {
  decideMatchMvp,
  type LeaderEvent,
  type MatchMvpResult,
  type MvpVote,
} from "@/lib/leagues/leaders";

type Result<T> = { data: T | null; error: { message: string } | null };

interface Chain extends PromiseLike<Result<unknown>> {
  select(columns: string): Chain;
  eq(column: string, value: unknown): Chain;
  in(column: string, values: unknown[]): Chain;
}

interface LooseClient {
  from(table: string): Chain;
}

const db = supabase as unknown as LooseClient;

export interface LeaderData {
  signedIn: boolean;
  events: LeaderEvent[];
  mvpResults: MatchMvpResult[];
}

async function seasonFixtures(seasonId: string) {
  const res = (await db
    .from("league_fixtures")
    .select("id, status, sheet_status")
    .eq("season_id", seasonId)) as Result<
    Array<{ id: string; status: string; sheet_status: string | null }>
  >;
  if (res.error) throw new Error(res.error.message);
  return res.data ?? [];
}

async function displayNames(userIds: string[]): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  if (userIds.length === 0) return names;
  const res = (await db.from("profiles").select("id, display_name").in("id", userIds)) as Result<
    Array<{ id: string; display_name: string | null }>
  >;
  // Names are best effort: a failed read shows "Player" and never hides a board.
  if (!res.error) {
    for (const p of res.data ?? []) names.set(p.id, p.display_name ?? "Player");
  }
  return names;
}

/** Confirmed-event rows for the season's leaders, with each fixture's status, and the per-match MVP results. */
export async function loadSeasonLeaderData(
  seasonId: string,
  signedIn: boolean,
): Promise<LeaderData> {
  if (!signedIn) return { signedIn: false, events: [], mvpResults: [] };

  const fixtures = await seasonFixtures(seasonId);
  if (fixtures.length === 0) return { signedIn: true, events: [], mvpResults: [] };
  const fixtureById = new Map(fixtures.map((f) => [f.id, f]));
  const fixtureIds = fixtures.map((f) => f.id);

  const [eventsRes, votesRes] = await Promise.all([
    db.from("league_match_events").select("fixture_id, user_id, kind").in("fixture_id", fixtureIds),
    db
      .from("league_mvp_votes")
      .select("fixture_id, candidate_user_id, created_at")
      .in("fixture_id", fixtureIds),
  ]);
  const events = eventsRes as Result<Array<{ fixture_id: string; user_id: string; kind: string }>>;
  const votes = votesRes as Result<
    Array<{ fixture_id: string; candidate_user_id: string; created_at: string }>
  >;
  if (events.error) throw new Error(events.error.message);
  if (votes.error) throw new Error(votes.error.message);

  const userIds = new Set<string>();
  for (const e of events.data ?? []) userIds.add(e.user_id);

  // Each match's MVP is decided from its own votes (decideMatchMvp), never from raw totals.
  const votesByFixture = new Map<string, MvpVote[]>();
  for (const v of votes.data ?? []) {
    const list = votesByFixture.get(v.fixture_id) ?? [];
    list.push({ candidate_user_id: v.candidate_user_id, created_at: v.created_at });
    votesByFixture.set(v.fixture_id, list);
  }
  const winners = new Map<string, string>();
  for (const [fixtureId, list] of votesByFixture) {
    const { winner_user_id } = decideMatchMvp(list);
    if (winner_user_id) {
      winners.set(fixtureId, winner_user_id);
      userIds.add(winner_user_id);
    }
  }

  const names = await displayNames([...userIds]);

  const leaderEvents: LeaderEvent[] = (events.data ?? []).map((e) => {
    const fixture = fixtureById.get(e.fixture_id);
    return {
      kind: e.kind,
      user_id: e.user_id,
      display_name: names.get(e.user_id) ?? null,
      fixture_id: e.fixture_id,
      sheet_status: fixture?.sheet_status ?? null,
      fixture_status: fixture?.status ?? null,
    };
  });

  const mvpResults: MatchMvpResult[] = fixtures
    .filter((f) => winners.has(f.id))
    .map((f) => {
      const winner = winners.get(f.id) ?? null;
      return {
        fixture_id: f.id,
        sheet_status: f.sheet_status,
        fixture_status: f.status,
        winner_user_id: winner,
        winner_name: winner ? (names.get(winner) ?? null) : null,
      };
    });

  return { signedIn: true, events: leaderEvents, mvpResults };
}
