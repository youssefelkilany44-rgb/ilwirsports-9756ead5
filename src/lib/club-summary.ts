/**
 * A factual opening paragraph for a public club page that has no description.
 *
 * The ~113 public hubs are the app's SEO/GEO/AEO surface. `description` is
 * nullable and most hub rows have never had one written, so those pages went
 * out with a name, a member count and no prose at all — thin content, which is
 * the one thing a directory page cannot afford, and nothing for an answer
 * engine to quote.
 *
 * This does NOT generate content. Every clause is a restatement of a value that
 * is already on the page, assembled into a sentence a person (or a model
 * answering "is there a futsal club in Bangsar?") can read. A clause whose data
 * is missing is omitted rather than filled with a guess — a page that says
 * "0 members" or invents a founding year is worse than a short one.
 *
 * Pure, so the wording is testable without rendering: these pages are
 * server-rendered for crawlers and are the hardest surface to eyeball.
 */

export type ClubSummaryInput = {
  name?: string | null;
  sport?: string | null;
  city?: string | null;
  region?: string | null;
  member_count?: number | null;
  is_recruiting?: boolean | null;
  sessionCount?: number;
  tournamentCount?: number;
};

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/**
 * Where the club plays, as a person would say it. City and region together when
 * they differ ("Bangsar, Kuala Lumpur"), one of them when only one is known,
 * and nothing at all rather than a dangling "in ".
 */
export function clubPlaceLabel(club: Pick<ClubSummaryInput, "city" | "region">): string | null {
  const city = (club.city ?? "").trim();
  const region = (club.region ?? "").trim();
  if (city && region && city.toLowerCase() !== region.toLowerCase()) return `${city}, ${region}`;
  return city || region || null;
}

/**
 * Two to four short sentences. Returned as an array so the caller decides the
 * markup — a crawler reads a `<p>`, and joining them here would force one.
 */
export function clubSummarySentences(club: ClubSummaryInput): string[] {
  const name = (club.name ?? "").trim();
  if (!name) return [];

  const out: string[] = [];
  const sport = (club.sport ?? "").trim().toLowerCase();
  const place = clubPlaceLabel(club);

  // Sentence 1 — what it is and where. Always present; it is the sentence an
  // answer engine lifts.
  const kind = sport ? `${sport} club` : "sports club";
  out.push(place ? `${name} is a ${kind} in ${place}.` : `${name} is a ${kind} on ILWIR.`);

  // Sentence 2 — size, only when there is a real number to state.
  const members = club.member_count ?? 0;
  if (members > 0) {
    out.push(`${plural(members, "player has", "players have")} joined the club on ILWIR.`);
  }

  // Sentence 3 — activity. A count of things a reader can actually open beats
  // any adjective, and it is the difference between a live page and a stub.
  const sessions = club.sessionCount ?? 0;
  const tournaments = club.tournamentCount ?? 0;
  if (sessions > 0 && tournaments > 0) {
    out.push(
      `${plural(sessions, "public session is", "public sessions are")} open to join, and the club is running ${plural(tournaments, "tournament", "tournaments")}.`,
    );
  } else if (sessions > 0) {
    out.push(`${plural(sessions, "public session is", "public sessions are")} open to join.`);
  } else if (tournaments > 0) {
    out.push(`The club is running ${plural(tournaments, "tournament", "tournaments")}.`);
  }

  // Sentence 4 — the call, only when the club itself says it wants players.
  if (club.is_recruiting) {
    out.push("The club is recruiting new players.");
  }

  return out;
}

/** The same summary as one paragraph, for a meta description or an OG blurb. */
export function clubSummaryParagraph(club: ClubSummaryInput): string {
  return clubSummarySentences(club).join(" ");
}
