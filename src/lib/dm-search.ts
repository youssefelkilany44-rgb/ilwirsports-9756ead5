/**
 * Pure helpers for in-thread DM search.
 * Extracted from the route so they're testable in isolation.
 */

export type SearchableMessage = {
  id: string;
  body: string | null;
  created_at: string;
};

/** Case-insensitive, locale-aware substring match against `body`. */
export function matchesQuery(msg: Pick<SearchableMessage, "body">, rawQuery: string): boolean {
  const q = rawQuery.trim().toLocaleLowerCase();
  if (!q) return true;
  return (msg.body ?? "").toLocaleLowerCase().includes(q);
}

/** Filter a chronological message list by a free-text query. */
export function filterMessagesByQuery<T extends SearchableMessage>(
  messages: readonly T[],
  rawQuery: string,
): T[] {
  const q = rawQuery.trim().toLocaleLowerCase();
  if (!q) return messages.slice();
  return messages.filter((m) => (m.body ?? "").toLocaleLowerCase().includes(q));
}

/**
 * Paginate matches from the most recent backwards: page 1 shows the latest
 * `pageSize`, page 2 includes the next-older `pageSize`, and so on.
 * Returns the visible slice plus whether older matches remain.
 */
export function paginateMatchesFromEnd<T>(
  matches: readonly T[],
  page: number,
  pageSize: number,
): { visible: T[]; hasMore: boolean; remaining: number } {
  const safePage = Math.max(1, Math.floor(page));
  const safeSize = Math.max(1, Math.floor(pageSize));
  const total = matches.length;
  const start = Math.max(0, total - safeSize * safePage);
  const visible = matches.slice(start);
  const remaining = total - visible.length;
  return { visible, hasMore: remaining > 0, remaining };
}
