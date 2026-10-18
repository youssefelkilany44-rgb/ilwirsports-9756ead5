/**
 * 021 T030 / FR-016 — the page window and the "Showing X–Y of Z" label for admin lists. Pure: the server
 * reads with `.range(from, to)` and `count: "exact"`, and the UI renders the label from the same numbers, so
 * the count and the rows always describe one query.
 */
export function pageWindow(input: { offset: number; limit: number }): { from: number; to: number } {
  const from = Math.max(0, Math.floor(input.offset));
  const limit = Math.max(1, Math.floor(input.limit));
  return { from, to: from + limit - 1 };
}

/** Human label for the rows on this page. A page past the end says so rather than showing a wrong range. */
export function showingLabel(input: { offset: number; rowCount: number; total: number }): string {
  if (input.total === 0) return "No results";
  if (input.rowCount === 0) return `No rows on this page of ${input.total}`;
  const first = input.offset + 1;
  const last = input.offset + input.rowCount;
  return `Showing ${first}–${last} of ${input.total}`;
}
