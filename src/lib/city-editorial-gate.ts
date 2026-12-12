/**
 * Indexing gate for city landing pages with an editorial body.
 * Relative imports only: vite.config.ts loads this module at build time.
 */
import { CITY_PAGES, cityPageForPath } from "../content/city-pages";

/** A city page's markdown-stripped body must reach this many words to be indexed on its editorial alone. */
export const CITY_EDITORIAL_MIN_WORDS = 550;

/** Word count of markdown after frontmatter, markdown syntax, links and HTML tags are stripped. */
export function stripMarkupWordCount(md: string): number {
  const text = md
    .replace(/\r\n?/g, "\n")
    .replace(/^\uFEFF?---\n[\s\S]*?\n---(?:\n|$)/, "") // frontmatter
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<[^>]+>/g, " ") // HTML tags
    .replace(/^\s*(?:```|~~~).*$/gm, " ") // code fences
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1") // images
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1") // links keep their label
    .replace(/\[([^\]]*)\]\[[^\]]*\]/g, "$1")
    .replace(/^\s*\[[^\]]+\]:\s+\S+.*$/gm, " ") // link definitions
    .replace(/<?https?:\/\/\S+/g, " ") // bare URLs
    .replace(/^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)*\|?\s*$/gm, " ") // table delimiter rows
    .replace(/^\s{0,3}(?:-{3,}|\*{3,}|_{3,})\s*$/gm, " ") // rules
    .replace(/^\s{0,3}#{1,6}\s+/gm, "") // headings
    .replace(/^\s{0,3}>\s?/gm, "") // quotes
    .replace(/^\s*(?:[-*+]|\d+[.)])\s+/gm, "") // list markers
    .replace(/[*_`~|]/g, " "); // emphasis, code, table pipes
  return text.split(/\s+/).filter((token) => /[\p{L}\p{N}]/u.test(token)).length;
}

/** Measured word count of a path's editorial body; 0 when the path has no entry. */
export function cityEditorialWordCount(path: string | null | undefined): number {
  const entry = cityPageForPath(path);
  return entry ? stripMarkupWordCount(entry.body_md) : 0;
}

/** True only when the path has an entry AND its stripped body reaches the minimum. */
export function hasCityEditorialBody(path: string | null | undefined): boolean {
  return cityEditorialWordCount(path) >= CITY_EDITORIAL_MIN_WORDS;
}

/** One line per page for the build log, e.g. "city-page /futsal-kuala-lumpur 658 words (min 550)". */
export function cityEditorialBuildReport(): string[] {
  return Object.keys(CITY_PAGES).map((path) => {
    const words = cityEditorialWordCount(path);
    const verdict = words >= CITY_EDITORIAL_MIN_WORDS ? "" : " BELOW MINIMUM, stays noindex";
    return `city-page ${path} ${words} words (min ${CITY_EDITORIAL_MIN_WORDS})${verdict}`;
  });
}
