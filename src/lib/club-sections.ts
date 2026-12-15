/**
 * One three-way state per section of the club page.
 *
 * getClubDetail ran nine reads in parallel and destructured `{ data }` from
 * every one of them, discarding the error, then rendered `data ?? []`. So an
 * RLS rejection, a revoked column grant and a genuinely empty club all arrived
 * at the UI as the same empty array — a truthful-looking zero that sends the
 * reader off to debug missing data that in fact exists.
 *
 * Constitution Principle V: a failed read must not be rendered as absence.
 * Empty and broken are different states and must reach the UI as different
 * states.
 *
 * The split between "not shipped yet" and "actually rejected" is not a new
 * idea here — `isMissingRelation` in clubs.functions.ts already draws it, and
 * club-unshipped-migration-reads.test.ts already guards it. This module reuses
 * that helper rather than inventing a second error taxonomy.
 */
import { isMissingForeignKey, isMissingRelation } from "@/lib/supabase-errors";
import type { Authority } from "@/lib/club-authority";
import { canCreateInClub } from "@/lib/club-authority";

export type SectionState = "loading" | "ready" | "empty" | "unavailable";

/** Why a section is unavailable. Drives copy, not just styling. */
export type UnavailableReason = "unshipped" | "failed" | "restricted";

export type Section<T> = {
  data: T | null;
  state: SectionState;
  /** Present only when `state === "unavailable"`. */
  reason?: UnavailableReason;
};

export type SectionOptions = {
  /**
   * Whether an empty result (`data: []`) is trustworthy for this viewer.
   * Defaults to `true`.
   *
   * Row-level RLS policies return `{ data: [], error: null }` when a viewer
   * is not permitted to see rows. A section whose underlying table is
   * authority-gated must set `trustEmpty: false` for viewers who lack
   * authority to read that table, so silent RLS filtering is classified as
   * `"unavailable"` with `reason: "restricted"`, rather than as a truthful `"empty"`.
   */
  trustEmpty?: boolean;
};

type SupabaseResult<T> = { data: T | null; error: unknown };

function isEmpty(data: unknown): boolean {
  if (data == null) return true;
  if (Array.isArray(data)) return data.length === 0;
  return false;
}

/**
 * Turn a captured Supabase result into a section.
 *
 * The caller must pass the whole result. Passing `data ?? []` here would defeat
 * the entire point — the error is the information this module exists to keep.
 */
export function toSection<T>(
  result: SupabaseResult<T>,
  options?: SectionOptions,
): Section<T> {
  if (result.error) {
    // A migration the owner has not applied yet is not a failure. The code
    // routinely knows about a column the live database does not have, and to
    // a viewer that must read as "not available yet", not as a broken page.
    if (isMissingRelation(result.error)) {
      return { data: null, state: "unavailable", reason: "unshipped" };
    }
    // C2 row 4 — an FK-pending embed (PGRST200): the read embeds
    // `profiles:profiles(...)` but the declared foreign key does not exist in
    // the live database yet. Until the owner applies M1, this must render as
    // "not available", never as a red error and never as an empty list.
    // PGRST200 is not 42P01/42703, so it needs its own classification.
    if (isMissingForeignKey(result.error)) {
      return { data: null, state: "unavailable", reason: "unshipped" };
    }
    // 42501 / "permission denied": the table exists but this role has no GRANT.
    // Retrying cannot fix a grant, so it must not render as a failure with a
    // RETRY button — it reads as restricted, which is what it is.
    {
      const err = result.error as { code?: string; message?: string } | null;
      if (
        err?.code === "42501" ||
        (typeof err?.message === "string" && /permission denied/i.test(err.message))
      ) {
        return { data: null, state: "unavailable", reason: "restricted" };
      }
    }
    // Everything else — constraint, network, an unexpected 5xx — is real.
    return { data: null, state: "unavailable", reason: "failed" };
  }
  if (isEmpty(result.data)) {
    if (options?.trustEmpty === false) {
      return { data: null, state: "unavailable", reason: "restricted" };
    }
    return { data: result.data, state: "empty" };
  }
  return { data: result.data, state: "ready" };
}

/** A section whose data never loaded because an earlier step failed. */
export function unavailableSection<T>(reason: UnavailableReason = "failed"): Section<T> {
  return { data: null, state: "unavailable", reason };
}

export function sectionState<T>(
  result: SupabaseResult<T>,
  options?: SectionOptions,
): SectionState {
  return toSection(result, options).state;
}

/** Why a section is unavailable, or `null` when it is not. */
export function sectionReason<T>(
  result: SupabaseResult<T>,
  options?: SectionOptions,
): UnavailableReason | null {
  return toSection(result, options).reason ?? null;
}

/** True when the section holds nothing and the reason is simply that. */
export function isTrulyEmpty<T>(section: Section<T>): boolean {
  return section.state === "empty";
}

/** True when we could not find out. Must never render as a zero. */
export function isUnavailable<T>(section: Section<T>): boolean {
  return section.state === "unavailable";
}

export type ClubSection =
  | "sessions"
  | "competitions"
  | "teams"
  | "roster"
  | "announcements"
  | "rankings";

export type EmptyAction = { label: string; to: string };

/**
 * What the viewer of an empty section can do about it.
 *
 * Principle IX: an empty state on a surface its viewer can create in must name
 * the next concrete action, and that action must link to a route that exists.
 * Every path below was verified present at 09a65b33b; a link with no target is
 * a defect, not a placeholder.
 */
export function emptyAction(
  section: ClubSection,
  authority: Authority,
  clubId: string,
): EmptyAction | null {
  // A viewer who cannot create here gets an honest empty state with no action.
  if (!canCreateInClub(authority)) return null;

  switch (section) {
    case "sessions":
      // Straight into the create wizard with this club already chosen, not to
      // a manage page where the host has to find the control again.
      return { label: "Schedule a session", to: `/sessions/new?club=${clubId}` };
    case "competitions":
      return { label: "Run a league", to: "/leagues/new" };
    case "teams":
      // T132: the club-scoped team wizard (T127, FR-117) owns club-team
      // creation at /clubs/:id/teams/new; it creates through season
      // registration (FR-118). The route ships with the wizard package,
      // which is BLOCKED on migration M4 — until it lands this link 404s,
      // which is why the wizard and this pointer change together.
      return { label: "Create a team", to: `/clubs/${clubId}/teams/new` };
    case "roster":
      return { label: "Invite members", to: `/clubs/${clubId}/manage` };
    case "announcements":
      return { label: "Post an announcement", to: `/clubs/${clubId}/announcements/new` };
    case "rankings":
      // Rankings are earned by playing, not created. club-model §6 asks for an
      // honest empty state here rather than a call to action.
      return null;
    default:
      return null;
  }
}
