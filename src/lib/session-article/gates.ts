import type { SessionArticleFacts } from "@/lib/session-article/facts";

export type SessionArticleIndexDecision = { index: boolean; reason: string | null };

type ArticleInput = {
  readinessScore?: number | null;
  body_md?: string | null;
  id?: string | null;
};

type SiblingArticle = string | {
  body_md?: string | null;
  id?: string | null;
  session_id?: string | null;
};

const BANNED_PHRASES = [
  "delve", "foster", "fostering", "leverage", "utilize", "facilitate", "empower",
  "streamline", "robust", "cutting-edge", "paradigm shift", "game changer",
  "this is huge", "this changes everything", "tapestry", "realm", "beacon",
  "multifaceted", "meticulous", "intricate", "paramount", "transformative",
  "elevate", "embark", "supercharge", "harness", "ever-evolving", "additionally",
  "align with", "crucial", "emphasizing", "enduring", "enhance", "garner", "highlight", "interplay", "landscape", "pivotal", "showcase",
  "testament", "underscore", "valuable", "vibrant", "in today's rapidly evolving landscape",
  "game-changer",
];

function numberKey(value: string): string {
  const parsed = Number(value.replace(/,/g, ""));
  return Number.isFinite(parsed) ? String(parsed) : value;
}

function collectNumbers(value: unknown, out: Set<string>, key = ""): void {
  const normalizedKey = key.toLowerCase();
  if (/(?:id|slug|url)$/i.test(key) || normalizedKey === "feecents" || normalizedKey === "startat" || normalizedKey === "endat") return;
  if (typeof value === "number" && Number.isFinite(value)) {
    out.add(numberKey(String(value)));
    return;
  }
  if (typeof value === "string") {
    for (const match of value.matchAll(/(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?/g)) {
      out.add(numberKey(match[0]));
    }
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectNumbers(item, out, key);
    return;
  }
  if (value && typeof value === "object") {
    for (const [childKey, childValue] of Object.entries(value)) {
      collectNumbers(childValue, out, childKey);
    }
  }
}

/** Every numeral in the proposed prose must occur in the allow-listed facts. */
export function numbersAreGrounded(markdown: string, facts: SessionArticleFacts): boolean {
  const allowed = new Set<string>();
  collectNumbers(facts, allowed);
  for (const match of markdown.matchAll(/(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?/g)) {
    if (!allowed.has(numberKey(match[0]))) return false;
  }
  return true;
}

/** Returns the banned phrases that appear, without changing the supplied copy. */
export function slopLint(markdown: string): string[] {
  const normalized = markdown.toLowerCase();
  return BANNED_PHRASES.filter((phrase) => {
    const escaped = phrase.replace(/[- ]+/g, "[- ]+");
    return new RegExp("\\b" + escaped + "\\b", "i").test(normalized);
  });
}

function normalizeBody(value: string): string {
  return value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/\s+/g, " ");
}

function shingles(value: string, size = 5): Set<string> {
  const words = normalizeBody(value).split(" ").filter(Boolean);
  if (words.length < size) return new Set(words.length ? [words.join(" ")] : []);
  const result = new Set<string>();
  for (let i = 0; i + size <= words.length; i++) {
    result.add(words.slice(i, i + size).join(" "));
  }
  return result;
}

function similarity(left: string, right: string): number {
  const a = shingles(left);
  const b = shingles(right);
  if (!a.size || !b.size) return 0;
  let intersection = 0;
  for (const item of a) if (b.has(item)) intersection++;
  return intersection / (a.size + b.size - intersection);
}

function noindex(reason: string): SessionArticleIndexDecision {
  return { index: false, reason };
}

/** Applies the session-specific public-content gates without database or clock access. */
export function sessionArticleIndexable(
  article: ArticleInput,
  facts: SessionArticleFacts,
  siblings: SiblingArticle[],
): SessionArticleIndexDecision {
  if (!facts.session.isPublic) return noindex("private_session");
  if (facts.session.isCancelled) return noindex("cancelled_session");
  if (facts.session.isQa) return noindex("qa_session");

  const readiness = article.readinessScore;
  if (typeof readiness !== "number" || !Number.isFinite(readiness) || readiness < 60) {
    return noindex("readiness_below_60");
  }

  const body = article.body_md?.trim() ?? "";
  if (!body) return noindex("missing_article_body");

  let highestSimilarity = 0;
  for (const sibling of siblings) {
    const siblingBody = typeof sibling === "string" ? sibling : sibling.body_md ?? "";
    const siblingSessionId = typeof sibling === "string" ? null : sibling.session_id ?? null;
    const siblingId = typeof sibling === "string" ? null : sibling.id ?? null;
    if (siblingSessionId === facts.session.id || (article.id && siblingId === article.id)) continue;
    highestSimilarity = Math.max(highestSimilarity, similarity(body, siblingBody));
  }
  if (highestSimilarity >= 0.35) return noindex("near_duplicate");

  const verifiedCheckIns = facts.recap.attendanceCount ?? facts.counts.verifiedCheckIns ?? 0;
  const visibleConsentedReviews = facts.reviews.visibleConsentedCount ?? 0;
  const verifiedEndedSession = facts.session.isEnded && verifiedCheckIns >= 1;
  const reviewSignal = verifiedEndedSession && visibleConsentedReviews >= 3;
  const writeupSignal =
    verifiedEndedSession &&
    (facts.recap.hostWriteupWordCount ?? 0) >= 150 &&
    (facts.recap.photoCount ?? 0) >= 1;
  const venueHistorySignal = (facts.venueHistory.pastSessionCount ?? 0) >= 3;

  if (!reviewSignal && !writeupSignal && !venueHistorySignal) {
    return noindex("insufficient_real_content");
  }
  return { index: true, reason: null };
}
