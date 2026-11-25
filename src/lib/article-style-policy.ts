import { sha256Hex } from "@/lib/sha256";

/** Original conservative implementation; no unreviewed upstream code is copied. */
export const ARTICLE_STYLE_VERSION = "ilwir-plain-language-1";
const slopRules = [
  ["empty_importance", /\b(?:it is important to note that|it's important to note that|it is worth noting that|it's worth noting that)\b/gi],
  ["canned_exploration", /\bdelv(?:e[sd]?|ing)(?: into)?\b/gi],
  ["inflated_transition", /\bin (?:today's|the modern) (?:fast-paced|ever-evolving|digital) (?:world|landscape)\b/gi],
  ["marketing_superlative", /\b(?:game[- ]changing|unparalleled|unlock your potential|elevate your game to new heights)\b/gi],
] as const;

export function articleStyleFlags(body: string): string[] {
  return slopRules.filter(([, regex]) => { regex.lastIndex = 0; return regex.test(body); }).map(([name]) => name);
}

/** Only language edits; numbers, URLs, quotations and fenced code are retained. */
export function humanizeArticleDraft(body: string) {
  let fenced = false;
  let edits = 0;
  const output = body.split("\n").map(line => {
    if (/^\s*(?:```|~~~)/.test(line)) { fenced = !fenced; return line; }
    if (fenced || /^\s*>/.test(line)) return line;
    // Protect links and quoted text from exact phrase substitutions.
    return line.split(/(\[[^\]]*\]\([^)]*\)|https?:\/\/\S+|"[^"\n]*"|`[^`]*`)/g).map((part, index) => {
      if (index % 2) return part;
      return part.replace(/\b(?:it is important to note that|it's important to note that|it is worth noting that|it's worth noting that)\s*/gi, () => { edits++; return ""; })
        .replace(/\bin order to\b/gi, () => { edits++; return "to"; })
        .replace(/\bdelve into\b/gi, () => { edits++; return "examine"; });
    }).join("");
  }).join("\n");
  return {
    body: output,
    receipt: {
      version: ARTICLE_STYLE_VERSION,
      sourceDigest: sha256Hex(body), resultDigest: sha256Hex(output),
      edits, flags: articleStyleFlags(output),
      method: "bounded_plain_language_edit_and_pattern_gate" as const,
    },
  };
}
