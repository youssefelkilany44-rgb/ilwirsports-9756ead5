/**
 * 021 T030 / FR-016 — one paging contract for every admin list.
 *
 * A page is a total order (the sort column, then `id`, so equal timestamps cannot move a row across pages), an
 * inclusive `.range()` window, and the exact count from the same query. A failed or uncounted read is an error,
 * never the page length presented as the total.
 */
import { pageWindow } from "@/lib/admin-page-window";

export type ListPage<T> = { rows: T[]; total: number; offset: number; limit: number };

type OrderedRangeQuery = {
  order(column: string, options: { ascending: boolean }): OrderedRangeQuery;
  range(from: number, to: number): OrderedRangeQuery;
};

/** Adds the stable order and the window to a PostgREST query. Newest first unless `ascending` is set. */
export function applyStablePage<Q>(
  query: Q,
  input: { column: string; offset: number; limit: number; ascending?: boolean },
): Q {
  const ascending = input.ascending ?? false;
  const { from, to } = pageWindow(input);
  return (query as unknown as OrderedRangeQuery)
    .order(input.column, { ascending })
    .order("id", { ascending })
    .range(from, to) as unknown as Q;
}

/** Turns the awaited query into a page. The total is the exact count; a missing count is an error. */
export function toListPage<T>(
  result: { data: T[] | null; error: { message: string } | null; count: number | null },
  input: { offset: number; limit: number },
): ListPage<T> {
  if (result.error) throw new Error(result.error.message);
  if (result.count == null) throw new Error("The total for this list could not be counted.");
  const { from } = pageWindow(input);
  return { rows: result.data ?? [], total: result.count, offset: from, limit: input.limit };
}
