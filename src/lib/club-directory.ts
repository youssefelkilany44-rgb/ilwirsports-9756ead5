/**
 * Club directory — the pure logic behind the Clubs tab.
 *
 * The tab used to be one undifferentiated list, and `listClubs` only ever
 * returned clubs the caller had already joined (see clubs.functions.ts), so
 * "browse" and "my clubs" were the same rows under two headings. Now the tab
 * asks a different question per segment, and each segment reads a different
 * source:
 *
 *   mine    — clubs you belong to            (listMyClubs)
 *   explore — joinable chapters              (listClubs kind="community")
 *   hubs    — the ~113 indexable SEO pages   (listClubs kind="directory")
 *
 * The hubs segment exists so those pages stay reachable and honest: they are
 * landing pages for well-known clubs, not communities anyone can join, and
 * mixing them into "explore" is what made the tab read as a dead directory.
 *
 * Everything here is pure so it can be tested without a server, a router or a
 * rendered page — the Clubs tab is behind auth and cannot be opened in a
 * verification pass.
 */
import { localDateInTz } from "@/lib/prayer-reference";

export const CLUB_TABS = ["mine", "explore", "hubs"] as const;
export type ClubTab = (typeof CLUB_TABS)[number];

/** Malaysia-first: the app's sessions are scheduled and read in KL time. */
export const CLUB_TZ = "Asia/Kuala_Lumpur";

export type ClubListingKind = "community" | "directory" | "all";

/**
 * Which `listClubs` slice a segment reads. "mine" has its own server fn.
 *
 *   explore — community chapters a real person founded and runs
 *   hubs    — the ~113 public directory rows
 *
 * The hubs slice was previously folded away on the reasoning that those rows
 * were dead ends with nobody behind them. The owner has since settled what they
 * actually are: public meeting hubs for well-known clubs, owned by nobody,
 * open for anyone to join, share and organise in. That makes them a THIRD kind
 * of thing, not a worse version of explore — which is exactly why merging them
 * into one list read as a maze. They keep their own segment, their own
 * heading, and their own empty state.
 */
export function clubTabKind(tab: ClubTab): ClubListingKind {
  return tab === "hubs" ? "directory" : "community";
}

export function isClubTab(value: unknown): value is ClubTab {
  return typeof value === "string" && (CLUB_TABS as readonly string[]).includes(value);
}

export type ClubCardData = {
  id: string;
  name: string;
  slug?: string | null;
  logo_url?: string | null;
  banner_url?: string | null;
  region?: string | null;
  city?: string | null;
  member_count?: number | null;
  role?: string | null;
  listing_kind?: string | null;
  /** open | request | closed — drives the card's CTA pill. */
  join_policy?: string | null;
  current_division?: string | null;
  reliability_pct?: number | null;
  is_recruiting?: boolean | null;
  featured?: boolean | null;
  sport?: { id?: string | null; name?: string | null } | null;
  next_session?: { id: string; title: string; start_at: string } | null;
};

/**
 * City beats region: a player picks a club by where they would actually drive
 * to. `listMyClubs` did not project `city` at all, so joined clubs showed a
 * state where explore clubs showed a city — the same card looked like two
 * different cards depending on which rail it sat in.
 */
export function clubLocationLabel(club: Pick<ClubCardData, "city" | "region">): string | null {
  const city = (club.city ?? "").trim();
  if (city) return city;
  const region = (club.region ?? "").trim();
  return region || null;
}

export type NextSessionLabel =
  | { kind: "today"; time: string }
  | { kind: "tomorrow"; time: string }
  | { kind: "date"; date: string; time: string };

/**
 * Bucket the next session into today / tomorrow / a date, in KL time.
 *
 * Day bucketing is done on the KL calendar date rather than on elapsed hours:
 * a session at 00:30 tonight is "tomorrow" to a player even though it is six
 * hours away, and a session 23 hours out is "today" if it is still this
 * evening. Hour arithmetic gets both of those wrong.
 */
export function nextSessionLabel(
  startAtIso: string | null | undefined,
  now: Date,
  tz: string = CLUB_TZ,
): NextSessionLabel | null {
  if (!startAtIso) return null;
  const start = new Date(startAtIso);
  if (Number.isNaN(start.getTime())) return null;
  if (start.getTime() < now.getTime()) return null;

  const time = new Intl.DateTimeFormat("en-GB", {
    timeZone: tz,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(start);

  const startDay = localDateInTz(start, tz);
  const today = localDateInTz(now, tz);
  if (startDay === today) return { kind: "today", time };

  const tomorrow = localDateInTz(new Date(now.getTime() + 86_400_000), tz);
  if (startDay === tomorrow) return { kind: "tomorrow", time };

  const date = new Intl.DateTimeFormat("en-GB", {
    timeZone: tz,
    day: "numeric",
    month: "short",
  }).format(start);
  return { kind: "date", date, time };
}

/**
 * What the card says about a club at a glance, most decisive signal first.
 *
 * A scheduled session is the only proof a club is alive, so it outranks the
 * recruiting flag — a club can be marked recruiting and have run nothing for a
 * year. "quiet" is deliberately not styled as a warning: a new chapter with no
 * fixture yet is normal, not broken.
 */
export type ClubActivity = "playing" | "recruiting" | "quiet";

export function clubActivity(club: ClubCardData, now: Date): ClubActivity {
  if (nextSessionLabel(club.next_session?.start_at ?? null, now)) return "playing";
  if (club.is_recruiting) return "recruiting";
  return "quiet";
}

/**
 * Order for the explore rail: clubs with a session first, then recruiting, then
 * by size. The server already orders by member_count, which buried every new
 * chapter that was actually playing under the big dormant ones.
 */
export function sortForExplore<T extends ClubCardData>(clubs: readonly T[], now: Date): T[] {
  const rank: Record<ClubActivity, number> = { playing: 0, recruiting: 1, quiet: 2 };
  return clubs
    .map((club, index) => ({ club, index }))
    .sort((a, b) => {
      const byActivity = rank[clubActivity(a.club, now)] - rank[clubActivity(b.club, now)];
      if (byActivity !== 0) return byActivity;
      return a.index - b.index;
    })
    .map((entry) => entry.club);
}

/** Distinct sport filters present in a result set, capped for the pill rail. */
export function sportFilters(
  clubs: readonly ClubCardData[],
  limit = 8,
): { id: string; name: string }[] {
  const seen = new Map<string, { id: string; name: string }>();
  for (const club of clubs) {
    const id = club.sport?.id;
    const name = club.sport?.name;
    if (id && name && !seen.has(id)) seen.set(id, { id, name });
  }
  return Array.from(seen.values()).slice(0, limit);
}

/** Distinct city filters present in a result set, capped for the pill rail. */
export function cityFilters(clubs: readonly ClubCardData[], limit = 8): string[] {
  const seen = new Set<string>();
  for (const club of clubs) {
    const city = (club.city ?? "").trim();
    if (city) seen.add(city);
  }
  return Array.from(seen).slice(0, limit);
}

/**
 * A community club is a real club formed by members, not a seeded directory hub.
 * Rejects NULL and 'directory'.
 */
export function isCommunityClub(
  club: { listing_kind?: string | null } | null | undefined,
): boolean {
  return ((club?.listing_kind ?? "directory") as string) === "community";
}

/**
 * A directory hub is a public meeting place, not somebody's club.
 *
 * `listing_kind` is NULL on every row written before migration 20260828140000,
 * and every one of those rows is a seed hub — so NULL reads as "directory"
 * here, exactly as the server-side filter treats it. Getting that backwards
 * would put an OWNER badge back on all 113.
 */
export function isDirectoryHub(
  club: { listing_kind?: string | null } | null | undefined,
): boolean {
  return !isCommunityClub(club);
}

/**
 * The member-facing name for a club role.
 *
 * The card rendered the raw enum, so the same person was "ADMIN" on the Clubs
 * tab and "Vice-captain" in the member list — the same raw-enum leak that put
 * "flex_singles" on screen. One vocabulary, defined once.
 *
 * Returns null for a role with no member-facing name rather than echoing the
 * enum: a role nobody has labelled is not a label.
 */
export function clubRoleLabel(role: string | null | undefined): string | null {
  switch (role) {
    case "owner":
      return "Captain";
    case "admin":
      return "Vice-captain";
    case "member":
      return "Member";
    default:
      return null;
  }
}

/**
 * Does this membership belong in the "Mine" segment?
 *
 * One case is excluded, and only one: the automatic 'owner' membership on a
 * DIRECTORY hub. `trg_clubs_after_insert` writes the creator an owner row for
 * every club, so seeding the ~113 hubs put all of them into their creator's
 * "Mine" tagged OWNER — clubs he had never joined.
 *
 * A hub someone genuinely joined arrives with role 'member' and stays: a public
 * meeting hub is joinable by anyone, and dropping every hub would have broken
 * that while looking like it fixed something.
 */
export function belongsInMyClubs(membership: {
  role?: string | null;
  listing_kind?: string | null;
}): boolean {
  return !(isDirectoryHub(membership) && membership.role === "owner");
}

/**
 * Does this membership qualify as the user's club / home club?
 *
 * Unifies the three surfaces:
 * 1. listMyClubs (clubs.functions.ts)
 * 2. my-club-brief rail (compete.tsx)
 * 3. club detail surface (clubs.$clubId.tsx)
 *
 * Excludes directory hubs where the user was merely assigned the auto-generated
 * 'owner' role by trg_clubs_after_insert during directory seeding.
 */
export function qualifiesAsMyClub(membership: {
  role?: string | null;
  listing_kind?: string | null;
  club?: { listing_kind?: string | null } | null;
}): boolean {
  const listing_kind =
    membership.club !== undefined
      ? membership.club?.listing_kind
      : membership.listing_kind;
  return belongsInMyClubs({ role: membership.role, listing_kind });
}

