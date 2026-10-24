/**
 * Scheduled season auto-close (C3-E1).
 *
 * The daily hook (/api/public/hooks/season-close-scheduler) hands each season whose end date
 * has passed to `autoCloseSeasonIfReady`. This module decides and delegates; it owns no close
 * logic of its own:
 *  - readiness  computeSeasonCloseReadiness, the same counts the organiser console shows
 *  - close      runLeagueSeasonClose (team) or runFlexSeasonClose (flex): the engines the
 *               organiser and admin buttons already run, here given the service client
 *  - audit      recordAdminAudit under the nil actor, with metadata.system = true
 *  - organiser  enqueueSeasonCloseNotification (the T003-031 contract)
 *
 * A season that is not ready is never closed and never partly touched. The organiser and ILWIR
 * staff get one notice per season per day that names what blocks the close.
 */
import { recordAdminAudit } from "@/lib/admin-audit.server";
import { runFlexSeasonClose } from "@/lib/flex-leagues.functions";
import { runLeagueSeasonClose } from "@/lib/leagues.functions";
import { notifyUsers } from "@/lib/notify.server";
import { notifyAdmins } from "@/lib/notify-admins.server";
import { computeSeasonCloseReadiness, type SeasonCloseReadiness } from "@/lib/season-close-readiness.functions";
import { enqueueSeasonCloseNotification } from "@/lib/leagues/season-close";

/** No human actor exists for a scheduled close. Same nil-UUID convention as admin-articles. */
export const AUTO_CLOSE_ACTOR_ID = "00000000-0000-0000-0000-000000000000";
/** Team-league playoff size: the organiser button's default. */
export const AUTO_CLOSE_TOP_N = 8;
/** Registry event (notification-events.ts) for the blocked-close notice. */
export const SEASON_CLOSE_BLOCKED_EVENT = "season_close_blocked";

export interface AutoCloseCandidate {
  id: string;
  name: string | null;
  league_id: string;
  status: string;
  ends_at: string | null;
  leagues: { name: string | null; format: string | null; organizer_id: string | null } | null;
}

export type CloseFormat = "team" | "flex";

export type SeasonAutoCloseOutcome =
  | {
      seasonId: string;
      outcome: "closed";
      format: CloseFormat;
      tournamentId: string | null;
      seeded: number;
      organizerNotified: boolean;
    }
  | { seasonId: string; outcome: "already_closed"; format: CloseFormat; tournamentId: string | null }
  | { seasonId: string; outcome: "no_qualifiers" }
  | { seasonId: string; outcome: "blocked"; blockers: string[]; notified: boolean }
  | { seasonId: string; outcome: "failed"; reason: string };

interface CloseResult {
  tournamentId: string | null;
  seeded: number;
  alreadyClosed: boolean;
  noQualifiers: boolean;
  honoursWarning: string | null;
}

/** Flex leagues are created as flex_singles or flex_doubles. Every other format is a team league. */
export function isFlexLeagueFormat(format: string | null | undefined): boolean {
  return typeof format === "string" && format.startsWith("flex_");
}

function countOf(n: number, singular: string, plural: string = `${singular}s`): string {
  return `${n} ${n === 1 ? singular : plural}`;
}

/**
 * Everything that makes an automatic close unsafe, in organiser words.
 *
 * The automatic path is stricter than the organiser's button in one place. It also refuses
 * captain-disputed sheets and played fixtures without both captains' sign-off, because nobody
 * is present to make an override decision at 03:00.
 */
export function describeCloseBlockers(readiness: SeasonCloseReadiness): string[] {
  const blockers: string[] = [];
  if (!readiness.hasMatches) blockers.push("the season has no matches yet");
  if (!readiness.endDatePassed) blockers.push("the end date has not passed");
  if (readiness.unplayedFixtures > 0) {
    blockers.push(`${countOf(readiness.unplayedFixtures, "fixture")} not played`);
  }
  if (readiness.flexUnplayed > 0) {
    blockers.push(`${countOf(readiness.flexUnplayed, "flex match", "flex matches")} not confirmed`);
  }
  if (readiness.flexDisputed > 0) {
    blockers.push(`${countOf(readiness.flexDisputed, "disputed flex result")} to resolve`);
  }
  if (readiness.disputedSheets.length > 0) {
    blockers.push(`${countOf(readiness.disputedSheets.length, "disputed fixture sheet")} to resolve`);
  }
  if (readiness.playedWithoutConfirmedSheet > 0) {
    blockers.push(
      `${countOf(readiness.playedWithoutConfirmedSheet, "played fixture")} without both captains' sign-off`,
    );
  }
  if (readiness.unpaidTeams > 0) {
    blockers.push(`${countOf(readiness.unpaidTeams, "team")} still awaiting payment`);
  }
  return blockers;
}

async function notifyCloseBlocked(
  candidate: AutoCloseCandidate,
  blockers: string[],
  now: Date,
): Promise<boolean> {
  const dedupeKey = `${SEASON_CLOSE_BLOCKED_EVENT}:${candidate.id}:${now.toISOString().slice(0, 10)}`;
  const leagueName = candidate.leagues?.name ?? "Your league";
  const seasonName = candidate.name ?? "This season";
  const title = "Season is past its end date and not closed yet";
  const body = `${leagueName} · ${seasonName} is not closed yet: ${blockers.join("; ")}. Nothing was changed.`;
  let organiserDelivered = false;
  const organizerId = candidate.leagues?.organizer_id ?? null;
  if (organizerId) {
    try {
      const res = await notifyUsers({
        userIds: [organizerId],
        category: "sessions",
        title,
        body,
        url: `/leagues/${candidate.league_id}/console`,
        source: "season-auto-close",
        event: SEASON_CLOSE_BLOCKED_EVENT,
        dedupeKey,
      });
      organiserDelivered = res.ok === true;
    } catch (error) {
      console.warn("[season-auto-close] organiser notice failed", (error as Error).message);
    }
  }
  const staff = await notifyAdmins({
    title: `Staff: ${title}`,
    body,
    url: `/admin/leagues/${candidate.league_id}`,
    dedupeKey: `${dedupeKey}:staff`,
    event: SEASON_CLOSE_BLOCKED_EVENT,
    source: "season-auto-close",
  });
  return organiserDelivered || staff.delivered;
}

function toCloseResult(raw: {
  tournamentId?: string | null;
  seeded?: number;
  alreadyClosed?: boolean;
  noQualifiers?: boolean;
  honoursWarning?: string | null;
}): CloseResult {
  return {
    tournamentId: raw.tournamentId ?? null,
    seeded: raw.seeded ?? 0,
    alreadyClosed: raw.alreadyClosed === true,
    noQualifiers: raw.noQualifiers === true,
    honoursWarning: raw.honoursWarning ?? null,
  };
}

async function runClose(sb: any, candidate: AutoCloseCandidate, format: CloseFormat): Promise<CloseResult> {
  if (format === "flex") {
    return toCloseResult(await runFlexSeasonClose(sb, { season_id: candidate.id }, null));
  }
  return toCloseResult(
    await runLeagueSeasonClose(sb, { season_id: candidate.id, top_n: AUTO_CLOSE_TOP_N }, null),
  );
}

function describeFailure(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message.slice(0, 200);
}

/**
 * Close one season if, and only if, it is ready. Safe to call twice: a closed season is no
 * longer a candidate, and the engines themselves return the existing playoff for a finished
 * close.
 */
export async function autoCloseSeasonIfReady(
  sb: any,
  candidate: AutoCloseCandidate,
  now: Date = new Date(),
): Promise<SeasonAutoCloseOutcome> {
  const seasonId = candidate.id;
  const format: CloseFormat = isFlexLeagueFormat(candidate.leagues?.format) ? "flex" : "team";
  const readiness = await computeSeasonCloseReadiness(seasonId);
  const blockers = describeCloseBlockers(readiness);
  if (blockers.length > 0) {
    const notified = await notifyCloseBlocked(candidate, blockers, now);
    return { seasonId, outcome: "blocked", blockers, notified };
  }

  let closed: CloseResult;
  try {
    closed = await runClose(sb, candidate, format);
  } catch (error) {
    return { seasonId, outcome: "failed", reason: describeFailure(error) };
  }
  if (closed.noQualifiers) return { seasonId, outcome: "no_qualifiers" };
  if (closed.alreadyClosed) {
    return { seasonId, outcome: "already_closed", format, tournamentId: closed.tournamentId };
  }

  await recordAdminAudit({
    actorId: AUTO_CLOSE_ACTOR_ID,
    action: "season_auto_close",
    resourceType: "league_season",
    resourceId: seasonId,
    metadata: {
      system: true,
      trigger: "season_auto_close",
      format,
      tournament_id: closed.tournamentId,
      seeded: closed.seeded,
      honours_warning: closed.honoursWarning,
      at: now.toISOString(),
    },
  });
  const organizer = await enqueueSeasonCloseNotification(sb, {
    seasonId,
    leagueId: candidate.league_id,
    seasonName: candidate.name,
  });
  return {
    seasonId,
    outcome: "closed",
    format,
    tournamentId: closed.tournamentId,
    seeded: closed.seeded,
    organizerNotified: organizer.status === "sent",
  };
}
