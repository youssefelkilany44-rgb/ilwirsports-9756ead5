/**
 * Third editorial topic source: observed Google Autocomplete demand.
 *
 * SAFETY (same rule as article-editorial-gsc-queue): a raw suggestion is a demand
 * signal ONLY. It is never copied into a prompt, slug, title or metadata. The
 * slug carries a hash, the title comes from a FIXED facet template, and links
 * come only from the sport's reviewed EDITORIAL_TOPICS source pack. Sports with
 * no source pack (no Malaysia links) are skipped no matter which market heard
 * the query, so there are no invented source packs or market doorway pages.
 */
import { SPORT, UNSAFE } from "@/lib/article-editorial-opportunities";
import { FACETS, FORBIDDEN, comparableTitle } from "@/lib/article-editorial-gsc-queue";
import {
  EDITORIAL_TOPICS, editorialTitleOverlap, type EditorialSport, type EditorialTopic,
} from "@/lib/article-editorial-autopilot-policy";

export type AutocompleteMemoryRow = {
  topic_key: string;
  keywords: unknown;
  last_action?: string | null;
  checked_at?: string | null;
};

// R236: was 20. The harvest stores every suggestion it hears, and the newest
// twenty are almost always plain "sport + place" head terms that no facet can
// use, so a usable row older than those twenty was invisible. Read deeper and
// let the facet filter do the discarding instead of the row count.
export const AUTOCOMPLETE_MEMORY_LIMIT = 80;
export const AUTOCOMPLETE_MAX_AGE_DAYS = 7;

export function autocompleteTopicsEnabled(env: Record<string, string | undefined>): boolean {
  return env.ILWIR_AUTOCOMPLETE_TOPICS_ENABLED === "1";
}

function kebab(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

export function pickAutocompleteEditorialTopic(
  existing: readonly { slug: string; title: string }[],
  rows: readonly AutocompleteMemoryRow[],
): EditorialTopic | null {
  const owned = new Set(existing.map((x) => x.slug));
  for (const row of rows.slice(0, AUTOCOMPLETE_MEMORY_LIMIT)) {
    if (row.last_action !== "autocomplete_observed") continue;
    const query = Array.isArray(row.keywords) && typeof row.keywords[0] === "string"
      ? (row.keywords[0] as string) : "";
    if (query.length < 6 || query.length > 100) continue;
    if (UNSAFE.test(query) || FORBIDDEN.test(query)) continue;
    const sportMatch = query.match(SPORT);
    const facet = FACETS.find((f) => f.test.test(query));
    if (!sportMatch || !facet) continue;
    const sport = sportMatch[1].toLowerCase() as EditorialSport;
    const pack = EDITORIAL_TOPICS.find((t) => t.sport === sport);
    if (!pack) continue; // never invent a source pack
    const hash = kebab(row.topic_key.replace(/^ac:/, "")).slice(0, 8) || "x";
    const slug = (sport + "-ac-" + facet.key + "-" + hash).slice(0, 64);
    if (owned.has(slug)) continue;
    const title = sport[0].toUpperCase() + sport.slice(1) + ": " + facet.label + " for Community Players";
    const answered = existing.some((old) => {
      if (editorialTitleOverlap(old.title, title) >= 0.65) return true;
      const normalized = comparableTitle(old.title);
      return new RegExp("\\b" + sport + "\\b").test(normalized) &&
        facet.test.test(normalized) &&
        editorialTitleOverlap(old.title, title) >= 0.33;
    });
    if (answered) continue;
    return {
      slug, title, sport, city: pack.city, links: [...pack.links],
      angle: facet.angle,
      sourceTrigger: "google_autocomplete",
      searchImpressions: 0,
    };
  }
  return null;
}

/** Reads recent observed rows. Called ONLY when the flag is on. */
export async function loadAutocompleteMemoryRows(
  db: { from: (t: never) => any },
  now: Date = new Date(),
): Promise<AutocompleteMemoryRow[]> {
  const since = new Date(now.getTime() - AUTOCOMPLETE_MAX_AGE_DAYS * 86_400_000).toISOString();
  const { data, error } = await db.from("article_agent_memory" as never)
    .select("topic_key,keywords,last_action,checked_at")
    .eq("kind", "research").eq("state", "research").eq("last_action", "autocomplete_observed")
    .gte("checked_at", since)
    .order("checked_at", { ascending: false })
    .limit(AUTOCOMPLETE_MEMORY_LIMIT);
  if (error) return [];
  return (data ?? []) as AutocompleteMemoryRow[];
}

