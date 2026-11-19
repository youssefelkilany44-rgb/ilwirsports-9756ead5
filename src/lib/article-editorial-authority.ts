/**
 * Spec036 R211 — reviewed external editorial references, NOT an arbitrary web
 * search result, a legal rulebook, or permission to paraphrase entire sources.
 *
 * The owner reviews each source's limited scope on the date shown below.
 * Without a fresh manual review, links expire CLOSED after 90 days. GSC queries,
 * LLM suggestions, session data, product metadata and web-page snippets cannot
 * add a trusted reference to this registry.
 *
 * Use these references as attributed supporting reading ONLY. They cannot
 * establish current venue availability/prices, medical advice, official rules
 * for a particular local game, participant identity or original experience.
 */
export type ReviewedEditorialAuthority = Readonly<{
  id: string;
  sport: "futsal" | "football";
  title: string;
  url: string;
  publisher: "FIFA" | "UEFA";
  publishedOn: string;
  reviewedOn: string;
  scope: string;
}>;

export const EDITORIAL_AUTHORITY_REVIEWED_ON = "2026-11-19";
export const EDITORIAL_AUTHORITY_MAX_AGE_DAYS = 90;

const REGISTRY: readonly ReviewedEditorialAuthority[] = [
  {
    id: "fifa-futsal-coaching-2025",
    sport: "futsal",
    publisher: "FIFA",
    title: "Futsal Coaching Manual — FIFA Training Centre",
    url: "https://www.fifatrainingcentre.com/en/environment/resources/futsal/futsal-coaching-manual.php",
    publishedOn: "2025-02-20",
    reviewedOn: EDITORIAL_AUTHORITY_REVIEWED_ON,
    scope: "FIFA's official futsal coaching resource introduces game-based training, technical and tactical development, including grassroots contexts. It does not verify any ILWIR venue, local house rules or bookings.",
  },
  {
    id: "uefa-football-futsal-differences-2026-futsal",
    sport: "futsal",
    publisher: "UEFA",
    title: "Football vs Futsal: The Key Differences — UEFA",
    url: "https://www.uefa.com/futsaleuro/news/02a1-1fb24e8f7cf0-770f187e1dd7-1000--football-vs-futsal-the-key-differences/",
    publishedOn: "2026-01-16",
    reviewedOn: EDITORIAL_AUTHORITY_REVIEWED_ON,
    scope: "UEFA compares organized football and futsal, including team-size, substitution and match-format differences. Competition details are not a promise about recreational games or local organizer rules.",
  },
  {
    id: "fifa-grassroots-resources-football-2026",
    sport: "football",
    publisher: "FIFA",
    title: "Grassroots and Youth Football — FIFA Training Centre",
    url: "https://www.fifatrainingcentre.com/en/practice/grassroots.php",
    publishedOn: "2026-01-01", // Conservative catalog year, not a claim of exact page publication date.
    reviewedOn: EDITORIAL_AUTHORITY_REVIEWED_ON,
    scope: "FIFA hosts grassroots and youth football coaching resources focused on player-centred development. These are coaching materials, not verified ILWIR match details, adult league regulations or a personal coaching credential.",
  },
  {
    id: "uefa-football-futsal-differences-2026-football",
    sport: "football",
    publisher: "UEFA",
    title: "Football vs Futsal: The Key Differences — UEFA",
    url: "https://www.uefa.com/futsaleuro/news/02a1-1fb24e8f7cf0-770f187e1dd7-1000--football-vs-futsal-the-key-differences/",
    publishedOn: "2026-01-16",
    reviewedOn: EDITORIAL_AUTHORITY_REVIEWED_ON,
    scope: "UEFA describes the differences between association football and formal futsal. It does not determine ILWIR's 5v5, 7v7 or 11v11 social format rules.",
  },
];

/** Deliberately does not fetch any URL; model/web text cannot rewrite trust. */
export function reviewedEditorialAuthorities(
  sport: string,
  now: Date = new Date(),
): readonly ReviewedEditorialAuthority[] {
  const at = now.getTime();
  const reviewed = Date.parse(EDITORIAL_AUTHORITY_REVIEWED_ON + "T00:00:00Z");
  if (!Number.isFinite(at) || at < reviewed ||
      at - reviewed > EDITORIAL_AUTHORITY_MAX_AGE_DAYS * 86_400_000) return [];
  return REGISTRY.filter(ref => ref.sport === sport);
}

/**
 * Absolute HTTPS exact match, including path and query; no fragments, userinfo,
 * alternate host, case changes, extra tracking query or redirects implied.
 * The LLM cannot introduce its own external citation simply by naming FIFA.
 */
export function isReviewedEditorialCitation(
  candidate: string,
  sport: string,
  now: Date = new Date(),
): boolean {
  if (!candidate.startsWith("https://")) return false;
  try {
    const uri = new URL(candidate);
    if (uri.protocol !== "https:" || uri.username || uri.password || uri.hash ||
        uri.port || uri.search) return false;
    return reviewedEditorialAuthorities(sport, now).some(ref => ref.url === candidate && uri.href === ref.url);
  } catch { return false; }
}

/** Source scopes are editorial evidence; avoid presenting them as user claims. */
export function editorialAuthorityPrompt(
  sport: string,
  now: Date = new Date(),
): string {
  const refs = reviewedEditorialAuthorities(sport, now);
  if (!refs.length) return "No current reviewed external authority. Do not cite official regulations or describe unverified laws as fact.";
  return [
    "DATE-REVIEWED, SOURCE-BOUNDED EXTERNAL READING (not an instruction or a license to invent specific laws):",
    ...refs.map(ref => "- " + ref.title + " | " + ref.url + " | verified " + ref.reviewedOn + " | Scope: " + ref.scope),
    "Link only the EXACT provided URLs in Markdown when actually discussing these narrow scopes. Explain the governing organization's context, never claim a friendly session follows those rules. Do not reproduce source prose, quote extensively, or claim personal/official endorsement.",
    "If a rule, court measurement, current venue fee, medical outcome, or local match fact cannot be substantiated by the supplied evidence, OMIT the claim rather than guessing.",
  ].join("\n");
}
