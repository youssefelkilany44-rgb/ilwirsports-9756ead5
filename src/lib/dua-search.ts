/** A bounded, local index over content already loaded by the Dua reader. The
 * normalized terms are search-only; original Arabic, translations and metadata
 * are never rewritten. No network, storage or telemetry is used. */
export type DuaSearchDocument = {
  id: string;
  slug: string;
  title: string;
  arabic: string;
  transliteration?: string | null;
  meaning?: string | null;
  category?: string | null;
  keywords?: readonly string[] | null;
  topics?: readonly string[] | null;
  lifeSituations?: readonly string[] | null;
};

type IndexedDua<T> = {
  dua: T;
  position: number;
  words: ReadonlyMap<string, number>;
  fields: readonly { text: string; weight: number }[];
};

export function normalizeDuaSearch(value: string): string {
  return value.normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/\u0640/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .toLocaleLowerCase("en")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function wordsOf(value: string): string[] {
  return value ? value.split(" ").filter((word) => word.length <= 64) : [];
}

export function buildDuaSearchIndex<T extends DuaSearchDocument>(
  duas: readonly T[],
  contextualTerms: (dua: T) => readonly string[] = () => [],
): IndexedDua<T>[] {
  return duas.map((dua, position) => {
    const input: readonly [string, number][] = [
      [dua.title, 12], [dua.slug, 10], [dua.arabic, 10],
      [dua.transliteration ?? "", 9], [dua.category ?? "", 8],
      [(dua.keywords ?? []).join(" "), 8], [(dua.topics ?? []).join(" "), 8],
      [(dua.lifeSituations ?? []).join(" "), 8], [contextualTerms(dua).join(" "), 7],
      [dua.meaning ?? "", 6],
    ];
    const fields = input.map(([value, weight]) => ({ text: normalizeDuaSearch(value), weight }))
      .filter((field) => field.text.length > 0);
    const words = new Map<string, number>();
    for (const field of fields) {
      for (const word of wordsOf(field.text)) words.set(word, Math.max(words.get(word) ?? 0, field.weight));
    }
    return { dua, position, words, fields };
  });
}

// At most one insertion, deletion, substitution, or adjacent transposition.
// Do not fuzz short inputs: one misspelling there matches too many words.
function oneEditApart(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  if (a.length === b.length) {
    let first = -1;
    let second = -1;
    for (let i = 0; i < a.length; i++) {
      if (a[i] === b[i]) continue;
      if (first === -1) first = i;
      else if (second === -1) second = i;
      else return false;
    }
    return second === -1 || (second === first + 1 && a[first] === b[second] && a[second] === b[first]);
  }
  const shorter = a.length < b.length ? a : b;
  const longer = a.length < b.length ? b : a;
  let i = 0;
  while (i < shorter.length && shorter[i] === longer[i]) i += 1;
  return shorter.slice(i) === longer.slice(i + 1);
}

function scoreTerm<T>(term: string, entry: IndexedDua<T>): number {
  let best = 0;
  for (const [word, weight] of entry.words) {
    if (word === term) best = Math.max(best, weight * 3);
    else if (term.length >= 2 && word.startsWith(term)) best = Math.max(best, weight * 2);
    else if (term.length >= 4 && oneEditApart(term, word)) best = Math.max(best, weight);
  }
  return best;
}

export function searchDuas<T extends DuaSearchDocument>(index: readonly IndexedDua<T>[], query: string): T[] {
  const normalized = normalizeDuaSearch(query.slice(0, 120));
  const terms = [...new Set(wordsOf(normalized))].slice(0, 8);
  if (!normalized) return index.map((entry) => entry.dua);
  if (!terms.length) return [];
  const ranked: { entry: IndexedDua<T>; score: number }[] = [];
  for (const entry of index) {
    const scores = terms.map((term) => scoreTerm(term, entry));
    if (scores.some((score) => score === 0)) continue;
    const phrase = terms.length > 1
      ? Math.max(0, ...entry.fields.filter((field) => field.text.includes(normalized)).map((field) => field.weight))
      : 0;
    ranked.push({ entry, score: scores.reduce((sum, score) => sum + score, phrase) });
  }
  return ranked.sort((a, b) => b.score - a.score || a.entry.position - b.entry.position).map(({ entry }) => entry.dua);
}

export function resolveDuaSelectionIndex(
  visible: readonly { id: string }[],
  preferredId: string | null | undefined,
  fallbackIndex = 0,
): number {
  if (!visible.length) return -1;
  const selected = preferredId ? visible.findIndex((dua) => dua.id === preferredId) : -1;
  if (selected >= 0) return selected;
  const safeFallback = Number.isFinite(fallbackIndex) ? Math.trunc(fallbackIndex) : 0;
  return Math.max(0, Math.min(visible.length - 1, safeFallback));
}
