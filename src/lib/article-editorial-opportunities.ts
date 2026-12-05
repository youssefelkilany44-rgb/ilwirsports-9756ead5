/**
 * Evidence-only topic research for the Article Agent. A real GSC query is a
 * signal for editorial investigation, NOT a license to publish a doorway page.
 * Never infer a physical venue, locality, stock or firsthand endorsement.
 */
// Deliberately a pure data shape: importing *.server into client-reachable
// helpers would break the bundle even if the import is type-only.
export type KeywordSignal = {
  query: string;
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
};

export type EditorialTopicSignal = KeywordSignal & {
  sport: "futsal" | "football" | "badminton" | "padel" | "pickleball" | "basketball";
  intent: "venue" | "join" | "learn";
  nextAction: "improve_existing_page_or_research";
};

export const SPORT = /\b(futsal|football|badminton|padel|pickleball|basketball)\b/i;
const VENUE = /\b(court|courts|hall|halls|pitch|pitches|venue|venues)\b/i;
const JOIN = /\b(near me|sessions?|play|join|club|clubs|players?|partners?|groups?)\b/i;
export const UNSAFE = /(?:@|https?:|www\.|\b\+?\d{8,}\b|\b(?:password|login|email|phone number)\b)/i;

export function selectEditorialTopics(
  signals: readonly KeywordSignal[],
  max = 3,
): EditorialTopicSignal[] {
  if (!Number.isInteger(max) || max <= 0) return [];
  const seen = new Set<string>();
  const selected: EditorialTopicSignal[] = [];
  const eligible = signals
    .filter(
      (row) =>
        typeof row.query === "string" &&
        row.query.trim().length >= 6 &&
        row.query.length <= 100 &&
        !UNSAFE.test(row.query) &&
        SPORT.test(row.query) &&
        Number.isFinite(row.impressions) &&
        row.impressions >= 2 &&
        Number.isFinite(row.clicks) &&
        row.clicks >= 0 &&
        Number.isFinite(row.position) &&
        row.position > 0 &&
        Number.isFinite(row.ctr) &&
        row.ctr >= 0 &&
        row.ctr <= 1,
    )
    .slice()
    .sort((a, b) => b.impressions * (1 - b.ctr) - a.impressions * (1 - a.ctr));
  for (const row of eligible) {
    const normalized = row.query.toLowerCase().trim().replace(/\s+/g, " ");
    if (seen.has(normalized)) continue;
    seen.add(normalized);
    const sport = row.query.match(SPORT)?.[1].toLowerCase() as EditorialTopicSignal["sport"];
    selected.push({
      ...row,
      query: row.query.trim(),
      sport,
      intent: VENUE.test(row.query) ? "venue" : JOIN.test(row.query) ? "join" : "learn",
      nextAction: "improve_existing_page_or_research",
    });
    if (selected.length >= Math.min(max, 10)) break;
  }
  return selected;
}
