import { readStoreAnalyticsPages } from "@/lib/store-analytics-revenue";

type Page<T> = {
  data: T[] | null;
  error: { message: string } | null;
  count: number | null;
};

/** Refuse partial input instead of converting a query error or row cap to zero. */
export async function readCompleteUsersGeoSource<T>(
  source: string,
  query: (from: number, to: number) => PromiseLike<Page<T>>,
  rowId: (row: T) => string | null | undefined,
): Promise<T[]> {
  const read = await readStoreAnalyticsPages<T>(async (from, to) => {
    const result = await query(from, to);
    if (result.count !== null && result.count > 50_000) {
      return { data: null, error: { message: "source_row_limit" }, count: result.count };
    }
    return result;
  }, rowId);
  if (read.error || !read.data) {
    throw new Error(`User analytics source unavailable: ${source}`);
  }
  return read.data;
}
