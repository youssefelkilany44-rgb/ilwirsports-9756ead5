/**
 * 021 T029 / FR-015 — read every matching row instead of a capped sample.
 *
 * The admin KPI surfaces used to compute totals from `.limit(N)` reads. Past N the
 * number was silently wrong, and the UI had no way to know. Raising N only moves the
 * cliff, so this pages with an inclusive `.range()` until a short page proves the end.
 *
 * The caller MUST order by a unique tiebreaker (primary key last). Without it two pages
 * can overlap or skip a row when timestamps tie, which would reintroduce the defect.
 *
 * Returns `complete: false` only when `maxRows` is hit; callers surface that rather than
 * presenting a partial count as exact.
 */

export type ExactRows<T> = { rows: T[]; complete: boolean };

/** A fresh PostgREST builder for one page. It must be re-buildable: `.range()` mutates. */
export type QueryFactory = () => any;

const DEFAULT_PAGE = 1000;
/** Hard stop so a runaway query cannot exhaust the worker. Well above any real admin table. */
const DEFAULT_MAX = 500_000;

export async function fetchAllRows<T>(
  factory: QueryFactory,
  pageSize: number = DEFAULT_PAGE,
  maxRows: number = DEFAULT_MAX,
): Promise<ExactRows<T>> {
  const rows: T[] = [];
  for (let from = 0; from < maxRows; from += pageSize) {
    const { data, error } = await factory().range(from, from + pageSize - 1);
    if (error) throw new Error(error.message);
    const batch = (data ?? []) as T[];
    rows.push(...batch);
    // A short page is the only honest end-of-table signal.
    if (batch.length < pageSize) return { rows, complete: true };
  }
  return { rows, complete: false };
}
