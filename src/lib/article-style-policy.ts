import { sha256Hex } from "@/lib/sha256";

/** Original code; style methodology reviewed against Humanizer 4.0.0 (MIT).
 * Attribution and exact license are in article-runtime-third-party-notices.md.
 * Semantic patterns are also checked by the existing fresh model review.
 */
export const ARTICLE_STYLE_VERSION = "ilwir-plain-language-1";
export const HUMANIZER_REVIEWED_COMMIT = "a32f24407364c74c812b43c15926d638bee1e072";
export const ARTICLE_HUMANIZER_PATTERN_IDS = [
  "empty_contrast",
  "repeated_closer",
  "empty_aphorism",
  "staged_opener",
  "unraised_objection",
  "forced_triad",
  "repeated_opening",
  "dash_overuse",
  "stacked_qualifiers",
  "hyphen_pair_overuse",
  "missing_actor",
  "stock_ai_words",
  "inflated_significance",
  "vague_relationship",
  "unsupported_participle",
  "sales_language",
  "borrowed_authority",
  "inflated_simple_verb",
  "decorative_bold",
  "decorative_heading",
  "mismatched_quotes",
  "chatbot_residue",
  "knowledge_guess",
  "heading_echo",
  "document_narration",
  "wrong_reader",
] as const;
const slopRules = [
  [
    "empty_importance",
    /\b(?:it is important to note that|it's important to note that|it is worth noting that|it's worth noting that)\b/gi,
  ],
  ["canned_exploration", /\bdelv(?:e[sd]?|ing)(?: into)?\b/gi],
  [
    "inflated_transition",
    /\bin (?:today's|the modern) (?:fast-paced|ever-evolving|digital) (?:world|landscape)\b/gi,
  ],
  [
    "marketing_superlative",
    /\b(?:game[- ]changing|unparalleled|unlock your potential|elevate your game to new heights)\b/gi,
  ],
  [
    "empty_contrast",
    /\b(?:not (?:just|merely|only)\b[^.!?\n]{1,140}\bbut (?:also )?|isn't (?:just )?about\b[^.!?\n]{1,140}\b(?:it's|it is) about)\b/gi,
  ],
  [
    "empty_closer",
    /\b(?:let that sink in|read that again|that is the real win|the future looks bright|exciting times lie ahead)\b/gi,
  ],
  [
    "staged_opener",
    /\b(?:let's dive in|without further ado|here's the thing|at its core,? what really matters)\b/gi,
  ],
  [
    "borrowed_authority",
    /\b(?:experts (?:believe|agree|argue)|industry reports suggest|observers have (?:noted|cited))\b/gi,
  ],
  [
    "chatbot_residue",
    /\b(?:great question|i hope this helps|you're absolutely right|would you like me to|as an ai language model)\b/gi,
  ],
  [
    "knowledge_guess",
    /\b(?:up to my last training update|while specific details are limited|likely (?:grew up|studied|graduated))\b/gi,
  ],
] as const;

export function articleStyleFlags(body: string): string[] {
  const prose = body
    .replace(/```[\s\S]*?```|~~~[\s\S]*?~~~/g, "")
    .replace(/^\s*>.*$/gm, "")
    .replace(/"[^"\n]*"|`[^`\n]*`/g, "");
  return slopRules
    .filter(([, regex]) => {
      regex.lastIndex = 0;
      return regex.test(prose);
    })
    .map(([name]) => name);
}

/** Only language edits; numbers, URLs, quotations and fenced code are retained. */
export function humanizeArticleDraft(body: string) {
  let fenced = false;
  let edits = 0;
  const output = body
    .split("\n")
    .map((line) => {
      if (/^\s*(?:```|~~~)/.test(line)) {
        fenced = !fenced;
        return line;
      }
      if (fenced || /^\s*>/.test(line)) return line;
      // Protect links and quoted text from exact phrase substitutions.
      return line
        .split(/(\[[^\]]*\]\([^)]*\)|https?:\/\/\S+|"[^"\n]*"|`[^`]*`)/g)
        .map((part, index) => {
          if (index % 2) return part;
          return part
            .replace(
              /\b(?:it is important to note that|it's important to note that|it is worth noting that|it's worth noting that)\s*/gi,
              () => {
                edits++;
                return "";
              },
            )
            .replace(/\bin order to\b/gi, () => {
              edits++;
              return "to";
            })
            .replace(/\bdue to the fact that\b/gi, () => {
              edits++;
              return "because";
            })
            .replace(/\bdelve into\b/gi, () => {
              edits++;
              return "examine";
            })
            .replace(/^\s*(?:Great question!|Let's dive in!|Without further ado,?)\s*/i, () => {
              edits++;
              return "";
            })
            .replace(/^\s*(?:Let that sink in\.|Read that again\.|I hope this helps!)\s*$/i, () => {
              edits++;
              return "";
            });
        })
        .join("");
    })
    .join("\n");
  return {
    body: output,
    receipt: {
      version: ARTICLE_STYLE_VERSION,
      sourceDigest: sha256Hex(body),
      resultDigest: sha256Hex(output),
      edits,
      flags: articleStyleFlags(output),
      method: "bounded_plain_language_edit_and_pattern_gate" as const,
      upstream: {
        repository: "blader/humanizer",
        commit: HUMANIZER_REVIEWED_COMMIT,
        version: "4.0.0",
        license: "MIT",
      },
      reviewedSections: Math.max(1, (body.match(/^#{1,6}\s+/gm) ?? []).length),
      semanticReview: "required_fresh_model_review_for_26_patterns" as const,
    },
  };
}
