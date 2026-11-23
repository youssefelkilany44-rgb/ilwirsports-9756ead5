/**
 * A PostgREST read with neither an error nor a thrown exception can still be
 * clipped by the server's max-rows setting. Do not turn partial data into
 * false 'zero sales' or a Store Brain campaign recommendation.
 */
export function requireCompleteStoreBrainRows<T>(
  rows: T[] | null | undefined,
  error: unknown,
  requestedLimit: number,
  source: string,
  exactCount: number | null,
): T[] {
  if (error || !Array.isArray(rows) || !Number.isSafeInteger(exactCount) || exactCount! < 0) {
    throw new Error(`STORE_BRAIN_SOURCE_UNAVAILABLE:${source}`);
  }
  if (rows.length >= requestedLimit || rows.length !== exactCount) {
    throw new Error(`STORE_BRAIN_SOURCE_TRUNCATED:${source}`);
  }
  return rows;
}
