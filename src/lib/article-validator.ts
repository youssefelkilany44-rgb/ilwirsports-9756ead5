/**
 * Strict pre-generation validator. Blocks generic AI-only or
 * empty-data article paths. Runs before any draft insert.
 */
import { SPORTS } from "@/lib/seo-taxonomy";

export interface DraftLike {
  title?: string | null;
  body_md?: string | null;
  faq?: unknown;
  author_name?: string | null;
  author_id?: string | null;
  jsonld?: unknown;
  sport_slug?: string | null;
  country_code?: string | null;
  city?: string | null;
}

export interface ValidatorContext {
  sport: string;
  city: string | null | undefined;
  country_code: string | null | undefined;
  realSessions: Array<{ id: string; title?: string | null; slug?: string | null }>;
  realClubs: Array<{ id: string; name?: string | null; slug?: string | null }>;
}

export interface ValidationResult {
  ok: boolean;
  errors: string[];
}

const BANNED_PHRASES = [
  "as an ai",
  "as a language model",
  "in conclusion,",
  "the world of sports",
  "lorem ipsum",
  "i cannot",
  "i'm sorry, but",
];

const GENERIC_TEMPLATE_PATTERNS: RegExp[] = [
  /\bdiscover the best\b/i,
  /\bin today'?s fast-paced world\b/i,
  /\bwhether you'?re a beginner or\b/i,
  /\bthis comprehensive guide\b/i,
  /\bunlock the power of\b/i,
];

const INTERNAL_LINK_RE =
  /\]\((\/(?:club|session|sports|country|blog)\/[^)\s]+)\)|href=["'](\/(?:club|session|sports|country|blog)\/[^"'\s]+)["']/gi;

export function validateGroundedDraft(
  draft: DraftLike,
  ctx: ValidatorContext,
): ValidationResult {
  const errors: string[] = [];
  const body = (draft.body_md ?? "").toString();
  const bodyLc = body.toLowerCase();

  // 1. Real-entity context
  if (!ctx.city) errors.push("missing_city");
  if (!ctx.country_code) errors.push("missing_country");
  if (!SPORTS.some((s) => s.slug === ctx.sport)) errors.push("unknown_sport");
  if (!ctx.realSessions || ctx.realSessions.length < 1)
    errors.push("no_real_sessions");
  if (!ctx.realClubs || ctx.realClubs.length < 1)
    errors.push("no_real_clubs");

  // 2. Body grounded in real entities
  const clubHit = ctx.realClubs.some(
    (c) => c.name && bodyLc.includes(c.name.toLowerCase()),
  );
  if (!clubHit) errors.push("body_missing_real_club_name");

  const sessionHit = ctx.realSessions.some(
    (s) => s.title && bodyLc.includes(s.title.toLowerCase()),
  );
  if (!sessionHit) errors.push("body_missing_real_session_title");

  // 3. Internal links (≥3 to ILWIR entity paths)
  const linkMatches = [...body.matchAll(INTERNAL_LINK_RE)];
  if (linkMatches.length < 3) errors.push("insufficient_internal_links");

  // 4. FAQ — ≥3 Q/A pairs
  const faq = draft.faq;
  const faqCount = Array.isArray(faq)
    ? faq.filter(
        (f: any) =>
          f && typeof f.question === "string" && typeof f.answer === "string",
      ).length
    : 0;
  if (faqCount < 3) errors.push("insufficient_faq");

  // 5. Author attribution
  if (!draft.author_id && !(draft.author_name ?? "").trim())
    errors.push("missing_author_attribution");

  // 6. JSON-LD
  const ld = parseJsonLd(draft.jsonld);
  if (!ld) {
    errors.push("invalid_jsonld");
  } else {
    if (ld["@context"] !== "https://schema.org" && ld["@context"] !== "http://schema.org")
      errors.push("jsonld_missing_context");
    const allowedTypes = ["Article", "NewsArticle", "SportsEvent"];
    if (!allowedTypes.includes(ld["@type"])) errors.push("jsonld_bad_type");
    for (const k of ["headline", "author", "datePublished", "mainEntityOfPage"]) {
      if (!ld[k]) errors.push(`jsonld_missing_${k}`);
    }
  }

  // 7. Generic-content guard
  for (const phrase of BANNED_PHRASES) {
    if (bodyLc.includes(phrase)) {
      errors.push(`banned_phrase:${phrase}`);
      break;
    }
  }
  const wordCount = body.split(/\s+/).filter(Boolean).length;
  if (wordCount < 400) errors.push("body_too_short");
  const sentences = body.split(/[.!?]+\s+/).filter((s) => s.trim().length > 0);
  if (sentences.length > 0) {
    const generic = sentences.filter((s) =>
      GENERIC_TEMPLATE_PATTERNS.some((re) => re.test(s)),
    ).length;
    if (generic / sentences.length > 0.3) errors.push("generic_template_overuse");
  }

  return { ok: errors.length === 0, errors };
}

function parseJsonLd(input: unknown): Record<string, any> | null {
  if (!input) return null;
  if (typeof input === "string") {
    try {
      return JSON.parse(input);
    } catch {
      return null;
    }
  }
  if (typeof input === "object") return input as Record<string, any>;
  return null;
}
