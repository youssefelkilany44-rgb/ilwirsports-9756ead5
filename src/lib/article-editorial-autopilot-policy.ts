/**
 * Spec036 R186 — curated topic inventory and PURE publication gates.
 * No generative SEO doorway variations, invented local venue sources or edits to
 * existing articles. A topic is a useful editorial question, not a quota.
 */
import { isReviewedEditorialCitation, reviewedEditorialAuthorities } from "@/lib/article-editorial-authority";

export type EditorialSport = "futsal" | "badminton" | "football" | "padel" | "pickleball" | "basketball";
export type EditorialTopic = {
  slug: string;
  title: string;
  sport: EditorialSport;
  angle: string;
  city: string;
  links: readonly string[];
  // Google Search Console demand is an intent signal, NEVER a factual source.
  sourceTrigger?: "google_search_console" | "google_autocomplete";
  searchImpressions?: number;
};
export type GeneratedGuide = {
  excerpt: string;
  seo_title: string;
  meta_description: string;
  body_md: string;
  faq: Array<{ q: string; a: string }>;
};
const PUBLIC = ["https://ilwirsports.app/sessions", "https://ilwirsports.app/clubs"];
const HUB: Partial<Record<EditorialSport, string>> = {
  futsal: "https://ilwirsports.app/futsal-kuala-lumpur",
  badminton: "https://ilwirsports.app/badminton-petaling-jaya",
  football: "https://ilwirsports.app/football-kuala-lumpur",
};
// These source links were checked to return 200 on 17 Nov 2026. No unverified
// /padel-kuala-lumpur, /pickleball-kuala-lumpur or /basketball-kuala-lumpur
// page: all three actually returned HTTP 404.
function topic(slug: string, title: string, sport: EditorialSport, angle: string, city = "Kuala Lumpur"): EditorialTopic {
  return { slug, title, sport, angle, city, links: [...PUBLIC, ...(HUB[sport] ? [HUB[sport]!] : [])] };
}

/** Finite, meaningfully distinct topics. Never improvise city doorway pages. */
export const EDITORIAL_TOPICS: readonly EditorialTopic[] = [
  topic("first-social-futsal-match-preparation-malaysia", "Your First Social Futsal Match: A Practical Preparation Guide", "futsal", "Pack, arrive, communicate, choose a format and settle house rules without inventing a venue or claiming to have played."),
  topic("badminton-doubles-partner-communication-guide", "Badminton Doubles Partner Communication for Social Games", "badminton", "Practical in-rally and between-rally communication, consent and etiquette; do not reproduce or invent official laws.", "Petaling Jaya"),
  topic("football-7v7-social-team-formation-guide", "Social Football 7v7: Formations and Role-Sharing for New Teams", "football", "Show explicitly hypothetical 7v7 shape examples and rotation trade-offs; not a source of unverified match outcomes."),
  topic("padel-first-social-doubles-session-checklist", "First Social Padel Doubles Session: A Beginner Checklist", "padel", "A beginner checklist and questions for an organizer, no fabricated court locations or availability."),
  topic("pickleball-social-doubles-session-etiquette", "Pickleball Doubles Etiquette: A Guide for First-Time Players", "pickleball", "Agree on local rules, rotations and courtesy, with any official rule differences clearly marked as unverified."),
  topic("basketball-pickup-three-v-three-organization", "Organizing a 3v3 Pickup Basketball Game: A Fair-Play Plan", "basketball", "Simple hypothetical roster, timed rounds, substitutions and dispute resolution."),
  topic("futsal-player-captain-pre-match-brief", "Futsal Captain's Pre-Match Brief: Teams, Timing and Fair Play", "futsal", "A reusable organizer brief and roles without changing real venue, payments or roster."),
  topic("badminton-eight-player-round-robin-rotation", "Badminton Round Robin: Planning for Eight Players and Two Courts", "badminton", "Workable illustrative pairings, rest and a complete example; not current real venue bookings.", "Petaling Jaya"),
  topic("football-five-seven-eleven-a-side-choice", "5v5, 7v7 or 11v11 Football: Which Social Game Should You Join?", "football", "Compare player count, time, workload and team logistics; avoid unsupported injury claims."),
  topic("padel-doubles-partner-communication-social-play", "Padel Doubles Communication for New Social Partners", "padel", "Who takes a ball, partner check-ins and practical beginner communication; not fabricated professional coaching."),
  topic("pickleball-rotations-six-to-twelve-players", "Pickleball Rotation Ideas for Six to Twelve Social Players", "pickleball", "Illustrative rotation schedule and trade-offs with clear rest and consent conditions."),
  topic("basketball-social-organizer-pre-game-checklist", "Pickup Basketball Organizer Checklist: Before the First Tip-Off", "basketball", "Rosters, format, attendance uncertainty, court sharing and explicit house rules."),
  topic("futsal-venue-questions-before-confirming", "Questions to Ask Before Confirming a Social Futsal Venue", "futsal", "Condition, booking terms and deposits to verify personally; never invent venue ratings or local prices."),
  topic("badminton-first-social-match-equipment-checklist", "What to Bring to Your First Social Badminton Session", "badminton", "Equipment, courtesy, shuttle agreement and preparation without medical claims.", "Petaling Jaya"),
  topic("football-captain-matchday-communication-plan", "Matchday Communication Plan for Social Football Captains", "football", "A practical template for arrival updates, substitutions, cancellation rules and after-match followup."),
  topic("padel-after-work-game-scheduling-guide", "How to Plan a Padel Game After Work with New Players", "padel", "Time coordination, shared expectations and credible public session discovery; no made-up venues."),
  topic("pickleball-beginner-session-format-comparison", "Pickleball Beginner Sessions: Choosing a Friendly Game Format", "pickleball", "Compare doubles rotation, coaching versus free play and fair skill grouping without fake local availability."),
  topic("basketball-court-sharing-etiquette-guide", "Court-Sharing Etiquette for Social Basketball Games", "basketball", "Practical communication and fair turns in shared spaces, no claims about specific court rules."),
  // R217: additional reviewed, differentiated reader questions. Not daily
  // quotas, city clones, claims of live court availability or invented ratings.
  topic("futsal-friendly-goalkeeper-rotation-plan", "Rotating Goalkeeper Duties in a Friendly Futsal Game", "futsal", "An explicitly hypothetical goalkeeper-sharing schedule with opt-in, rest periods and clear captain communication, not official mandates."),
  topic("futsal-late-arrival-reserve-contingency", "When Futsal Players Arrive Late: A Fair Reserve Plan", "futsal", "An organizer's decision tree when confirmed participants are delayed; no pretend availability, refunds or guaranteed replacements."),
  topic("badminton-one-court-six-player-rotation", "One Badminton Court, Six Players: A Social Rotation Example", "badminton", "An illustrated one-court queue, rest sequence and newcomer fairness, distinct from the eight-player two-court round-robin draft.", "Petaling Jaya"),
  topic("badminton-meetup-level-description-template", "Describing the Skill Level of a Badminton Social Meetup", "badminton", "An honest host-facing skill description checklist that helps beginners choose; don't pretend there is a universal official ranking.", "Petaling Jaya"),
  topic("football-mixed-ability-position-sharing", "Sharing Football Positions in a Mixed-Ability Team", "football", "A consensual position rotation and role preference worksheet, not a formation mandate or real roster report."),
  topic("football-social-substitutions-clear-plan", "Planning Fair Substitutions for a Social 11v11 Match", "football", "A hypothetical timed roster plan that explains trade-offs and late arrivals without inventing match regulations."),
  topic("padel-join-social-doubles-without-partner", "Joining Social Padel Doubles Without a Regular Partner", "padel", "Questions to ask organizers about pair allocation, new-player welcome and shared equipment; no fabricated courts or sessions."),
  topic("padel-booking-change-group-message-plan", "Communicating a Padel Booking Change to Your Group", "padel", "A clear cancellation or rescheduling messaging decision tree based on the venue's confirmed terms, not fake refund policy."),
  topic("pickleball-mixed-skill-social-hosting", "Hosting Pickleball for Players with Different Skill Levels", "pickleball", "Transparent skill matching and fair rotation without presenting unofficial house rules as governing-body law."),
  topic("basketball-join-pickup-alone-checklist", "How to Join a Pickup Basketball Session Without a Team", "basketball", "A solo newcomer checklist for realistic group entry, verified session eligibility and respectful playing expectations."),
  // R174b: Expanded evergreen Malaysia sports, kit, tournament & prayer-aware backlog (2,000-3,000w GEO/AEO)
  topic("futsal-maghrib-isha-evening-session-timing-malaysia", "Planning Prayer-Aware Evening Futsal Sessions Around Maghrib and Isha", "futsal", "Practical kick-off windows, buffer planning, team communication templates, and respectful break etiquette for Malaysian evening games without inventing venue schedules."),
  topic("football-social-league-captain-season-handbook", "Social Football Captain's Handbook: Running a Stress-Free Season", "football", "Roster balance, attendance tracking, fair-play standards, kit coordination, and post-match wrap-ups with an illustrative 8-week schedule table."),
  topic("futsal-choosing-modest-breathable-match-kit-guide", "Choosing Breathable Modest Futsal Kits for Humid Malaysian Nights", "futsal", "Fabric breathability, fit comfort, team color contrast, and care checklists for humid tropical sessions without making medical or unverified brand claims."),
  topic("football-11v11-rainy-weather-contingency-plan", "Rain and Lightning Contingency Plan for Social 11v11 Football", "football", "Clear pre-match weather check-in windows, captain decision trees, refund/reschedule communication templates, and player safety etiquette."),
  topic("badminton-mixed-gender-family-friendly-session-guide", "Hosting a Welcoming Family-Friendly Social Badminton Session", "badminton", "Court allocation, rally-focused pairing rotations, beginner pacing, and clear invitation copy with an illustrative 2-hour schedule."),
  topic("futsal-five-v-five-defensive-shape-beginners", "Simple 5v5 Futsal Defensive Shapes for Social Squads", "futsal", "Illustrative diamond vs box defensive trade-offs, communication cues, and rotation habits for casual Malaysian squads without claiming pro coaching credentials."),
  topic("football-pre-match-warmup-structure-social-teams", "Organizing a 10-Minute Group Warm-Up Before Social Football", "football", "A structured arrival-to-kickoff organizer sequence, late-arriver integration, and ball-work flow without making medical or injury-prevention guarantees."),
  topic("padel-scoring-and-match-etiquette-first-timers", "Social Padel Match Flow and Court Etiquette for New Players", "padel", "Warm-up rallies, side-switching courtesy, calling close balls fairly, and partner encouragement with a practical first-timer checklist."),
  topic("pickleball-organizing-weekly-community-ladder", "Running a Friendly Weekly Pickleball Community Ladder", "pickleball", "Illustrative court-movement tables, balanced pairing rules, tie-breaker norms, and transparent host communication for 8–16 players."),
  topic("basketball-half-court-vs-full-court-social-guide", "Half-Court vs Full-Court Pickup Basketball: Choosing the Right Format", "basketball", "Compare player counts, pacing, substitution rhythm, and space requirements with a decision table for community organizers."),
  topic("futsal-handling-no-shows-and-waitlists-fairly", "Managing No-Shows and Waitlists in Weekly Social Futsal", "futsal", "Transparent cutoff deadlines, waitlist promotion etiquette, deposit communication templates, and fair-play standards for community hosts."),
  topic("football-team-jersey-sizing-and-group-order-guide", "Coordinating Group Jersey Sizing and Numbers for Your Squad", "football", "Step-by-step squad sizing collection, number-conflict resolution, deadline checklists, and spare-kit planning for amateur teams."),
  topic("badminton-choosing-shuttlecock-speed-and-sharing-costs", "Agreeing on Shuttlecocks and Shared Session Costs in Social Badminton", "badminton", "How hosts communicate feather vs nylon preferences, tube-sharing norms, and transparent per-player cost splits without inventing local prices."),
  topic("futsal-building-regular-weekly-squad-from-scratch", "Building a Reliable Weekly Futsal Squad From Solo Players", "futsal", "Recruiting balanced positions, setting a consistent weekly slot, onboarding newcomers, and keeping group chat noise low."),
  topic("football-ramadan-night-sessions-pacing-guide", "Organizing Late-Night Social Football Sessions After Tarawih", "football", "Scheduling kick-offs respectfully, shorter half-length options, calm sportsmanship norms, and clear arrival communication for community groups."),
  topic("padel-americanas-vs-standard-doubles-comparison", "Americano vs Standard Doubles: Which Social Padel Format Fits Your Group?", "padel", "Side-by-side comparison table of rotation speed, skill mixing, time blocks, and host workload for 4, 8, or 12 players."),
  topic("pickleball-partner-communication-kitchen-line-basics", "Partner Communication Habits for Social Pickleball Doubles", "pickleball", "Middle-ball ownership, verbal callouts, constructive feedback, and welcoming newer partners in rotating doubles sessions."),
  topic("basketball-calling-your-own-fouls-pickup-etiquette", "Fair Self-Officiating and Dispute Resolution in Pickup Basketball", "basketball", "Agreed house rules for calling fouls, settling close calls quickly, keeping tempers cool, and resetting play smoothly."),
  topic("futsal-goalkeeper-glove-and-kit-preparation-checklist", "Social Futsal Goalkeeper Preparation and Rotation Checklist", "futsal", "Gear packing, clear communication with defenders, fair rotation intervals, and newcomer onboarding for volunteer keepers."),
  topic("football-post-match-recap-and-mvp-voting-etiquette", "Running Positive Post-Match Recaps and Fair MVP Voting", "football", "Celebrating teamwork over ego, recognizing unsung defenders/keepers, and sharing concise matchday stories with your club."),
  topic("badminton-court-rotation-twelve-players-two-courts", "Two Badminton Courts, Twelve Players: Balanced Queue Strategy", "badminton", "Worked illustrative queue board, rest-time equity, and skill-mix options so nobody sits out two games in a row."),
  topic("futsal-split-halves-format-balanced-teams-guide", "Using Split-Halves Team Balancing to Keep Social Matches Competitive", "futsal", "How halftime swaps prevent lopsided scorelines, preserve friendships, and keep every player engaged from kickoff to final whistle."),
  topic("football-welcoming-newcomers-into-established-club", "How Community Football Clubs Welcome First-Time Players", "football", "Pre-match introductions, buddy pairing, clear position briefs, and post-game check-ins that turn one-off guests into regulars."),
  topic("padel-equipment-sharing-and-grip-care-beginners", "What to Bring and Share at Your First Community Padel Game", "padel", "Packing checklist, overgrip maintenance, ball freshness norms, and polite borrowed-racket etiquette for social newcomers."),
  // R236: the bank above was fully consumed by 11 Dec 2026, and every hub tick
  // after that declined with no_new_topic for a full day because neither demand
  // source could produce a usable intent. These are new, distinct reader
  // questions inside the same reviewed source packs. The same quality gate,
  // de-duplication and "no invented venue, price, rule or result" constraints
  // apply to every one of them; none is a city doorway page or a quota filler.
  topic("futsal-hosting-first-social-tournament-bracket", "Running Your First Social Futsal Tournament: Bracket and Timing Plan", "futsal", "A worked single-evening tournament plan: entry list, group split, bracket, rest gaps and a host checklist; no claimed real registrations, prize promises or venue details."),
  topic("futsal-agreeing-house-rules-before-kickoff", "Agreeing Futsal House Rules Before Kick-Off", "futsal", "A pre-match agreement script covering kick-ins, corners, substitutions, contact and disputes, presented as house rules a group chooses for itself, never as official laws."),
  topic("futsal-rolling-substitutions-fair-clock", "Rolling Substitutions in Social Futsal: A Fair Rotation Clock", "futsal", "An illustrative rotation clock with rest equity and late-arrival handling; no invented match regulations or claimed real rosters."),
  topic("futsal-self-officiating-without-a-referee", "Self-Officiating a Social Futsal Game Without a Referee", "futsal", "Original dispute scenarios, a short decision ladder and a fair-play checklist; never claim official rules or that a real incident occurred."),
  topic("futsal-women-only-session-hosting-checklist", "Hosting a Women-Only Social Futsal Session: A Practical Checklist", "futsal", "A host checklist for privacy, first-timer welcome, pacing and communication; no claims about real venues, prices or participation numbers."),
  topic("futsal-simple-league-table-across-weeks", "Tracking a Simple League Table Across Weekly Futsal Sessions", "futsal", "A worked table with points, goal difference, tie-breaks and a published-standings routine; illustrative only, no real results."),
  topic("futsal-trial-night-for-new-players", "Running a Trial Night to Test New Futsal Players Fairly", "futsal", "A structured trial format, fair observation criteria and clear follow-up messages; no fabricated testimonials or real player ratings."),
  topic("futsal-communicating-a-venue-change", "Communicating a Futsal Venue or Time Change to the Group", "futsal", "A decision tree for changing a confirmed session, with message templates and a responsibility checklist; no invented refund or cancellation terms."),
  topic("futsal-warm-up-with-one-ball", "A Ten-Minute Futsal Warm-Up with One Ball", "futsal", "An equipment-light arrival-to-kickoff routine with timing and late-arrival integration; no medical or injury-prevention promises."),
  topic("futsal-indoor-court-shoe-grip-guide", "Indoor Court Shoes for Social Futsal: Grip, Fit and Rotation", "futsal", "Compare grip and fit considerations and a packing checklist; no brand performance claims, prices or injury guarantees."),
  topic("football-eleven-a-side-positions-for-newcomers", "11v11 Positions Explained for Players New to Football", "football", "Explain each role in plain language with a worked example of a newcomer's first match; no claims about a specific real team, coach or selection."),
  topic("football-agreeing-restarts-in-casual-games", "Agreeing Restarts and Throw-Ins in Casual Football", "football", "A practical agreement on restarts, dropped balls and quick frees presented as group house rules, not official law."),
  topic("football-what-to-confirm-before-paying-a-pitch-deposit", "What to Confirm Before Paying a Football Pitch Deposit", "football", "A verification checklist of questions for the venue and the group; never state real prices, availability or refund policies."),
  topic("football-getting-eleven-players-to-the-pitch-on-time", "Getting Eleven Players to the Same Pitch on Time", "football", "An arrival timeline, confirmation routine and late-player decision tree; no invented transport times or venue details."),
  topic("football-casual-side-captain-weekly-admin", "The Weekly Admin Routine for a Casual Football Side", "football", "A repeatable weekly checklist from confirmation to wrap-up with example messages; no claimed real attendance or results."),
  topic("football-five-a-side-vs-futsal-differences", "Five-a-Side Football and Futsal: What Actually Changes", "football", "Compare surface, ball, substitution rhythm and pacing with a decision table for casual groups; avoid unsupported rule, price or injury claims."),
  topic("football-sharing-goalkeeping-in-casual-games", "Sharing Goalkeeping Duties in Casual Football", "football", "A fair, opt-in keeper rotation with rest and confidence-building notes; no claims about official regulations or real players."),
  topic("football-tournament-day-logistics-checklist", "Tournament Day Logistics for a Community Football Group", "football", "A timeline, packing list and role assignment for a one-day community event; no invented venue supply, prices or registration numbers."),
  topic("football-offside-house-rules-for-casual-games", "Offside in Casual Football: House Rules That Keep the Game Flowing", "football", "Explain common casual offside conventions and a way to agree one before kick-off, clearly marked as group house rules rather than official law."),
  topic("badminton-choosing-a-weekly-slot-people-attend", "Choosing a Weekly Badminton Slot People Actually Attend", "badminton", "A decision routine for picking and testing a weekly slot with example polling messages; no invented court availability or prices.", "Petaling Jaya"),
  topic("badminton-doubles-positioning-for-new-players", "Basic Doubles Positioning for New Badminton Players", "badminton", "Explain side-by-side and front-back positioning with an illustrative rotation drill; no claims about official coaching certification.", "Petaling Jaya"),
  topic("badminton-hosting-a-first-club-ladder-night", "Hosting a First Badminton Ladder Night for Your Group", "badminton", "A worked ladder format for one court evening with fair pairings and a simple standings sheet; illustrative only, no real results.", "Petaling Jaya"),
  topic("padel-hosting-a-first-social-night-for-eight", "Hosting a First Padel Social Night for Eight Players", "padel", "A worked eight-player format with court time, pairings and a host checklist; no fabricated court locations or availability."),
  topic("padel-agreeing-rules-with-new-partners", "Agreeing Rules and Serve Calls with New Padel Partners", "padel", "A short pre-game agreement on serves, walls and close calls, presented as group convention rather than official law."),
  topic("pickleball-first-session-hosting-checklist", "Hosting Your First Pickleball Session: A Checklist", "pickleball", "An equipment, court and welcome checklist with a worked two-hour plan; no claims about real facilities, prices or participation."),
  topic("pickleball-scoring-explained-for-beginners", "Pickleball Scoring Explained for Absolute Beginners", "pickleball", "Walk through a scoring example step by step with a simple tracking sheet; mark any rule detail players must confirm locally."),
  topic("basketball-hosting-a-first-3v3-tournament", "Hosting a First 3v3 Basketball Tournament", "basketball", "A worked bracket and timing plan for one afternoon with roles and a host checklist; no invented registrations or prize commitments."),
  topic("basketball-winners-stay-rotation-format", "Winners-Stay Rotation: Running Fair Pickup Basketball Games", "basketball", "A worked rotation with rest equity and dispute handling, presented as an option a group chooses; no official rule claims."),
];

const COMMON = new Set(["a", "an", "and", "for", "the", "to", "of", "how", "in", "with", "on", "your", "social", "game", "games", "guide", "malaysia"]);
function tokens(s: string): Set<string> {
  return new Set(s.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter(x => x.length > 2 && !COMMON.has(x)));
}
export function editorialTitleOverlap(a: string, b: string): number {
  const x = tokens(a), y = tokens(b);
  if (!x.size || !y.size) return 0;
  if (a.trim().toLowerCase() === b.trim().toLowerCase()) return 1;
  if (Math.min(x.size, y.size) < 3) return 0;
  const intersection = [...x].filter(v => y.has(v)).length;
  return intersection / Math.min(x.size, y.size);
}
/** Prefer football/futsal only in the finite fallback bank; verified GSC demand remains first. */
const FALLBACK_FOCUS_SPORTS: ReadonlySet<EditorialSport> = new Set(["futsal", "football"]);
export function pickEditorialTopic(rows: readonly { slug: string; title: string }[]): EditorialTopic | null {
  const slugs = new Set(rows.map(r => r.slug));
  const focus = EDITORIAL_TOPICS.filter((t) => FALLBACK_FOCUS_SPORTS.has(t.sport));
  const others = EDITORIAL_TOPICS.filter((t) => !FALLBACK_FOCUS_SPORTS.has(t.sport));
  for (const candidate of [...focus, ...others]) {
    if (slugs.has(candidate.slug)) continue;
    // Do not silently produce another guide answering essentially the same intent.
    if (rows.some(r => editorialTitleOverlap(r.title, candidate.title) >= 0.83)) continue;
    return candidate;
  }
  return null;
}
export function guideWordCount(body: string): number {
  return body.trim().split(/\s+/).filter(Boolean).length;
}
/** R235: repair only the presentation of freshly generated AI metadata.
 * Never fill absent fields or mutate article prose, FAQ, manual drafts or sources.
 * Limits match the existing JS string-length quality gate. */
export type EditorialSeoField = "excerpt" | "seo_title" | "meta_description";
function fitSeoField(value: string, max: number): string {
  const oneLine = value.replace(/\s+/g, " ").trim();
  if (oneLine.length <= max) return oneLine;
  const wordEnd = oneLine.slice(0, max + 1).lastIndexOf(" ");
  // Do not split a token to satisfy a character limit. An empty result is
  // deliberately rejected by the existing metadata quality gate.
  if (wordEnd < 0) return "";
  const cut = oneLine.slice(0, wordEnd);
  return cut
    .replace(/[\s,;:\u2013-]+$/g, "")
    .replace(/[\uD800-\uDBFF]$/g, "")
    .trim();
}
export function normalizeEditorialSeoMetadata(
  topicData: Pick<EditorialTopic, "title">,
  draft: GeneratedGuide,
): { guide: GeneratedGuide; normalizedFields: EditorialSeoField[] } {
  const curatedTitle = topicData.title.replace(/\s+/g, " ").trim();
  const excerpt = fitSeoField(draft.excerpt, 280);
  const seo_title =
    draft.seo_title.trim().length > 65 && curatedTitle.length > 0 && curatedTitle.length <= 65
      ? curatedTitle
      : fitSeoField(draft.seo_title, 65);
  const meta_description = fitSeoField(draft.meta_description, 165);
  const normalizedFields: EditorialSeoField[] = [];
  if (excerpt !== draft.excerpt) normalizedFields.push("excerpt");
  if (seo_title !== draft.seo_title) normalizedFields.push("seo_title");
  if (meta_description !== draft.meta_description) normalizedFields.push("meta_description");
  return { guide: { ...draft, excerpt, seo_title, meta_description }, normalizedFields };
}

/** A preflight quality check, not a replacement for CMS SEO readiness. */
export function editorialGuideGate(topicData: EditorialTopic, draft: GeneratedGuide): string[] {
  const problems: string[] = [];
  if (!draft || typeof draft !== "object") return ["invalid_article_output"];
  if (typeof draft.body_md !== "string") return ["missing_article_body"];
  const body = draft.body_md.trim();
  const words = guideWordCount(body);
  // An arbitrary 1800+ word quota encouraged provider timeouts and padded
  // prose; substantive worked examples, source links, section and FAQ checks
  // remain mandatory. Helpful original pages need no SEO word-count target.
  // R217: length alone is not a Google ranking factor. Keep a substantive
  // internal depth floor while enforcing original examples, sources, sections,
  // FAQ usefulness, no padding and CMS readiness independently.
  if (words < 1100 || words > 3400) problems.push("guide_depth_outside_1100_3400");
  if ((body.match(/^##\s+\S.+/gm) || []).length < 7) problems.push("too_few_useful_sections");
  if (!Array.isArray(draft.faq) || draft.faq.length < 4 || draft.faq.length > 8 ||
      draft.faq.some(f => !f || typeof f.q !== "string" || typeof f.a !== "string" ||
        !f.q.trim() || !f.a.trim() || f.a.trim().length < 45)) problems.push("faq_not_useful");
  if (!draft.excerpt?.trim() || draft.excerpt.length > 280 ||
      !draft.seo_title?.trim() || draft.seo_title.length > 65 ||
      !draft.meta_description?.trim() || draft.meta_description.length > 165) problems.push("invalid_seo_metadata");
  if (!body.includes("](/sessions)") || !body.includes("](/clubs)")) problems.push("verified_discovery_links_missing");
  const sportHub = HUB[topicData.sport];
  if (sportHub && !body.includes(new URL(sportHub).pathname)) problems.push("verified_sport_hub_link_missing");
  const allowed = new Set(topicData.links.map(x => new URL(x).pathname));
  const authorities = reviewedEditorialAuthorities(topicData.sport);
  // Preserve fragments in the submitted string: stripping them would let a
  // fake external source with an appended fragment masquerade as an exact match.
  const links = [...body.matchAll(/\]\(([^)\s]+)\)/g)].map(m => m[1]);
  if (links.length < 2) problems.push("insufficient_source_links");
  for (const link of links) {
    try {
      const u = new URL(link, "https://ilwirsports.app");
      const verifiedPlatform = u.origin === "https://ilwirsports.app" && allowed.has(u.pathname) && !u.search;
      const verifiedAuthority = isReviewedEditorialCitation(link, topicData.sport);
      if ((!verifiedPlatform && !verifiedAuthority) || u.username || u.password || u.port) {
        problems.push("unverified_link_in_body");
        break;
      }
    } catch { problems.push("invalid_link_in_body"); break; }
  }
  // Naming FIFA/UEFA is not itself verification. A source-linked discussion is
  // allowed only when the corresponding audited sports source remains fresh.
  const officialClaims = /\b(?:FIFA|UEFA)\b/i.test(body);
  const citedCurrentAuthority = links.some(link => authorities.some(source => source.url === link));
  if (officialClaims && !citedCurrentAuthority) problems.push("official_authority_citation_missing");
  if (/\b(?:i visited|we personally tested|we surveyed|our field test|we inspected these courts)\b/i.test(body)) {
    problems.push("unverified_firsthand_claim");
  }
  if (/\b(?:guaranteed ranking|guaranteed to rank|google will index|official partner of)\b/i.test(body)) {
    problems.push("unsubstantiated_marketing_claim");
  }
  if (/<\s*(?:script|iframe|object|embed)\b|\b(?:javascript:|onerror\s*=|onload\s*=)/i.test(body)) {
    problems.push("unsafe_article_markup");
  }
  if (/\bRM\s*\d[\d,.]*\b|\b(?:we visited|we booked|i played there|our team inspected)\b/i.test(body)) {
    problems.push("unverified_local_price_or_experience");
  }
  // Our verified source pack contains ILWIR discovery pages, not medical guidance
  // or official sports laws. A high CMS score cannot prove these statements.
  // Specific measurements are allowed ONLY inside explicitly illustrative examples.
  const unsupportedClaims = [
    /\b(?:injury[- ]free|guaranteed safe|guaranteed to prevent injuries|no risk of injury)\b/i,
    /\b(?:minimum(?: of)?|at least|must drink|should drink|required|requires?)\s+\d+(?:\.\d+)?\s*(?:l(?:itres?|iters?)?|ml|oz|ounces?)\b/i,
    /\b(?:fifa|bwf|uefa|official futsal rules?|laws of badminton)[^.!?\n]{0,200}\b(?:must|require(?:s|d)?|mandatory|mandate(?:s|d)?|specif(?:y|ies)|prohibit(?:s|ed)?|endors(?:e|es|ed)|certif(?:y|ies|ied)|approv(?:e|es|ed))\b/i,
  ];
  const unsupportedDimension = body.split(/\n\s*\n/).some(p =>
    /\b(?:pitch|court|goals?)\b[^.!?\n]{0,70}\b\d+(?:\.\d+)?\s*(?:[-–]\s*\d+(?:\.\d+)?)?\s*(?:m\b|met(?:re|er)s?\b|ft\b|feet\b)/i.test(p)
    && !/\b(?:hypothetical|illustrative|fictional|example|scenario)\b/i.test(p));
  if (unsupportedClaims.some(rule => rule.test(body)) || unsupportedDimension) {
    problems.push("unsupported_precise_factual_claim");
  }
  if (!/\b(?:example|worked scenario|illustration)\b/i.test(body) || !/\b(?:checklist|decision|trade-off)\b/i.test(body)) {
    problems.push("no_actionable_original_examples");
  }
  // Word-count padding by repeating the same paragraph is NOT substance.
  const paragraphs = body.split(/\n\s*\n/).map(p => p.toLowerCase().replace(/\s+/g, " ").trim())
    .filter(p => p.length >= 100);
  if (paragraphs.length >= 5 && new Set(paragraphs).size / paragraphs.length < 0.82) {
    problems.push("repeated_paragraph_padding");
  }
  return [...new Set(problems)];
}

