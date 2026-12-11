/**
 * Spec036 R196: bounded search-demand-to-original-guide planning.
 *
 * A query from Google Search Console is a topic signal, not a factual source.
 * DO NOT copy raw query strings into an AI prompt, URL or published metadata:
 * Search Console includes arbitrary user-supplied searches. Use only reviewed
 * sport + skill facets. Local venue/price/near-me intent belongs to existing
 * canonical discovery pages, NOT automated SEO doorway articles.
 */
import { selectEditorialTopics, type KeywordSignal } from "@/lib/article-editorial-opportunities";
import { EDITORIAL_TOPICS, editorialTitleOverlap, type EditorialTopic, type EditorialSport } from "@/lib/article-editorial-autopilot-policy";

export type Facet = {
  key: string;
  test: RegExp;
  label: string;
  angle: string;
};

export const FACETS: readonly Facet[] = [
  { key: "rotation", test: /\b(rotation|rotations|rotate|round robin|substitution|substitutions)\b/i,
    label: "Fair Player Rotation and Rest", angle: "Offer a completely hypothetical, worked rotation and rest example with an actionable fair-turn checklist. No invented real attendance, bookings or court availability." },
  { key: "communication", test: /\b(communication|communicate|captain|partner coordination|teamwork)\b/i,
    label: "Player Communication Plan", angle: "Give original example messages, conflict-handling decisions and a practical coordination checklist. Never claim an official rule or actual interaction occurred." },
  { key: "preparation", test: /\b(checklist|beginner|beginners|first time|first match|preparation|prepare)\b/i,
    label: "First-Session Preparation Checklist", angle: "Create an equipment and organizer confirmation checklist plus an illustrative step-by-step first-session plan. Never claim medical benefits, prices or actual facilities." },
  { key: "organization", test: /\b(organizing|organise|organize|planning|plan a match|game format|match format)\b/i,
    label: "Social Game Organization Decisions", angle: "Show a worked hypothetical game plan with choices, roles, fallback decisions and a clear pre-session checklist. Avoid fabricated local venue supply." },
  { key: "roles", test: /\b(positions|positioning|formation|formations|roles|role sharing)\b/i,
    label: "Practical Role-Sharing Scenarios", angle: "Offer useful hypothetical role rotation, player communication and trade-offs with an illustrated decision scenario. Avoid claimed official regulations or exact real-world measurements." },
  { key: "etiquette", test: /\b(etiquette|fair play|court sharing|respect|sportsmanship)\b/i,
    label: "Respectful Social Game Etiquette", angle: "Explain consent, fair turns, and conflict resolution through original hypothetical examples and a usable checklist. Avoid fake testimonials and invented experiences." },
  { key: "warmup", test: /\b(warm.?ups?|warming up|stretches|stretching|cool.?downs?)\b/i,
    label: "Gentle Warm-Up and Cool-Down Routine", angle: "Offer a completely hypothetical, equipment-light warm-up and cool-down routine with an illustrative timing checklist. Never claim medical or injury-prevention benefits." },
  { key: "scorekeeping", test: /\b(scorekeeping|keeping score|scoring system|points system|score tracking)\b/i,
    label: "Simple Social Scorekeeping", angle: "Show a worked hypothetical scoring example with a clear tie-break decision and a reusable checklist. Avoid claimed official regulations." },
  { key: "team-balance", test: /\b(balancing teams|balance teams|fair teams|team selection|picking teams|even teams|skill balance)\b/i,
    label: "Balancing Teams Fairly", angle: "Offer a completely hypothetical team-balancing worked example with trade-offs and a repeatable selection checklist. No invented real player ratings." },
  { key: "new-players", test: /\b(new player|new players|newcomer|newcomers|integrating beginners|welcoming players)\b/i,
    label: "Welcoming New Players", angle: "Give original example welcome messages, pairing decisions and a practical first-night integration checklist. Never claim an actual interaction occurred." },
  { key: "weather-backup", test: /\b(rain plan|wet weather|weather backup|backup plan|rainy day)\b/i,
    label: "Wet-Weather Backup Planning", angle: "Show a worked hypothetical rain-call decision timeline with communication examples and a fallback checklist. Avoid fabricated local venue supply." },
  { key: "kit", test: /\b(shoe|shoes|boots?|kit|kits|jersey|jerseys|apparel|gear|equipment|socks|grips?)\b/i,
    label: "Kit and Equipment Choices for Social Players", angle: "Compare kit and footwear choices with a practical checklist; no prices, no brand performance claims, no injury or medical promises." },
  { key: "hosting", test: /\b(host|hosts|hosting|organi[sz]er|run a session|running a session|session plan)\b/i,
    label: "Hosting a Recurring Social Session", angle: "A worked hypothetical hosting routine with a reusable checklist; no invented venue supply or attendance." },
  { key: "attendance", test: /\b(no.?shows?|waitlists?|rsvp|attendance|drop.?outs?|late arrivals?|running late)\b/i,
    label: "Attendance, Waitlists and No-Shows", angle: "A worked hypothetical attendance policy with reserve ordering and a host checklist; no claims about real bookings." },
  { key: "skill-levels", test: /\b(skill level|skill levels|mixed ability|beginner vs|intermediate|advanced|ability level|self.?rating)\b/i,
    label: "Matching Players by Skill Level", angle: "A hypothetical skill-matching worked example and a simple self-rating checklist; never claim real player ratings or league data." },
  { key: "officiating", test: /\b(referee|refereeing|officiating|umpire|self.?officiat\w*|disputes?|fouls?|calls?)\b/i,
    label: "Self-Officiating and Dispute Handling", angle: "Original hypothetical dispute scenarios, a decision ladder and a fair-play checklist; never claim official rules or governing-body law." },
  { key: "training", test: /\b(training|drills?|practice|practise|improving|progression|skill practice)\b/i,
    label: "Practice Drills and Progression", angle: "A hypothetical, equipment-light drill progression with timing and a checklist; no medical, injury-prevention or performance claims." },
  { key: "post-match", test: /\b(post.?match|review|recap|mvp|feedback|debrief)\b/i,
    label: "Post-Match Review and Feedback", angle: "A worked hypothetical debrief structure with example prompts and a checklist; no fabricated testimonials." },
  { key: "away-day", test: /\b(away (game|day)|travel|outstation|tournament day|road trip)\b/i,
    label: "Away-Day Logistics", angle: "A hypothetical away-day timeline with a packing and confirmation checklist; no invented venues, prices or transport schedules." },
] as const;

export const EDITORIAL_FACET_KEYS: readonly string[] = FACETS.map((facet) => facet.key);

export const FORBIDDEN = /\b(near me|nearby|best|top rated|open now|book(?:ing)?|tickets?|prices?|fees?|costs?|cheapest|discount|buy|shop|sale|official|laws?|rules?|injury|hydration|nutrition|medical|court|courts|pitches?|venues?|addresses?|directions?)\b/i;

export function comparableTitle(title: string): string {
  return title.toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
}

/** Strictly bounded, safe topic selection from actual first-party search demand. */
export function pickGscEditorialTopic(
  signals: readonly KeywordSignal[],
  existing: readonly { slug: string; title: string }[],
): EditorialTopic | null {
  // The shared GSC research policy rejects personal identifiers/URLs and ranks
  // by observed impression opportunity. Never infer traffic from zero rows.
  const rows = selectEditorialTopics(
    signals.filter((row) => FACETS.some((facet) => facet.test.test(row.query))), 10,
  );
  const owned = new Set(existing.map((x) => x.slug));
  for (const row of rows) {
    if (row.impressions < 5 || FORBIDDEN.test(row.query)) continue;
    const facet = FACETS.find((f) => f.test.test(row.query));
    if (!facet) continue;
    const sport = row.sport as EditorialSport;
    const verifiedPack = EDITORIAL_TOPICS.find((t) => t.sport === sport);
    if (!verifiedPack) continue; // Never invent a new city hub/source pack.
    const slug = sport + "-social-" + facet.key + "-worked-guide";
    const title = sport[0].toUpperCase() + sport.slice(1) + ": " + facet.label + " for Community Players";
    if (owned.has(slug)) continue;
    const alreadyAnswered = existing.some((old) => {
      if (editorialTitleOverlap(old.title, title) >= 0.65) return true;
      const normalized = comparableTitle(old.title);
      return new RegExp("\\b" + sport + "\\b").test(normalized) &&
        facet.test.test(normalized) &&
        editorialTitleOverlap(old.title, title) >= 0.33;
    });
    if (alreadyAnswered) continue;
    return {
      slug, title, sport, city: verifiedPack.city, links: [...verifiedPack.links],
      angle: facet.angle,
      sourceTrigger: "google_search_console",
      searchImpressions: Math.round(row.impressions),
    };
  }
  return null;
}
